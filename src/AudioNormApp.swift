import AppKit
import WebKit

@MainActor
final class AudioNormApp: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var server: Process?
    private var output = ""
    private var stopping = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "folderSelected")
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.uiDelegate = self
        webView.navigationDelegate = self

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 840),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "AudioNorm"
        window.center()
        window.minSize = NSSize(width: 850, height: 600)
        window.contentView = webView
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        startServer()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "folderSelected" else { return }
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(webView)
    }

    private func startServer() {
        guard let resources = Bundle.main.resourceURL else { return }
        let process = Process()
        process.executableURL = resources.appendingPathComponent("bin/node")
        process.arguments = [resources.appendingPathComponent("web/server.mjs").path]
        process.environment = ProcessInfo.processInfo.environment.merging([
            "AUDIONORM_PORT": "0",
            "AUDIONORM_ASSETS": resources.appendingPathComponent("web").path,
            "AUDIONORM_PICKER_APP": resources.appendingPathComponent("AudioNormPicker.app").path,
            "AUDIONORM_PARENT_PID": String(ProcessInfo.processInfo.processIdentifier)
        ]) { _, bundled in bundled }
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        process.terminationHandler = { [weak self] process in
            Task { @MainActor in
                guard let self, !self.stopping else { return }
                self.showError("Le service local s’est arrêté (code \(process.terminationStatus)). Ferme puis rouvre AudioNorm pour reprendre.")
            }
        }
        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard !data.isEmpty, let chunk = String(data: data, encoding: .utf8) else { return }
            Task { @MainActor in self?.receive(chunk) }
        }
        do {
            try process.run()
            server = process
        } catch {
            showError("Le service local ne peut pas démarrer : \(error.localizedDescription)")
        }
    }

    private func receive(_ chunk: String) {
        output += chunk
        while let end = output.firstIndex(of: "\n") {
            let line = String(output[..<end])
            output.removeSubrange(...end)
            if let range = line.range(of: "AudioNorm · http://127.0.0.1:") {
                let address = String(line[range.lowerBound...]).replacingOccurrences(of: "AudioNorm · ", with: "")
                if let url = URL(string: address.trimmingCharacters(in: .whitespacesAndNewlines)) {
                    webView.load(URLRequest(url: url))
                }
            } else if line.contains("Error:") || line.contains("EADDRINUSE") {
                showError(line)
            }
        }
    }

    private func showError(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "AudioNorm ne peut pas démarrer"
        alert.informativeText = message
        alert.alertStyle = .critical
        alert.runModal()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = "Confirmer les changements"
        alert.informativeText = message
        alert.addButton(withTitle: "Confirmer")
        alert.addButton(withTitle: "Annuler")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction,
                 didBecome download: WKDownload) {
        download.delegate = self
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.shouldPerformDownload ? .download : .allow)
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        completionHandler(panel.runModal() == .OK ? panel.url : nil)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        stopping = true
        server?.terminate()
    }
}

@main
struct Main {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = AudioNormApp()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }
}

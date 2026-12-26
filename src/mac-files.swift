import AppKit
import Darwin

struct Entry: Codable, Equatable {
    let name: String
    let kind: String
    let added: Double?
    let modified: Double?
    let identity: String
}

struct Operation: Decodable {
    let name: String
    let target: String?
    let status: String
}

struct Batch: Decodable {
    let entries: [Entry]
    let operations: [Operation]
}

struct Request: Decodable {
    let action: String
    let batch: Batch?
}

struct Selection: Encodable {
    let name: String?
    let entries: [Entry]?
    let cancelled: Bool?
    let error: String?

    init(name: String? = nil, entries: [Entry]? = nil, cancelled: Bool? = nil, error: String? = nil) {
        self.name = name
        self.entries = entries
        self.cancelled = cancelled
        self.error = error
    }
}

struct Failure: Encodable { let error: String }

struct Result: Encodable {
    let name: String
    let target: String?
    let status: String
    let message: String?
}

struct LocalError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

let files = FileManager.default
let keys: Set<URLResourceKey> = [.isAliasFileKey, .addedToDirectoryDateKey]

func scan(_ folder: URL) throws -> [Entry] {
    let audioExtensions: Set<String> = ["mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "wma", "aif", "aiff", "aifc", "m4b", "m4p", "mp4", "webm", "caf", "amr", "3gp", "oga", "mka", "ac3", "ape", "wv", "mp2", "m4r"]
    let items = try files.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
    return items.map { item in
        let name = item.lastPathComponent
        // Keep every name for collision checks. Read dates only for audio files.
        var metadata = stat()
        let found = item.path.withCString { lstat($0, &metadata) }
        guard audioExtensions.contains(item.pathExtension.lowercased()), found == 0,
              metadata.st_mode & mode_t(S_IFMT) == mode_t(S_IFREG) else {
            return Entry(name: name, kind: found == 0 && metadata.st_mode & mode_t(S_IFMT) == mode_t(S_IFDIR) ? "directory" : "other", added: nil, modified: nil, identity: "")
        }
        let values = try? item.resourceValues(forKeys: keys)
        if values?.isAliasFile == true {
            return Entry(name: name, kind: "other", added: nil, modified: nil, identity: "")
        }
        let identity = [
            String(metadata.st_dev), String(metadata.st_ino), String(metadata.st_size),
            String(metadata.st_ctimespec.tv_sec), String(metadata.st_ctimespec.tv_nsec)
        ].joined(separator: "/")
        return Entry(name: name, kind: "file",
                     added: values?.addedToDirectoryDate.map { $0.timeIntervalSince1970 * 1000 },
                     modified: Double(metadata.st_mtimespec.tv_sec) * 1000 + Double(metadata.st_mtimespec.tv_nsec) / 1_000_000,
                     identity: identity)
    }.sorted { $0.name.utf8.lexicographicallyPrecedes($1.name.utf8) }
}

func send<T: Encodable>(_ value: T) throws {
    FileHandle.standardOutput.write(try JSONEncoder().encode(value))
}

func validName(_ name: String) -> Bool {
    !name.isEmpty && name != "." && name != ".." && !name.contains("/") && !name.contains("\0")
}

func recycle(_ source: URL) throws {
    do {
        try files.trashItem(at: source, resultingItemURL: nil)
        return
    } catch {
        let firstError = error
        // Finder's recycle service also handles volumes unsupported by FileManager.
        var finished = false
        var recycleError: Error?
        NSWorkspace.shared.recycle([source]) { _, error in
            recycleError = error
            finished = true
        }
        while !finished {
            RunLoop.current.run(until: Date().addingTimeInterval(0.05))
        }
        if let error = recycleError {
            throw LocalError("Corbeille inaccessible. Le fichier est conservé. macOS : \(firstError.localizedDescription) Finder : \(error.localizedDescription)")
        }
    }
}

func apply(_ folder: URL, batch: Batch) throws -> [Result] {
    guard try scan(folder) == batch.entries else {
        throw LocalError("Le dossier a changé depuis l’aperçu. Vérifie le nouveau plan.")
    }
    let regularNames = Set(batch.entries.filter { $0.kind == "file" }.map(\.name))
    guard batch.operations.allSatisfy({ operation in
        validName(operation.name) && regularNames.contains(operation.name) &&
        (operation.status == "trash" || (operation.status == "ready" && operation.target.map(validName) == true))
    }) else {
        throw LocalError("Le plan contient un nom de fichier invalide.")
    }

    return batch.operations.map { operation in
        let source = folder.appendingPathComponent(operation.name, isDirectory: false)
        do {
            if operation.status == "trash" {
                try recycle(source)
            } else if let target = operation.target {
                let destination = folder.appendingPathComponent(target, isDirectory: false)
                let moved = source.path.withCString { from in
                    destination.path.withCString { to in renamex_np(from, to, UInt32(RENAME_EXCL)) }
                }
                if moved != 0 {
                    let code = errno
                    if code == ENOTSUP || code == ENOSYS {
                        // exFAT and some network/cloud providers do not implement
                        // RENAME_EXCL. Foundation's move also refuses an existing target.
                        try files.moveItem(at: source, to: destination)
                    } else {
                        throw POSIXError(POSIXErrorCode(rawValue: code) ?? .EIO)
                    }
                }
            }
            return Result(name: operation.name, target: operation.target, status: operation.status, message: nil)
        } catch {
            return Result(name: operation.name, target: operation.target, status: "failed", message: error.localizedDescription)
        }
    }
}

func write<T: Encodable>(_ value: T, to url: URL) throws {
    try JSONEncoder().encode(value).write(to: url, options: .atomic)
}

func directoryIdentity(_ folder: URL) throws -> String {
    let values = try files.attributesOfItem(atPath: folder.path)
    guard values[.type] as? FileAttributeType == .typeDirectory,
          let device = values[.systemNumber] as? NSNumber,
          let inode = values[.systemFileNumber] as? NSNumber else {
        throw LocalError("Sélectionne de nouveau le dossier.")
    }
    return "\(device)/\(inode)"
}

func serveSelection(in session: URL) throws {
    let selectionFile = session.appendingPathComponent("selection.json")
    let app = NSApplication.shared
    app.setActivationPolicy(.regular)
    app.finishLaunching()
    app.activate(ignoringOtherApps: true)
    let panel = NSOpenPanel()
    panel.title = "AudioNorm — Choisir un dossier audio"
    panel.prompt = "Sélectionner"
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    panel.allowsMultipleSelection = false
    panel.makeKeyAndOrderFront(nil)
    guard panel.runModal() == .OK, let folder = panel.url else {
        try write(Selection(cancelled: true), to: selectionFile)
        return
    }
    panel.orderOut(nil)
    panel.close()

    let scoped = folder.startAccessingSecurityScopedResource()
    defer { if scoped { folder.stopAccessingSecurityScopedResource() } }
    let identity: String
    do {
        identity = try directoryIdentity(folder)
        try write(Selection(name: folder.lastPathComponent, entries: scan(folder)), to: selectionFile)
    } catch {
        try write(Selection(error: error.localizedDescription), to: selectionFile)
        return
    }

    app.hide(nil)
    app.setActivationPolicy(.accessory)
    if let parent = ProcessInfo.processInfo.environment["AUDIONORM_PARENT_PID"],
       let pid = Int32(parent), let owner = NSRunningApplication(processIdentifier: pid) {
        owner.activate(options: [.activateIgnoringOtherApps])
    }
    let command = session.appendingPathComponent("request.json")
    let result = session.appendingPathComponent("response.json")
    var expiry = Date().addingTimeInterval(3600)
    while Date() < expiry && files.fileExists(atPath: session.path) {
        if files.fileExists(atPath: command.path) {
            do {
                let data = try Data(contentsOf: command)
                try files.removeItem(at: command)
                let request = try JSONDecoder().decode(Request.self, from: data)
                guard try directoryIdentity(folder) == identity else {
                    throw LocalError("Le dossier a été déplacé ou remplacé. Sélectionne-le de nouveau.")
                }
                switch request.action {
                case "scan": try write(scan(folder), to: result)
                case "apply":
                    guard let batch = request.batch else { throw LocalError("Plan manquant.") }
                    try write(apply(folder, batch: batch), to: result)
                default: throw LocalError("Commande locale inconnue.")
                }
            } catch {
                try write(Failure(error: error.localizedDescription), to: result)
            }
            expiry = Date().addingTimeInterval(3600)
        }
        // This process still owns an AppKit connection after closing the picker.
        // Pump its event queue so macOS activation and input requests can finish.
        RunLoop.current.run(until: Date().addingTimeInterval(0.1))
    }
}

do {
    let arguments = CommandLine.arguments
    guard arguments.count == 3 else { throw LocalError("Commande locale invalide.") }
    let folder = URL(fileURLWithPath: arguments[2], isDirectory: true)
    switch arguments[1] {
    case "pick": try serveSelection(in: folder)
    case "scan": try send(scan(folder))
    case "apply":
        let batch = try JSONDecoder().decode(Batch.self, from: FileHandle.standardInput.readDataToEndOfFile())
        try send(apply(folder, batch: batch))
    default: throw LocalError("Commande locale inconnue.")
    }
} catch {
    FileHandle.standardError.write(Data(error.localizedDescription.utf8))
    exit(1)
}

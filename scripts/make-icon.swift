import AppKit

let size = 1024
guard let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
                                  bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                                  isPlanar: false, colorSpaceName: .deviceRGB,
                                  bytesPerRow: 0, bitsPerPixel: 0),
      let context = NSGraphicsContext(bitmapImageRep: bitmap) else { fatalError("Image impossible") }

NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = context
context.imageInterpolation = .high

let background = NSBezierPath(roundedRect: NSRect(x: 42, y: 42, width: 940, height: 940), xRadius: 210, yRadius: 210)
NSGradient(starting: NSColor(calibratedRed: 0.18, green: 0.31, blue: 0.23, alpha: 1),
           ending: NSColor(calibratedRed: 0.10, green: 0.18, blue: 0.15, alpha: 1))!
    .draw(in: background, angle: -35)

NSColor(calibratedRed: 0.39, green: 0.55, blue: 0.37, alpha: 0.38).setStroke()
background.lineWidth = 7
background.stroke()

let tab = NSBezierPath(roundedRect: NSRect(x: 180, y: 680, width: 320, height: 115), xRadius: 42, yRadius: 42)
NSColor(calibratedRed: 0.76, green: 0.90, blue: 0.58, alpha: 1).setFill()
tab.fill()

let folder = NSBezierPath(roundedRect: NSRect(x: 178, y: 258, width: 670, height: 482), xRadius: 78, yRadius: 78)
NSGradient(starting: NSColor(calibratedRed: 0.88, green: 0.96, blue: 0.72, alpha: 1),
           ending: NSColor(calibratedRed: 0.70, green: 0.86, blue: 0.51, alpha: 1))!
    .draw(in: folder, angle: 90)

let bars: [CGFloat] = [82, 142, 204, 116, 238, 164, 100, 184, 120]
for (index, height) in bars.enumerated() {
    let x = CGFloat(275 + index * 53)
    let path = NSBezierPath(roundedRect: NSRect(x: x, y: 499 - height / 2, width: 23, height: height), xRadius: 11, yRadius: 11)
    NSColor(calibratedRed: 0.25, green: 0.43, blue: 0.29, alpha: 1).setFill()
    path.fill()
}

let corner = NSBezierPath(ovalIn: NSRect(x: 682, y: 191, width: 174, height: 174))
NSColor(calibratedRed: 0.95, green: 0.62, blue: 0.39, alpha: 1).setFill()
corner.fill()
let inner = NSBezierPath(ovalIn: NSRect(x: 732, y: 241, width: 74, height: 74))
NSColor(calibratedRed: 0.18, green: 0.31, blue: 0.23, alpha: 1).setFill()
inner.fill()

context.flushGraphics()
NSGraphicsContext.restoreGraphicsState()
guard let data = bitmap.representation(using: .png, properties: [:]) else { fatalError("PNG impossible") }
try data.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))

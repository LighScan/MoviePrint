import AppKit

let directory = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let size = NSSize(width: 640, height: 340)
for scale in [1, 2] {
    guard let bitmap = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: 640 * scale, pixelsHigh: 340 * scale,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
    ) else { throw CocoaError(.fileWriteUnknown) }
    bitmap.size = size
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    NSColor(white: 0.96, alpha: 1).setFill()
    NSRect(origin: .zero, size: size).fill()

    let title = NSAttributedString(string: "Drag MoviePrint to Applications", attributes: [
        .font: NSFont.systemFont(ofSize: 22, weight: .semibold),
        .foregroundColor: NSColor(white: 0.14, alpha: 1)
    ])
    title.draw(at: NSPoint(x: (size.width - title.size().width) / 2, y: 272))

    let arrow = NSBezierPath()
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    arrow.lineWidth = 6
    arrow.move(to: NSPoint(x: 278, y: 165))
    arrow.line(to: NSPoint(x: 362, y: 165))
    arrow.move(to: NSPoint(x: 342, y: 185))
    arrow.line(to: NSPoint(x: 362, y: 165))
    arrow.line(to: NSPoint(x: 342, y: 145))
    NSColor(red: 0.9, green: 0.32, blue: 0.08, alpha: 1).setStroke()
    arrow.stroke()
    NSGraphicsContext.restoreGraphicsState()

    guard let png = bitmap.representation(using: .png, properties: [:]) else {
        throw CocoaError(.fileWriteUnknown)
    }
    try png.write(to: directory.appendingPathComponent(scale == 1 ? "Install.png" : "Install@2x.png"))
}

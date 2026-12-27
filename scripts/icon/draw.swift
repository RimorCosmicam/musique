import AppKit
// draw in.svg out.png pixels
let a = CommandLine.arguments, s = Int(a[3])!, r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: s, pixelsHigh: s, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r); NSImage(contentsOfFile: a[1])!.draw(in: NSRect(x: 0, y: 0, width: s, height: s)); try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[2]))

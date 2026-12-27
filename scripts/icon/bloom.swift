// Puts the icon together: the tile, blurred light from the strings kept inside it, then the strings themselves.
// bloom <folder> <mac|win> <strings> <pixels> <strength> <out.png>
import AppKit
import CoreImage.CIFilterBuiltins
let a = CommandLine.arguments, dir = a[1], who = a[2], kind = a[3], px = Int(a[4])!, strength = Double(a[5])!, S = 1024
let space = CGColorSpace(name: CGColorSpace.sRGB)!, whole = CGRect(x: 0, y: 0, width: S, height: S)
func draw(_ f: String) -> CIImage {
    let c = CGContext(data: nil, width: S, height: S, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false); NSImage(contentsOfFile: "\(dir)/\(who)-\(f).svg")!.draw(in: whole); return CIImage(cgImage: c.makeImage()!)
}
let back = draw("back"), light = draw("\(kind)-glow"); var im = back
for (r, k) in [(12.0, 0.75), (34.0, 0.8), (84.0, 0.95)] {
    let b = CIFilter.gaussianBlur(); b.inputImage = light; b.radius = Float(r)
    let m = CIFilter.colorMatrix(); m.inputImage = b.outputImage!.cropped(to: whole); let v = k * strength; m.rVector = CIVector(x: v, y: 0, z: 0, w: 0); m.gVector = CIVector(x: 0, y: v, z: 0, w: 0); m.bVector = CIVector(x: 0, y: 0, z: v, w: 0); m.aVector = CIVector(x: 0, y: 0, z: 0, w: v)
    let s = CIFilter.screenBlendMode(); s.inputImage = m.outputImage!; s.backgroundImage = im; let clip = CIFilter.sourceInCompositing(); clip.inputImage = s.outputImage!; clip.backgroundImage = back; im = clip.outputImage!
}
im = draw(kind).composited(over: im)
let scale = CIFilter.lanczosScaleTransform(); scale.inputImage = im; scale.scale = Float(px) / Float(S)
let ctx = CIContext(options: [.workingColorSpace: space]); try! ctx.writePNGRepresentation(of: scale.outputImage!, to: URL(fileURLWithPath: a[6]), format: .RGBA8, colorSpace: space)

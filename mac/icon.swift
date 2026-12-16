// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit

let directory = URL(fileURLWithPath: CommandLine.arguments[1])
let space = CGColorSpace(name: CGColorSpace.sRGB)!

func color(_ hex: Int, _ alpha: CGFloat = 1) -> CGColor {
    let components = [16, 8, 0].map { CGFloat(hex >> $0 & 255) / 255 }
    return CGColor(colorSpace: space, components: components + [alpha])!
}

func gradient(_ colors: CGColor...) -> CGGradient {
    CGGradient(colorsSpace: space, colors: colors as CFArray, locations: nil)!
}

func shape(_ x: CGFloat, _ y: CGFloat, _ curves: [CGFloat]...) -> CGPath {
    let path = CGMutablePath()
    path.move(to: CGPoint(x: x, y: y))
    for c in curves {
        path.addCurve(to: CGPoint(x: c[4], y: c[5]), control1: CGPoint(x: c[0], y: c[1]),
                      control2: CGPoint(x: c[2], y: c[3]))
    }
    path.closeSubpath()
    return path
}

func draw(_ ctx: CGContext, size: Int) {
    ctx.translateBy(x: 0, y: CGFloat(size))
    ctx.scaleBy(x: CGFloat(size) / 1024, y: -CGFloat(size) / 1024)
    func fill(_ path: CGPath, _ paint: CGColor, blur: CGFloat = 0, offset: CGFloat = 0) {
        ctx.saveGState()
        if blur > 0 {
            let scale = CGFloat(size) / 1024
            ctx.setShadow(offset: CGSize(width: 0, height: -offset * scale), blur: blur * scale,
                          color: color(0x314311, 0.24))
        }
        ctx.setFillColor(paint)
        ctx.addPath(path)
        ctx.fillPath()
        ctx.restoreGState()
    }
    func shade(_ path: CGPath, _ paint: CGGradient, _ start: CGPoint, _ end: CGPoint) {
        ctx.saveGState()
        ctx.addPath(path)
        ctx.clip()
        ctx.drawLinearGradient(paint, start: start, end: end, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        ctx.restoreGState()
    }
    let tile = CGPath(roundedRect: CGRect(x: 100, y: 100, width: 824, height: 824),
                      cornerWidth: 190, cornerHeight: 190, transform: nil)
    fill(tile, color(0xe3e8ce), blur: 24, offset: 12)
    shade(tile, gradient(color(0xffffff), color(0xfffef4), color(0xf2f3da)), CGPoint(x: 450, y: 100), CGPoint(x: 590, y: 924))

    let leaf = shape(538, 288, [566, 200, 666, 176, 756, 202], [709, 294, 625, 332, 538, 288])
    fill(leaf, color(0x438435), blur: 12, offset: 7)
    shade(leaf, gradient(color(0x12623f), color(0x86c541)), CGPoint(x: 538, y: 310), CGPoint(x: 738, y: 186))
    let fold = shape(538, 288, [614, 268, 670, 220, 756, 202], [709, 294, 625, 332, 538, 288])
    shade(fold, gradient(color(0x0b523a), color(0x51a033)), CGPoint(x: 547, y: 295), CGPoint(x: 731, y: 222))
    let stem = shape(533, 350, [538, 297, 518, 257, 483, 230], [466, 216, 495, 187, 512, 200],
                     [551, 236, 568, 290, 561, 351])
    shade(stem, gradient(color(0x936331), color(0x4b341e)), CGPoint(x: 484, y: 224), CGPoint(x: 554, y: 301))

    let pear = shape(544, 316, [667, 316, 636, 446, 710, 546], [824, 702, 709, 846, 499, 841],
                     [293, 837, 183, 690, 318, 533], [419, 417, 418, 306, 544, 316])
    fill(pear, color(0xa3be24), blur: 27, offset: 19)
    ctx.saveGState()
    ctx.addPath(pear)
    ctx.clip()
    ctx.drawRadialGradient(gradient(color(0xfaff92), color(0xd7ed48), color(0x9aca24), color(0x559b20)),
        startCenter: CGPoint(x: 426, y: 462), startRadius: 0, endCenter: CGPoint(x: 390, y: 452),
        endRadius: 441, options: .drawsAfterEndLocation)
    ctx.drawRadialGradient(gradient(color(0xffda36, 0.81), color(0xffda36, 0)),
        startCenter: CGPoint(x: 391, y: 775), startRadius: 0, endCenter: CGPoint(x: 391, y: 775),
        endRadius: 286, options: [])
    ctx.restoreGState()

    let shine = shape(432, 461, [453, 395, 491, 347, 532, 348], [543, 349, 546, 359, 533, 365],
                      [491, 385, 476, 432, 459, 470], [447, 491, 423, 485, 432, 461])
    shade(shine, gradient(color(0xffffff, 0.87), color(0xffffff, 0.18)), CGPoint(x: 516, y: 351), CGPoint(x: 443, y: 485))
    for x in [406, 570] {
        let eye = CGPath(ellipseIn: CGRect(x: x, y: 588, width: 43, height: 70), transform: nil)
        fill(eye, color(0x233b17))
    }
    if size >= 64 {
        for x in [369, 650] {
            for delta in [-16, 0, 16] {
                let dot = CGPath(ellipseIn: CGRect(x: x + delta - 5, y: delta == 0 ? 654 : 667, width: 10, height: 10), transform: nil)
                fill(dot, color(0x747d15, 0.5))
            }
        }
    }
}

for width in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let size = width * scale
        let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                            space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        draw(ctx, size: size)
        let image = NSBitmapImageRep(cgImage: ctx.makeImage()!)
        let file = "icon_\(width)x\(width)" + (scale == 2 ? "@2x" : "") + ".png"
        try image.representation(using: .png, properties: [:])!.write(to: directory.appendingPathComponent(file))
    }
}

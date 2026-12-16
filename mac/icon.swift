// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit
let dir = URL(fileURLWithPath:CommandLine.arguments[1])
for width in [16,32,128,256,512] {
    for scale in [1,2] {
        let n=width*scale
        let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:n,pixelsHigh:n,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
        let transform=NSAffineTransform()
        transform.scale(by:CGFloat(n)/1024)
        transform.concat()
        let bg=NSBezierPath(roundedRect:NSRect(x:100,y:100,width:824,height:824),xRadius:190,yRadius:190)
        NSGraphicsContext.saveGraphicsState()
        let shadow=NSShadow();shadow.shadowColor=NSColor.black.withAlphaComponent(0.26);shadow.shadowBlurRadius=25;shadow.shadowOffset=NSSize(width:0,height:-12);shadow.set()
        NSColor.black.setFill();bg.fill()
        NSGraphicsContext.restoreGraphicsState()
        func rgb(_ r:CGFloat,_ g:CGFloat,_ b:CGFloat)->NSColor {NSColor(srgbRed:r/255,green:g/255,blue:b/255,alpha:1)}
        NSGradient(starting:rgb(255,151,56),ending:rgb(202,56,13))!.draw(in:bg,angle:-65)
        for (i,(x,y)) in [(250,250),(250,546),(546,250),(565,568)].enumerated(){
            NSGraphicsContext.saveGraphicsState()
            let t=NSAffineTransform();t.translateX(by:CGFloat(x+114),yBy:CGFloat(y+114));if i==3{t.rotate(byDegrees:-14)};t.concat()
            let p=NSBezierPath(roundedRect:NSRect(x:-114,y:-114,width:228,height:228),xRadius:58,yRadius:58)
            let s=NSShadow();s.shadowColor=rgb(106,39,9).withAlphaComponent(0.22);s.shadowBlurRadius=14;s.shadowOffset=NSSize(width:0,height:-9);s.set()
            [rgb(255,227,183),rgb(255,249,231),rgb(255,249,231),rgb(255,205,65)][i].setFill();p.fill()
            NSGraphicsContext.restoreGraphicsState()
        }
        let file="icon_\(width)x\(width)"+(scale==2 ? "@2x":"")+".png"
        try! rep.representation(using:.png,properties:[:])!.write(to:dir.appendingPathComponent(file))
    }
}

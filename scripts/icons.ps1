# Rebuild the Rivu branch mark at Edge icon sizes. Windows PowerShell / pwsh.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$dir = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\extension\icons'))
[IO.Directory]::CreateDirectory($dir) | Out-Null
foreach ($size in 16,32,48,128) {
    $image = [Drawing.Bitmap]::new($size,$size)
    $g = [Drawing.Graphics]::FromImage($image)
    $g.SmoothingMode = 'AntiAlias'
    $g.ScaleTransform(($size / 128.0),($size / 128.0))
    $bg = [Drawing.Drawing2D.GraphicsPath]::new()
    $bg.AddArc(2,2,56,56,180,90)
    $bg.AddArc(70,2,56,56,270,90)
    $bg.AddArc(70,70,56,56,0,90)
    $bg.AddArc(2,70,56,56,90,90)
    $bg.CloseFigure()
    $brush = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(12,8),[Drawing.Point]::new(100,124),[Drawing.Color]::FromArgb(13,141,118),[Drawing.Color]::FromArgb(5,66,74))
    $g.FillPath($brush,$bg)
    $pen = [Drawing.Pen]::new([Drawing.Color]::FromArgb(150,247,189),15)
    $pen.StartCap = $pen.EndCap = 'Round'
    $g.DrawBezier($pen,30,92,74,92,58,35,97,35)
    $pen.Color=[Drawing.Color]::White
    $g.DrawBezier($pen,30,36,67,36,57,92,97,92)
    $g.Dispose()
    $image.Save((Join-Path $dir "$size.png"),[Drawing.Imaging.ImageFormat]::Png)
    $pen.Dispose()
    $brush.Dispose()
    $bg.Dispose()
    $image.Dispose()
}

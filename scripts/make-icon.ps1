Add-Type -AssemblyName System.Drawing

$size = 1024
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.Clear([System.Drawing.Color]::Transparent)

# Rounded-square container with a soft indigo gradient
$rect = New-Object System.Drawing.Rectangle(32, 32, ($size - 64), ($size - 64))
$radius = 230
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$d = $radius * 2
$path.AddArc($rect.X, $rect.Y, $d, $d, 180, 90)
$path.AddArc($rect.Right - $d, $rect.Y, $d, $d, 270, 90)
$path.AddArc($rect.Right - $d, $rect.Bottom - $d, $d, $d, 0, 90)
$path.AddArc($rect.X, $rect.Bottom - $d, $d, $d, 90, 90)
$path.CloseFigure()

$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Point(0, 0)),
    (New-Object System.Drawing.Point($size, $size)),
    [System.Drawing.Color]::FromArgb(255, 108, 82, 168),
    [System.Drawing.Color]::FromArgb(255, 58, 42, 104))
$g.FillPath($brush, $path)

# Open book: two page panels with a spine gap
$pageBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 252, 250, 255))
$accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 226, 186, 92))
$shadow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(60, 20, 10, 40))

$lw = 300; $lh = 400; $gap = 26
$leftRect = New-Object System.Drawing.Rectangle(($size / 2 - $gap / 2 - $lw), ($size / 2 - $lh / 2), $lw, $lh)
$rightRect = New-Object System.Drawing.Rectangle(($size / 2 + $gap / 2), ($size / 2 - $lh / 2), $lw, $lh)

$shadowPathL = New-Object System.Drawing.Drawing2D.GraphicsPath
$shadowPathL.AddArc(($leftRect.X - 6), ($leftRect.Y + 14), 60, 60, 180, 90)
$shadowPathL.AddArc(($leftRect.Right - 54), ($leftRect.Y + 14), 60, 60, 270, 90)
$shadowPathL.AddArc(($leftRect.Right - 54), ($leftRect.Bottom - 46), 60, 60, 0, 90)
$shadowPathL.AddArc(($leftRect.X - 6), ($leftRect.Bottom - 46), 60, 60, 90, 90)
$shadowPathL.CloseFigure()
$g.FillPath($shadow, $shadowPathL)

$g.FillRectangle($pageBrush, $leftRect)
$g.FillRectangle($pageBrush, $rightRect)

# Accent bars suggesting page content
$g.FillRectangle($accent, ($leftRect.X + 52), ($leftRect.Y + 64), 150, 22)
$g.FillRectangle($accent, ($rightRect.X + 52), ($rightRect.Y + 64), 110, 22)

# Spine highlight
$spinePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(90, 255, 255, 255), 10)
$g.DrawLine($spinePen, ($size / 2), ($size / 2 - $lh / 2 + 8), ($size / 2), ($size / 2 + $lh / 2 - 8))

$g.Dispose()
$bmp.Save("$PSScriptRoot\icon-source.png", [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output "wrote $PSScriptRoot\icon-source.png"

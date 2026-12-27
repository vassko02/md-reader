# Draws the application icon (a document with the "M down-arrow" mark) into assets\md-reader.ico.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function New-IconImage([int] $size) {
    $bitmap = New-Object System.Drawing.Bitmap $size, $size
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = 'AntiAlias'
    $unit = $size / 32.0

    $shape = New-Object System.Drawing.Drawing2D.GraphicsPath
    $radius = 12 * $unit
    $box = New-Object System.Drawing.RectangleF (1 * $unit), (1 * $unit), (30 * $unit), (30 * $unit)
    $shape.AddArc($box.X, $box.Y, $radius, $radius, 180, 90)
    $shape.AddArc($box.Right - $radius, $box.Y, $radius, $radius, 270, 90)
    $shape.AddArc($box.Right - $radius, $box.Bottom - $radius, $radius, $radius, 0, 90)
    $shape.AddArc($box.X, $box.Bottom - $radius, $radius, $radius, 90, 90)
    $shape.CloseFigure()
    $blue = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 10, 87, 164))
    $graphics.FillPath($blue, $shape)

    $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), (2.6 * $unit)
    $pen.LineJoin = 'Round'
    $points = { param($pairs) [System.Drawing.PointF[]] ($pairs | ForEach-Object { New-Object System.Drawing.PointF ($_[0] * $unit), ($_[1] * $unit) }) }
    $graphics.DrawLines($pen, (& $points @((6, 22), (6, 10), (11, 16), (16, 10), (16, 22))))
    $graphics.DrawLine($pen, (23 * $unit), (10 * $unit), (23 * $unit), (21 * $unit))
    $graphics.DrawLines($pen, (& $points @((19.5, 17.5), (23, 21.5), (26.5, 17.5))))

    $stream = New-Object System.IO.MemoryStream
    $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
    , $stream.ToArray()
}

$sizes = 16, 20, 24, 32, 48, 64, 128, 256
$images = @($sizes | ForEach-Object { , (New-IconImage $_) })
$output = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter $output
$writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $dimension = [byte]($sizes[$i] % 256)
    $writer.Write($dimension); $writer.Write($dimension); $writer.Write([byte]0); $writer.Write([byte]0)
    $writer.Write([uint16]1); $writer.Write([uint16]32)
    $writer.Write([uint32]$images[$i].Length); $writer.Write([uint32]$offset)
    $offset += $images[$i].Length
}
$images | ForEach-Object { $writer.Write([byte[]]$_) }
[System.IO.File]::WriteAllBytes((Join-Path $PSScriptRoot '..\assets\md-reader.ico'), $output.ToArray())

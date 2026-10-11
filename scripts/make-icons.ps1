# Генерирует иконки PWA через System.Drawing — без внешних сервисов.
# Использование:  npm run icons
#                 powershell -File scripts/make-icons.ps1 -Glyph "✂" -Color "#e0457b"
param(
  [string]$Glyph  = [char]0x2702,
  [string]$Color  = '#e0457b',
  [string]$OutDir = (Join-Path $PSScriptRoot '..\webapp\icons')
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }
$rgb = [System.Drawing.ColorTranslator]::FromHtml($Color)

function New-Icon {
  param([int]$Size, [string]$Path, [double]$Inset)
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear($rgb)
  $box = [int]($Size * $Inset)
  $off = [int](($Size - $box) / 2)
  $font = New-Object System.Drawing.Font('Segoe UI Symbol', ($box * 0.56), [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = 'Center'
  $fmt.LineAlignment = 'Center'
  $rect = New-Object System.Drawing.RectangleF($off, $off, $box, $box)
  $g.DrawString($Glyph, $font, [System.Drawing.Brushes]::White, $rect, $fmt)
  $g.Dispose()
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host "  $([System.IO.Path]::GetFileName($Path))  ${Size}x${Size}"
}

Write-Host "Icons -> $OutDir"
New-Icon -Size 192 -Path (Join-Path $OutDir 'icon-192.png')          -Inset 1.0
New-Icon -Size 512 -Path (Join-Path $OutDir 'icon-512.png')          -Inset 1.0
New-Icon -Size 512 -Path (Join-Path $OutDir 'icon-maskable-512.png') -Inset 0.62

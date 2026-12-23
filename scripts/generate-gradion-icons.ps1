Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$mark = Join-Path $root 'public/brand/gradion-symbol.png'
$solid = Join-Path $root 'public/brand/gradion-symbol-solid.png'

function Export-Icon([string]$source, [string]$target, [int]$size) {
  $sourceImage = [System.Drawing.Image]::FromFile($source)
  $output = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($output)
  try {
    $graphics.Clear([System.Drawing.Color]::Transparent)
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.DrawImage($sourceImage, 0, 0, $size, $size)
    $directory = Split-Path -Parent $target
    if (!(Test-Path -LiteralPath $directory)) { New-Item -ItemType Directory -Path $directory | Out-Null }
    $output.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $graphics.Dispose()
    $output.Dispose()
    $sourceImage.Dispose()
  }
}

$targets = @(
  @{ Source = $mark; Path = 'public/favicon.png'; Size = 64 },
  @{ Source = $solid; Path = 'public/apple-touch-icon.png'; Size = 180 },
  @{ Source = $solid; Path = 'public/icons/icon-192.png'; Size = 192 },
  @{ Source = $solid; Path = 'public/icons/icon-512.png'; Size = 512 },
  @{ Source = $solid; Path = 'public/icons/icon-maskable-512.png'; Size = 512 },
  @{ Source = $solid; Path = 'mobile-native/assets/icon.png'; Size = 1024 },
  @{ Source = $mark; Path = 'mobile-native/assets/android-icon-foreground.png'; Size = 1024 },
  @{ Source = $mark; Path = 'mobile-native/assets/android-icon-monochrome.png'; Size = 1024 },
  @{ Source = $mark; Path = 'mobile-native/assets/splash-icon.png'; Size = 1024 },
  @{ Source = $mark; Path = 'mobile-native/assets/favicon.png'; Size = 64 }
)

foreach ($target in $targets) {
  Export-Icon $target.Source (Join-Path $root $target.Path) $target.Size
}

$densities = @(
  @{ Name = 'mdpi'; Scale = 1 },
  @{ Name = 'hdpi'; Scale = 1.5 },
  @{ Name = 'xhdpi'; Scale = 2 },
  @{ Name = 'xxhdpi'; Scale = 3 },
  @{ Name = 'xxxhdpi'; Scale = 4 }
)

foreach ($density in $densities) {
  $capacitorFolder = Join-Path $root "mobile-capacitor/android/app/src/main/res/mipmap-$($density.Name)"
  Export-Icon $solid (Join-Path $capacitorFolder 'ic_launcher.png') ([int](48 * $density.Scale))
  Export-Icon $solid (Join-Path $capacitorFolder 'ic_launcher_round.png') ([int](48 * $density.Scale))
  Export-Icon $mark (Join-Path $capacitorFolder 'ic_launcher_foreground.png') ([int](108 * $density.Scale))

  $twaFolder = Join-Path $root "android/twa/app/src/main/res/mipmap-$($density.Name)"
  Export-Icon $solid (Join-Path $twaFolder 'ic_launcher.png') ([int](48 * $density.Scale))
  Export-Icon $mark (Join-Path $twaFolder 'ic_maskable.png') ([int](82 * $density.Scale))
}

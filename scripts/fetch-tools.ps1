# Fetches the programs the Descargar panel runs into assets/bin, where
# electron-builder picks them up for the Windows build (electron-builder.yml,
# win.extraResources). Run before packaging:
#
#   pwsh scripts/fetch-tools.ps1
#
#   yt-dlp.exe              latest release, checked against its SHA2-256SUMS
#   ffmpeg.exe, ffprobe.exe BtbN's LGPL Windows build (merging video + audio,
#                           converting to mp3)
#
# yt-dlp updates itself after install (src/main/downloader.ts), so the copy
# bundled here only has to be recent enough to start with.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$bin = Join-Path $PSScriptRoot '..\assets\bin'
New-Item -ItemType Directory -Force $bin | Out-Null
$work = Join-Path ([IO.Path]::GetTempPath()) "vea-tools-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force $work | Out-Null

try {
  # ── yt-dlp ────────────────────────────────────────────────────────────────
  $base = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
  $exe = Join-Path $bin 'yt-dlp.exe'
  Invoke-WebRequest "$base/yt-dlp.exe" -OutFile $exe
  $sums = (Invoke-WebRequest "$base/SHA2-256SUMS").Content
  if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
  $expected = ($sums -split "`n" | Where-Object { $_ -match '\syt-dlp\.exe\s*$' } | Select-Object -First 1).Split(' ')[0]
  $actual = (Get-FileHash $exe -Algorithm SHA256).Hash
  if (-not $expected -or $actual -ne $expected.ToUpper()) { throw "yt-dlp.exe checksum mismatch ($actual vs $expected)" }
  Invoke-WebRequest 'https://raw.githubusercontent.com/yt-dlp/yt-dlp/master/LICENSE' -OutFile (Join-Path $bin 'LICENSE-yt-dlp.txt')
  "yt-dlp $(& $exe --version)"

  # ── ffmpeg ────────────────────────────────────────────────────────────────
  $zip = Join-Path $work 'ffmpeg.zip'
  Invoke-WebRequest 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip' -OutFile $zip
  Expand-Archive $zip -DestinationPath $work
  foreach ($name in 'ffmpeg.exe', 'ffprobe.exe') {
    $found = Get-ChildItem $work -Recurse -Filter $name | Select-Object -First 1
    if (-not $found) { throw "$name not found in the ffmpeg build" }
    Copy-Item $found.FullName (Join-Path $bin $name) -Force
  }
  $license = Get-ChildItem $work -Recurse -Filter 'LICENSE*' | Select-Object -First 1
  if ($license) { Copy-Item $license.FullName (Join-Path $bin 'LICENSE-ffmpeg.txt') -Force }
  (& (Join-Path $bin 'ffmpeg.exe') -version | Select-Object -First 1)
}
finally {
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}

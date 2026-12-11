[CmdletBinding()]
param(
  [string]$Version = $env:RECEIPT_VERSION,
  [string]$ReleaseDirectory
)

$ErrorActionPreference = 'Stop'
$repository = 'juaandominguez/receipt'
$pnpmVersion = '11.25.0'

function Stop-Install([string]$Message) {
  throw "Receipt install error: $Message"
}

if ([string]::IsNullOrWhiteSpace($Version)) { $Version = 'latest' }
if ($ReleaseDirectory -and $Version -eq 'latest') {
  Stop-Install 'Specify -Version when using -ReleaseDirectory.'
}

$nodeCommand = Get-Command 'node.exe' -ErrorAction SilentlyContinue
$npmCommand = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue
$tarCommand = Get-Command 'tar.exe' -ErrorAction SilentlyContinue
if (-not $nodeCommand) { Stop-Install 'Node.js 22.13 or newer is required.' }
if (-not $npmCommand) { Stop-Install 'npm.cmd is required; install it with Node.js.' }
if (-not $tarCommand) { Stop-Install 'tar.exe is required (included with supported Windows versions).' }

$nodeVersionOutput = (& $nodeCommand.Source --version).Trim()
if ($nodeVersionOutput -notmatch '^v(\d+)\.(\d+)\.(\d+)') {
  Stop-Install "Could not read the Node.js version: $nodeVersionOutput"
}
$nodeMajor = [int]$Matches[1]
$nodeMinor = [int]$Matches[2]
if (($nodeMajor -lt 22) -or (($nodeMajor -eq 22) -and ($nodeMinor -lt 13))) {
  Stop-Install "Node.js 22.13 or newer is required; found $nodeVersionOutput."
}

if ($Version -eq 'latest') {
  $headers = @{
    Accept = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
    'User-Agent' = 'Receipt-Installer'
  }
  $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repository/releases/latest" -Headers $headers
  $Version = [string]$release.tag_name
}
if ($Version -notmatch '^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$') {
  Stop-Install 'Version must be a release tag such as v1.2.3.'
}
if (-not $Version.StartsWith('v')) { $Version = "v$Version" }

$archiveName = "receipt-$Version.tar.gz"
$releaseUrl = "https://github.com/$repository/releases/download/$Version"
if ([string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
  Stop-Install 'LOCALAPPDATA is not set.'
}
$dataRoot = Join-Path $env:LOCALAPPDATA 'Receipt'
$versionsDir = Join-Path $dataRoot 'versions'
$installDir = Join-Path $versionsDir $Version
$binDir = Join-Path $dataRoot 'bin'
$null = New-Item -ItemType Directory -Force -Path $versionsDir, $binDir

function Activate-Receipt([string]$InstalledPath, [string]$ReleaseTag) {
  $cli = Join-Path $InstalledPath 'packages\cli\dist\cli.js'
  if (-not (Test-Path -LiteralPath $cli -PathType Leaf)) {
    Stop-Install "The existing installation is incomplete: $InstalledPath"
  }
  $versionFile = Join-Path $dataRoot 'current-version'
  $versionTemp = "$versionFile.$PID.tmp"
  [IO.File]::WriteAllText($versionTemp, $ReleaseTag, [Text.Encoding]::ASCII)
  Move-Item -LiteralPath $versionTemp -Destination $versionFile -Force

  $shim = Join-Path $binDir 'receipt.cmd'
  $shimContents = @'
@echo off
setlocal
for /f "usebackq delims=" %%v in ("%LOCALAPPDATA%\Receipt\current-version") do set "version=%%v"
node "%LOCALAPPDATA%\Receipt\versions\%version%\packages\cli\dist\cli.js" %*
exit /b %errorlevel%
'@
  [IO.File]::WriteAllText($shim, $shimContents + [Environment]::NewLine, [Text.Encoding]::ASCII)

  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $pathEntries = @($userPath -split ';' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
  if (-not ($pathEntries | Where-Object { $_.TrimEnd('\') -ieq $binDir.TrimEnd('\') })) {
    $newUserPath = if ([string]::IsNullOrWhiteSpace($userPath)) { $binDir } else { "$userPath;$binDir" }
    [Environment]::SetEnvironmentVariable('Path', $newUserPath, 'User')
  }
  if (($env:Path -split ';' | Where-Object { $_.TrimEnd('\') -ieq $binDir.TrimEnd('\') }).Count -eq 0) {
    $env:Path = "$binDir;$env:Path"
  }
  Write-Host "Installed Receipt $ReleaseTag at $InstalledPath"
  Write-Host 'Added the Receipt bin directory to your user PATH. Open a new terminal, then run: receipt --help'
}

if (Test-Path -LiteralPath $installDir) {
  Activate-Receipt $installDir $Version
  return
}

$workDir = Join-Path $env:TEMP "receipt-install-$([Guid]::NewGuid().ToString('N'))"
$stagingDir = Join-Path $versionsDir ".staging-$Version-$([Guid]::NewGuid().ToString('N'))"
$null = New-Item -ItemType Directory -Path $workDir, $stagingDir
try {
  $checksums = Join-Path $workDir "receipt-$Version.SHA256SUMS"
  $archive = Join-Path $workDir $archiveName
  if ($ReleaseDirectory) {
    $ReleaseDirectory = (Resolve-Path -LiteralPath $ReleaseDirectory).Path
    $sourceChecksums = Join-Path $ReleaseDirectory "receipt-$Version.SHA256SUMS"
    $sourceArchive = Join-Path $ReleaseDirectory $archiveName
    if (-not (Test-Path -LiteralPath $sourceChecksums -PathType Leaf) -or
        -not (Test-Path -LiteralPath $sourceArchive -PathType Leaf)) {
      Stop-Install "Release directory must contain receipt-$Version.SHA256SUMS and $archiveName."
    }
    Copy-Item -LiteralPath $sourceChecksums -Destination $checksums
    Copy-Item -LiteralPath $sourceArchive -Destination $archive
  } else {
    Invoke-WebRequest -UseBasicParsing -Uri "$releaseUrl/receipt-$Version.SHA256SUMS" -OutFile $checksums
    Invoke-WebRequest -UseBasicParsing -Uri "$releaseUrl/$archiveName" -OutFile $archive
  }

  $escapedName = [regex]::Escape($archiveName)
  $matches = @(Get-Content -LiteralPath $checksums | Where-Object { $_ -match "^([A-Fa-f0-9]{64})  $escapedName$" })
  if ($matches.Count -ne 1) { Stop-Install "The release checksum manifest has no unique SHA-256 entry for $archiveName." }
  $expectedHash = [regex]::Match($matches[0], '^([A-Fa-f0-9]{64})').Groups[1].Value
  $actualHash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
  if ($actualHash -ine $expectedHash) { Stop-Install "SHA-256 verification failed for $archiveName." }

  $prefix = "receipt-$Version/"
  $entries = @(& $tarCommand.Source -tzf $archive)
  if ($LASTEXITCODE -ne 0 -or $entries.Count -eq 0) { Stop-Install 'Could not list release archive contents.' }
  foreach ($entry in $entries) {
    if (-not $entry.StartsWith($prefix, [StringComparison]::Ordinal) -or
        $entry.StartsWith('/') -or $entry.Contains('\') -or
        $entry.Split('/') -contains '..') {
      Stop-Install 'Unexpected or unsafe path in release archive.'
    }
  }

  & $tarCommand.Source -xzf $archive --strip-components=1 -C $stagingDir
  if ($LASTEXITCODE -ne 0) { Stop-Install 'Could not extract release archive.' }
  Push-Location $stagingDir
  try {
    & $npmCommand.Source exec --yes "--package=pnpm@$pnpmVersion" -- pnpm install --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { Stop-Install 'Dependency installation failed.' }
    & $npmCommand.Source exec --yes "--package=pnpm@$pnpmVersion" -- pnpm build
    if ($LASTEXITCODE -ne 0) { Stop-Install 'Receipt build failed.' }
  } finally {
    Pop-Location
  }

  $builtCli = Join-Path $stagingDir 'packages\cli\dist\cli.js'
  if (-not (Test-Path -LiteralPath $builtCli -PathType Leaf)) { Stop-Install 'The CLI build did not produce its entry point.' }
  Move-Item -LiteralPath $stagingDir -Destination $installDir
  Activate-Receipt $installDir $Version
} finally {
  if (Test-Path -LiteralPath $workDir) { Remove-Item -LiteralPath $workDir -Recurse -Force }
  if (Test-Path -LiteralPath $stagingDir) { Remove-Item -LiteralPath $stagingDir -Recurse -Force }
}

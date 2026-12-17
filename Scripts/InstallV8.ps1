# Copyright (c) 2026 @ChangQing. Licensed under the MIT License.

[CmdletBinding()]
param(
	# Optional absolute path to a local v8_bin_9.4.146.24.tgz archive.
	[string]$Archive,
	# Shared machine-local cache. Defaults to PUERTS_V8_ROOT or %LOCALAPPDATA%\Puerts\V8.
	[string]$Destination
)

$ErrorActionPreference = 'Stop'
$Version = '9.4.146.24'
$ArchiveName = "v8_bin_$Version.tgz"
$Url = "https://github.com/puerts/backend-v8/releases/download/V8_${Version}_240430/$ArchiveName"
$Sha256 = '0F72A8D9386BA9EEDCF58D3192A683198502BDF6D54DFA659C3BDF105CAA879A'

if (-not $Destination) {
	$Destination = $env:PUERTS_V8_ROOT
}
if (-not $Destination) {
	$LocalRoot = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
	if (-not $LocalRoot) {
		$LocalRoot = [Environment]::GetFolderPath([Environment+SpecialFolder]::UserProfile)
	}
	$Destination = Join-Path $LocalRoot 'Puerts\V8'
}
$Destination = [IO.Path]::GetFullPath($Destination)
$DownloadDir = Join-Path $Destination 'Downloads'
$Cache = Join-Path $DownloadDir $ArchiveName

if ($Archive) {
	if (-not [IO.Path]::IsPathFullyQualified($Archive)) {
		throw "Use an absolute -Archive path to $ArchiveName."
	}
	$Input = $Archive
	if (-not (Test-Path -LiteralPath $Input -PathType Leaf)) {
		throw "V8 archive not found: $Input"
	}
}
else {
	$Input = $Cache
	if (-not (Test-Path -LiteralPath $Cache -PathType Leaf)) {
		New-Item -ItemType Directory -Force -Path $DownloadDir | Out-Null
		$Part = "$Cache.$([Guid]::NewGuid().ToString('N')).part"
		try {
			Write-Host "Downloading $Url"
			Invoke-WebRequest -Uri $Url -OutFile $Part
			Move-Item -LiteralPath $Part -Destination $Cache
		}
		finally {
			if (Test-Path -LiteralPath $Part) {
				Remove-Item -LiteralPath $Part -Force
			}
		}
	}
}

$Digest = (Get-FileHash -LiteralPath $Input -Algorithm SHA256).Hash.ToUpperInvariant()
if ($Digest -ne $Sha256) {
	throw "V8 archive failed SHA-256 verification: $Input (expected $Sha256, got $Digest)"
}

New-Item -ItemType Directory -Force -Path $Destination | Out-Null
# The archive already contains its v8_<version> root directory.
& tar.exe -xzf $Input -C $Destination
if ($LASTEXITCODE -ne 0) {
	throw "Failed to extract $Input"
}

$InstallDir = Join-Path $Destination "v8_$Version"
if (-not (Test-Path -LiteralPath (Join-Path $InstallDir 'Inc') -PathType Container)) {
	throw "V8 payload did not extract to the expected layout: $InstallDir"
}
Write-Host "Installed Puerts V8 $Version in $InstallDir"

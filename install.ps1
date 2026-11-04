# Installs the paq command. Then: paq init <packs folder>; paq install
$ErrorActionPreference = "Stop"

if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
  powershell -c "irm bun.sh/install.ps1 | iex"
  $env:Path = "$env:USERPROFILE\.bun\bin;$env:Path"
}

Set-Location $PSScriptRoot
bun install
bun link
Write-Output "paq is installed. Next: paq init <packs folder>, then paq install."

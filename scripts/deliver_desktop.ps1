$ErrorActionPreference = 'Stop'
$taskRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$taskVersion = (Get-Content -Raw -LiteralPath (Join-Path $taskRoot 'package.json') | ConvertFrom-Json).version
$taskDesktop = [Environment]::GetFolderPath('Desktop')
$taskTarget = Join-Path $taskDesktop "Kauriram-v$taskVersion"
if (!(Test-Path -LiteralPath $taskTarget)) { New-Item -ItemType Directory -Path $taskTarget | Out-Null }
$taskFiles = @("releases/Kauriram-Energy-v$taskVersion.apk","releases/Kauriram-Codebase-v$taskVersion.zip",'MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md',"RELEASE_$taskVersion.md","verification/mobile-keys-$taskVersion/apk-verification.json","verification/mobile-keys-$taskVersion/published-manifest.json","verification/mobile-keys-$taskVersion/source-package-audit.json")
$taskFiles += 'ARGON_OCR_REVIEW_2026-10-21.md'
$taskProof = @()
foreach ($taskRelative in $taskFiles) {
 $taskSource = Join-Path $taskRoot $taskRelative
 $taskDest = Join-Path $taskTarget ([IO.Path]::GetFileName($taskSource))
 $taskSourceHash = (Get-FileHash -LiteralPath $taskSource -Algorithm SHA256).Hash.ToLowerInvariant()
 if (Test-Path -LiteralPath $taskDest) {
  if ((Get-FileHash -LiteralPath $taskDest -Algorithm SHA256).Hash.ToLowerInvariant() -ne $taskSourceHash) { throw "Existing delivery differs: $taskDest" }
 } else { Copy-Item -LiteralPath $taskSource -Destination $taskDest }
 if ((Get-FileHash -LiteralPath $taskDest -Algorithm SHA256).Hash.ToLowerInvariant() -ne $taskSourceHash) { throw 'Desktop copy mismatch' }
 $taskProof += [ordered]@{file=[IO.Path]::GetFileName($taskDest);bytes=(Get-Item -LiteralPath $taskDest).Length;sha256=$taskSourceHash}
}
$taskReceipt = [ordered]@{directory=$taskTarget;verified=$true;files=$taskProof} | ConvertTo-Json -Depth 5
$taskReceipt | Set-Content -LiteralPath (Join-Path $taskRoot "verification/mobile-keys-$taskVersion/desktop-delivery.json")
$taskReceipt | Set-Content -LiteralPath (Join-Path $taskTarget 'desktop-delivery.json')
Write-Output "Verified $($taskProof.Count) files in $taskTarget"

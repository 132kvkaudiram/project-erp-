param([ValidatePattern('^[a-z0-9-]{0,40}$')][string]$ArchiveTag = '')
$ErrorActionPreference = 'Stop'
$taskRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$taskVersion = (Get-Content -Raw -LiteralPath (Join-Path $taskRoot 'package.json') | ConvertFrom-Json).version
$taskArchiveSuffix = if ($ArchiveTag) { "-$ArchiveTag" } else { '' }
$taskZip = Join-Path $taskRoot "releases\Kauriram-Codebase-v$taskVersion$taskArchiveSuffix.zip"
if (Test-Path -LiteralPath $taskZip) { throw "Archive already exists: $taskZip" }
Add-Type -AssemblyName System.IO.Compression
$archiveStream = [IO.File]::Open($taskZip, [IO.FileMode]::CreateNew)
$archive = New-Object IO.Compression.ZipArchive($archiveStream, [IO.Compression.ZipArchiveMode]::Create, $false)
$count = 0
# Prune caches before descending: generated Gradle paths may exceed Windows path limits.
function Get-SourceFiles([string]$folderPath) {
  foreach ($sourceItem in Get-ChildItem -LiteralPath $folderPath -File) { $sourceItem }
  foreach ($sourceDir in Get-ChildItem -LiteralPath $folderPath -Directory) {
    if ($sourceDir.Name -match '^(node_modules|build|\.gradle.*|\.idea|\.git|\.cache)$') { continue }
    Get-SourceFiles $sourceDir.FullName
  }
}
try {
  $folders = @('src','public','resources','supabase','scripts','android')
  foreach ($folder in $folders) {
    $folderPath = Join-Path $taskRoot $folder
    foreach ($item in Get-SourceFiles $folderPath) {
      $relative = $item.FullName.Substring($taskRoot.Length + 1).Replace('\','/')
      if ($relative -match '(^|/)(node_modules|build|\.gradle[^/]*|\.idea|\.git|\.cache)(/|$)') { continue }
      if ($relative -match '^scripts/(scripts/|\.)' -or $relative -match '^scripts/.*\.(png|jpg|apk|zip|log)$') { continue }
      if ($relative -eq 'android/local.properties') { continue }
      $entry = $archive.CreateEntry("Kauriram-v$taskVersion/$relative", [IO.Compression.CompressionLevel]::Optimal)
      $entryStream = $entry.Open()
      $inputStream = [IO.File]::OpenRead($item.FullName)
      try { $inputStream.CopyTo($entryStream) } finally { $inputStream.Dispose(); $entryStream.Dispose() }
      $count++
    }
  }
  $rootFiles = @('package.json','package-lock.json','capacitor.config.json','vite.config.js','index.html','tailwind.config.js','postcss.config.js','.env.example','.gitignore','.eslintrc.cjs','AGENTS.md','README.md','kauriram.keystore','MOBILE_OCR_IMPLEMENTATION_PLAN_2026-10-13.md','MOBILE_OCR_WEBGUI_CHANGE_REPORT_2026-10-13.md','CLOUD_GRID_OCR_IMPLEMENTATION_2026-10-14.md',"RELEASE_$taskVersion.md")
  $rootFiles += "IMPLEMENTATION_PLAN_$taskVersion.md"
  $releaseVersion = [version]$taskVersion
  if ($releaseVersion -ge [version]'1.4.11') { $rootFiles += @('RELEASE_1.4.10.md','IMPLEMENTATION_PLAN_1.4.10.md') }
  if ($releaseVersion -ge [version]'1.4.10') { $rootFiles += @('RELEASE_1.4.9.md','IMPLEMENTATION_PLAN_1.4.9.md') }
  if ($releaseVersion -ge [version]'1.4.9') { $rootFiles += @('RELEASE_1.4.7.md','RELEASE_1.4.8.md') }
  if ($releaseVersion -ge [version]'1.4.7') { $rootFiles += @('RELEASE_1.4.4.md','RELEASE_1.4.5.md','RELEASE_1.4.6.md','IMPLEMENTATION_PLAN_1.4.6.md') }
  if ($releaseVersion -ge [version]'1.4.1') { $rootFiles += @('RELEASE_1.3.101.md','IMPLEMENTATION_PLAN_1.3.101.md') }
  if ($releaseVersion -ge [version]'1.4.2') { $rootFiles += @('RELEASE_1.4.1.md','IMPLEMENTATION_PLAN_1.4.1.md') }
  if ($releaseVersion -ge [version]'1.4.3') { $rootFiles += @('RELEASE_1.4.2.md','IMPLEMENTATION_PLAN_1.4.2.md') }
  if ($releaseVersion -ge [version]'1.4.4') { $rootFiles += @('RELEASE_1.4.3.md','IMPLEMENTATION_PLAN_1.4.3.md') }
  $rootFiles += @('RELEASE_1.3.66.md','RELEASE_1.3.67.md','RELEASE_1.3.68.md','RELEASE_1.3.81.md','RELEASE_1.3.82.md','RELEASE_1.3.83.md','RELEASE_1.3.84.md','RELEASE_1.3.85.md','RELEASE_1.3.86.md') | Where-Object { $_ -notin $rootFiles }
  $rootFiles += @('GEMINI_GRID_SELECTION_EVALUATION_2026-10-16.md','GEMINI_GRID_SELECTION_RETRY_2026-10-17.md')
  $rootFiles += @('OPENROUTER_VISION_CHECK_2026-10-17.md','RELEASE_1.3.70.md')
  $rootFiles += @('PHOTO_TEST_REVIEW_2026-10-18.md','CODEBASE_OCR_REVIEW_2026-10-18.md','ARGON_OCR_REVIEW_2026-10-21.md')
  $rootFiles += @('IMPLEMENTATION_PLAN_1.3.90.md','DEEP_AUDIT_VERIFICATION_2026-11-11.md','AUDIT_FIX_CHANGE_REPORT_1.3.90.md')
  $rootFiles += @('RELEASE_1.3.90.md','RELEASE_1.3.91.md','RELEASE_1.3.93.md','PLAY_PROTECT_REVIEW_1.3.91.md','PLAY_PROTECT_APPEAL_DRAFT_1.3.91.md',"CHANGES_SINCE_1.3.91_TO_$taskVersion.md") | Where-Object { $_ -notin $rootFiles }
  foreach ($name in $rootFiles) {
    $path = Join-Path $taskRoot $name
    if (!(Test-Path -LiteralPath $path)) { continue }
    $entry = $archive.CreateEntry("Kauriram-v$taskVersion/$name", [IO.Compression.CompressionLevel]::Optimal)
    $entryStream = $entry.Open(); $inputStream = [IO.File]::OpenRead($path)
    try { $inputStream.CopyTo($entryStream) } finally { $inputStream.Dispose(); $entryStream.Dispose() }
    $count++
  }
  # Include the requested OCR env configuration, with server-admin credential excluded.
  $lines = Get-Content -LiteralPath (Join-Path $taskRoot '.env') | Where-Object { $_ -match '^(GEMINI_|OPENCODE_|OPENROUTER_|GROQ_|TOKENHARBOR_|COARENA_|EURON_|VITE_SUPABASE_)' -and $_ -notmatch 'SERVICE_ROLE' }
  $envText = ($lines -join "`n") + "`n"
  $entry = $archive.CreateEntry("Kauriram-v$taskVersion/.env", [IO.Compression.CompressionLevel]::Optimal)
  $writer = New-Object IO.StreamWriter($entry.Open(), [Text.UTF8Encoding]::new($false))
  try { $writer.Write($envText) } finally { $writer.Dispose() }
} finally { $archive.Dispose(); $archiveStream.Dispose() }
$size = (Get-Item -LiteralPath $taskZip).Length
if ($size -gt 20000000) { throw "Source ZIP exceeds requested 20 MB: $size bytes" }
$report = [ordered]@{ archive=$taskZip; bytes=$size; sizeMB=[Math]::Round($size/1000000,2); files=$count+1; androidIncluded=$true; nodeModulesIncluded=$false; serverCredentialIncluded=$false }
$receiptFolder = Join-Path $taskRoot "verification\mobile-keys-$taskVersion"
if (!(Test-Path -LiteralPath $receiptFolder)) { New-Item -ItemType Directory -Path $receiptFolder | Out-Null }
$report | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $receiptFolder "source-package$taskArchiveSuffix.json")
$report | ConvertTo-Json

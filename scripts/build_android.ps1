param([ValidateSet('Debug','Release')][string]$BuildType='Release')
$ErrorActionPreference='Stop'
$taskRoot=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
# AGP/Gradle 8.2.1 and Capacitor 6 use JDK 17. Honor an explicit compatible
# JAVA_HOME, then discover installed JDKs; never persist a machine-only path.
$taskCandidates=@($env:JAVA_HOME)
foreach($taskParent in @('C:\Program Files\Microsoft','C:\Program Files\Eclipse Adoptium')){
  if(Test-Path -LiteralPath $taskParent){$taskCandidates+=Get-ChildItem -LiteralPath $taskParent -Directory | Where-Object Name -Match 'jdk-?17' | Select-Object -ExpandProperty FullName}
}
$taskJdk=$null
foreach($taskCandidate in $taskCandidates){
  if(!$taskCandidate){continue}
  $taskJava=Join-Path $taskCandidate 'bin\java.exe'
  if(!(Test-Path -LiteralPath $taskJava)){continue}
  $taskInfo=New-Object System.Diagnostics.ProcessStartInfo
  $taskInfo.FileName=$taskJava; $taskInfo.Arguments='-version'
  $taskInfo.UseShellExecute=$false; $taskInfo.CreateNoWindow=$true
  $taskInfo.RedirectStandardError=$true; $taskInfo.RedirectStandardOutput=$true
  $taskProcess=[System.Diagnostics.Process]::Start($taskInfo)
  $taskVersion=$taskProcess.StandardError.ReadToEnd()+$taskProcess.StandardOutput.ReadToEnd()
  $taskProcess.WaitForExit(); $taskProcess.Dispose()
  if($taskVersion -match 'version "17\.'){ $taskJdk=$taskCandidate;break }
}
if(!$taskJdk){throw 'Install JDK 17 and set JAVA_HOME, then run this script again.'}
$env:JAVA_HOME=$taskJdk
Push-Location (Join-Path $taskRoot 'android')
try { & .\gradlew.bat "assemble$BuildType" --console=plain; if($LASTEXITCODE -ne 0){throw "Android build failed ($LASTEXITCODE)"} }
finally { Pop-Location }

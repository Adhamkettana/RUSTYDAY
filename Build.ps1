param([switch]$SkipWindows,[switch]$SkipAndroid)
$ErrorActionPreference='Stop'
function Invoke-RustydayBuildStep {
    param([string]$File,[string[]]$ArgumentList)
    & $File @ArgumentList
    if($LASTEXITCODE -ne 0){ throw "$File failed with exit code $LASTEXITCODE" }
}
Push-Location (Join-Path $PSScriptRoot 'desktop')
try {
    Invoke-RustydayBuildStep 'npm.cmd' @('ci','--no-audit','--no-fund')
    Invoke-RustydayBuildStep 'npm.cmd' @('test')
    Invoke-RustydayBuildStep 'npm.cmd' @('run','build')
    if(!$SkipWindows){
        Invoke-RustydayBuildStep 'npm.cmd' @('run','tauri','--','build','--bundles','nsis')
    }
} finally { Pop-Location }
if(!$SkipAndroid){
    Push-Location (Join-Path $PSScriptRoot 'android')
    try {
        Invoke-RustydayBuildStep '.\gradlew.bat' @('testDebugUnitTest','assembleDebug')
    } finally { Pop-Location }
}

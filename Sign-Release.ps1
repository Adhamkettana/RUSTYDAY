# Run in a clean source checkout after npm ci and npm run build.
# Does not install apps, change the debug key, create identities or publish anything.
[CmdletBinding(DefaultParameterSetName='Android')]
param(
 [Parameter(Mandatory,ParameterSetName='Android')][string]$Keystore,
 [Parameter(Mandatory,ParameterSetName='Android')][ValidatePattern('^[a-zA-Z0-9._-]+$')][string]$KeyAlias,
 [Parameter(ParameterSetName='Android')][string]$Sdk=$env:ANDROID_HOME,
 [Parameter(ParameterSetName='Android')][string]$BuildTools='36.0.0',
 [Parameter(ParameterSetName='Android')][switch]$UseExistingUnsignedApk,
 [Parameter(Mandatory,ParameterSetName='Windows')][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$Thumbprint,
 [Parameter(Mandatory,ParameterSetName='Windows')][uri]$TimestampUrl,
 [Parameter(Mandatory)][string]$OutDir
)
$ErrorActionPreference='Stop'
function Invoke-RustydayReleaseTool([string]$Tool,[string[]]$Arguments) {
    & $Tool @Arguments
    if($LASTEXITCODE -ne 0){throw "Release step failed for $Tool ($LASTEXITCODE)"}
}
$repo=$PSScriptRoot
if(!(Test-Path -LiteralPath "$repo\desktop\dist\index.html")){throw "Build the web app before signing."}
if(Test-Path -LiteralPath $OutDir){throw "Choose a new release directory."}
$destination=[IO.Directory]::CreateDirectory($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)).FullName
if($PSCmdlet.ParameterSetName -eq 'Android'){
    $store=(Resolve-Path -LiteralPath $Keystore).Path
    $signer=Join-Path $Sdk "build-tools\$BuildTools\apksigner.bat"
    $unsigned="$repo\android\app\build\outputs\apk\release\app-release-unsigned.apk"
    if(!$UseExistingUnsignedApk){
        # Build subprocesses should not inherit signing passwords.
        $storePassword=$env:RD_STORE_PASSWORD
        $keyPassword=$env:RD_KEY_PASSWORD
        $env:RD_STORE_PASSWORD=$null
        $env:RD_KEY_PASSWORD=$null
        Push-Location "$repo\android"
        try{Invoke-RustydayReleaseTool '.\gradlew.bat' @('testDebugUnitTest','assembleRelease')}
        finally{Pop-Location;$env:RD_STORE_PASSWORD=$storePassword;$env:RD_KEY_PASSWORD=$keyPassword}
    }
    $apks="$destination\verified.apk"
    $options=@('sign','--ks',$store,'--ks-key-alias',$KeyAlias,'--out',$apks)
    if($env:RD_STORE_PASSWORD){$options+=@('--ks-pass','env:RD_STORE_PASSWORD')}
    if($env:RD_KEY_PASSWORD){$options+=@('--key-pass','env:RD_KEY_PASSWORD')}
    Invoke-RustydayReleaseTool $signer ($options+@($unsigned))
    Invoke-RustydayReleaseTool $signer @('verify','--verbose','--print-certs',$apks)
    $artifact="$destination\RUSTYDAY-Android-release.apk"
    Move-Item -LiteralPath $apks -Destination $artifact
    if(Test-Path -LiteralPath "$apks.idsig"){Move-Item -LiteralPath "$apks.idsig" -Destination "$artifact.idsig"}
}else{
    if(!$TimestampUrl.IsAbsoluteUri -or $TimestampUrl.Scheme -ne 'https'){throw 'Use a trusted HTTPS timestamp service.'}
    $cert=Get-Item -LiteralPath "Cert:\CurrentUser\My\$Thumbprint"
    if(!$cert.HasPrivateKey -or $cert.NotAfter -lt (Get-Date)){throw 'A valid signing certificate is required.'}
    $tool=(Get-Command signtool.exe -CommandType Application).Source
    $voice="$destination\rdvoice.exe"
    Copy-Item -LiteralPath "$repo\desktop\src-tauri\rdvoice.exe" -Destination $voice
    Invoke-RustydayReleaseTool $tool @('sign','/sha1',$Thumbprint,'/fd','SHA256','/tr',$TimestampUrl.AbsoluteUri,'/td','SHA256',$voice)
    $resources=@{}
    $resources[$voice]='rdvoice.exe'
    $config=@{bundle=@{resources=$resources;windows=@{certificateThumbprint=$Thumbprint;timestampUrl=$TimestampUrl.AbsoluteUri;tsp=$true;digestAlgorithm='sha256'}}}
    $cfg="$destination\sign.json"
    [IO.File]::WriteAllText($cfg,($config | ConvertTo-Json -Depth 8))
    $previous=$env:CARGO_TARGET_DIR
    $env:CARGO_TARGET_DIR="$destination\target"
    Push-Location "$repo\desktop"
    try{
        Invoke-RustydayReleaseTool '.\node_modules\.bin\tauri.cmd' @('build','--bundles','nsis','--config',$cfg)
        $release="$destination\target\release"
        $bundle=@(Get-ChildItem -LiteralPath "$release\bundle\nsis" -File -Filter '*.exe')
        if($bundle.Count -ne 1){throw 'Expected one NSIS installer.'}
        foreach($file in @($voice,"$release\rustyday.exe",$bundle[0].FullName)){
            $signature=Get-AuthenticodeSignature -LiteralPath $file
            if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $Thumbprint -or !$signature.TimeStamperCertificate){throw "Check signing and timestamping of $file"}
        }
        $artifact="$destination\RUSTYDAY-Windows-x64-Setup.exe"
        Copy-Item -LiteralPath $bundle[0].FullName -Destination $artifact
    }finally{Pop-Location;$env:CARGO_TARGET_DIR=$previous}
}
Get-FileHash -LiteralPath $artifact -Algorithm SHA256

param([string]$Executable,[int]$Runs=3)
$ErrorActionPreference="Stop"
if(!$Executable){
    $target=if($env:CARGO_TARGET_DIR){$env:CARGO_TARGET_DIR}else{Join-Path $PSScriptRoot "..\src-tauri\target"}
    $Executable=Join-Path $target "release\rustyday.exe"
}
$exe=(Resolve-Path -LiteralPath $Executable).Path
$profileRoot=Join-Path ([IO.Path]::GetTempPath()) ("RustydayBench-"+[guid]::NewGuid())
$previous=$env:WEBVIEW2_USER_DATA_FOLDER
function Measure-RustydayMode([string]$Mode,[string[]]$Labels){
    $proc=Start-Process -FilePath $exe -ArgumentList $Mode -WindowStyle Hidden -PassThru
    foreach($label in $Labels){
        if($proc.WaitForExit(4000)){throw "Unexpected early exit $($proc.ExitCode)"}
        $deadline=[DateTime]::UtcNow.AddSeconds(12)
        do{
        $processes=Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'"
        $ids=@($proc.Id)
        for($j=0;$j -lt 5;$j++){
            $ids+=@($processes|Where-Object {($_.ParentProcessId -in $ids) -and ($_.ProcessId -notin $ids)}|ForEach-Object ProcessId)
        }
        $ready= switch ($label){
            "Window loaded" { $ids.Count -ge 6 }
            "Timer after close" { $ids.Count -eq 1 }
            default { $true }
        }
        if(!$ready){
            if([DateTime]::UtcNow -ge $deadline -or $proc.WaitForExit(250)){throw "Could not verify $label state"}
        }
        }while(!$ready)
        $tree=Get-Process -Id $ids -ErrorAction SilentlyContinue
        $resident=($tree|Measure-Object WorkingSet64 -Sum).Sum
        $committed=($tree|Measure-Object PrivateMemorySize64 -Sum).Sum
        [pscustomobject]@{Mode=$Mode;State=$label;Processes=$tree.Count;ResidentMiB=[math]::Round($resident/1MB,1);PrivateMiB=[math]::Round($committed/1MB,1)}
    }
    if(!$proc.WaitForExit(50000) -or $proc.ExitCode -ne 0){throw "Smoke test failed for $Mode"}
}
try{
    $env:WEBVIEW2_USER_DATA_FOLDER=$profileRoot
    for($i=0;$i -lt $Runs;$i++){
        Measure-RustydayMode "--dashboard-test" @("Local dashboard")
    }
    Measure-RustydayMode "--busy-dashboard-test" @("Local, 1,500 tasks")
    Measure-RustydayMode "--resource-test" @("Core with tray","Timer","Widget (hidden)")
    Measure-RustydayMode "--compact-test" @("Today mini (hidden)")
    Measure-RustydayMode "--workload-test" @("Window loaded","Timer after close")
    for($i=0;$i -lt $Runs;$i++){
        Measure-RustydayMode "--self-test" @("Window loaded","Timer after close")
    }
}finally{
    $env:WEBVIEW2_USER_DATA_FOLDER=$previous
}

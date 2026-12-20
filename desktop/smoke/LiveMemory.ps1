# Read-only samples for a running installation. No window titles, paths or arguments are recorded.
[CmdletBinding(DefaultParameterSetName='Windows')]
param(
    [Parameter(Mandatory,ParameterSetName='Android')][string]$AndroidSerial,
    [Parameter(ParameterSetName='Android')][string]$Adb='adb',
    [Parameter(ParameterSetName='Windows')][int]$DesktopProcessId,
    [ValidateRange(1,3600)][int]$Samples=12,
    [ValidateRange(1,3600)][int]$IntervalSeconds=5
)
$ErrorActionPreference='Stop'

function Get-RustydayDesktopMemory {
    $snapshot=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,WorkingSetSize,PrivatePageCount,CreationDate
    $roots=@($snapshot | Where-Object {$_.Name -eq 'rustyday.exe' -and (!$DesktopProcessId -or $_.ProcessId -eq $DesktopProcessId)})
    if($roots.Count -ne 1){throw 'Use one running RUSTYDAY instance or supply its DesktopProcessId.'}
    $seen=@{}
    $queue=[Collections.Queue]::new()
    $queue.Enqueue($roots[0])
    [long]$app=0
    [long]$browser=0
    [long]$other=0
    [long]$committed=0
    while($queue.Count){
        $node=$queue.Dequeue()
        if($seen.ContainsKey($node.ProcessId)){continue}
        $seen[$node.ProcessId]=$true
        if($node.ProcessId -eq $roots[0].ProcessId){$app+=$node.WorkingSetSize}
        elseif($node.Name -eq 'msedgewebview2.exe'){$browser+=$node.WorkingSetSize}
        else{$other+=$node.WorkingSetSize}
        $committed+=$node.PrivatePageCount
        foreach($child in $snapshot){
            if($child.ParentProcessId -eq $node.ProcessId -and $child.CreationDate -ge $node.CreationDate){$queue.Enqueue($child)}
        }
    }
    [pscustomobject]@{
        TimeUtc=[DateTime]::UtcNow.ToString('o')
        Processes=$seen.Count
        HostMiB=[math]::Round($app/1MB,1)
        WebViewMiB=[math]::Round($browser/1MB,1)
        OtherDescendantsMiB=[math]::Round($other/1MB,1)
        TotalWorkingSetMiB=[math]::Round(($app+$browser+$other)/1MB,1)
        PrivateMiB=[math]::Round($committed/1MB,1)
    }
}
function Get-RustydayAndroidMemory {
    $result=& $Adb -s $AndroidSerial shell dumpsys meminfo app.rustyday.planner
    $matched=[regex]::Match(($result -join " "),'TOTAL PSS:\s+(\d+)')
    if($LASTEXITCODE -ne 0 -or !$matched.Success){throw 'No Android app PSS reading. Check the selected device and open RUSTYDAY.'}
    [pscustomobject]@{
        TimeUtc=[DateTime]::UtcNow.ToString('o')
        AppProcessPssMiB=[math]::Round([double]$matched.Groups[1].Value/1024,1)
    }
}
for($n=0;$n -lt $Samples;$n++){
    if($n){Start-Sleep -Seconds $IntervalSeconds}
    if($AndroidSerial){Get-RustydayAndroidMemory}else{Get-RustydayDesktopMemory}
}

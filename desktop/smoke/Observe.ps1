param(
  [ValidateRange(1,86400)][int]$DurationSeconds=900,
  [ValidateRange(1,300)][int]$IntervalSeconds=10,
  [string]$AndroidSerial="",
  [string]$Report="rustyday-samples.csv",
  [ValidateSet('idle','focus','overnight','provider','editor')][string]$Scenario='idle'
)
# Measure only RUSTYDAY and descendants. Do not read window titles, tasks or command lines.
$ErrorActionPreference='Stop'
if(Test-Path -LiteralPath $Report){throw 'Choose a new report file'}
$adb=Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
$timer=[Diagnostics.Stopwatch]::StartNew()
$last=@{}
$prev=0
do {
    $now=$timer.Elapsed.TotalSeconds
    $procs=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CreationDate
    $roots=@($procs|Where-Object Name -eq 'rustyday.exe')
    $ids=@($roots.ProcessId)
    do {
        $more=@($procs|Where-Object {$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids}|ForEach-Object {$_.ProcessId})
        $ids+=$more
    }while($more.Count)
    $tree=@(if($ids.Count){Get-Process -Id $ids -ErrorAction SilentlyContinue})
    $total=0L;$commit=0L;$cpu=0.0;$worker=0L;$cli=0L
    foreach($p in $tree){
        $total+=$p.WorkingSet64;$commit+=$p.PrivateMemorySize64
        if($p.ProcessName -eq 'rdvoice'){$worker+=$p.WorkingSet64}
        if($p.ProcessName -in @('opencode','codex','agy','node')){$cli+=$p.WorkingSet64}
        $key="$($p.Id)/$($p.StartTime.Ticks)"
        if($last.ContainsKey($key)){$cpu+=[Math]::Max(0,$p.CPU-$last[$key])}
        $last[$key]=$p.CPU
    }
    $battery=$null;$pss=$null;$voice=$null;$views=$null
    if($AndroidSerial){
        $info=(& $adb -s $AndroidSerial shell dumpsys meminfo app.rustyday.planner 2>$null |Out-String)
        if($info -match 'TOTAL PSS:\s+(\d+)'){$pss=[Math]::Round([int]$Matches[1]/1024,2)}
        if($info -match 'WebViews:\s+(\d+)'){$views=[int]$Matches[1]}
        $extra=(& $adb -s $AndroidSerial shell dumpsys meminfo app.rustyday.planner:dictate 2>$null|Out-String)
        if($extra -match 'TOTAL PSS:\s+(\d+)'){$voice=[Math]::Round([int]$Matches[1]/1024,2)}
        $level=(& $adb -s $AndroidSerial shell dumpsys battery |Select-String '^\s+level:'|Out-String)
        if($level -match 'level:\s+(\d+)'){$battery=[int]$Matches[1]}
    }
    [pscustomobject]@{Seconds=[Math]::Round($now,1);Scenario=$Scenario;Roots=$roots.Count;Processes=$tree.Count
        WorkingMiB=[Math]::Round($total/1MB,2);PrivateMiB=[Math]::Round($commit/1MB,2)
        CpuPercent=if($prev){[Math]::Round(100*$cpu/($now-$prev)/[Environment]::ProcessorCount,3)}
        DecoderMiB=[Math]::Round($worker/1MB,2);CliMiB=[Math]::Round($cli/1MB,2)
        AndroidAppPssMiB=$pss;AndroidDecoderPssMiB=$voice;WebViews=$views;BatteryPercent=$battery
    }|Export-Csv -NoTypeInformation -Append -LiteralPath $Report
    $prev=$now
    if ($now -ge $DurationSeconds){break}
    $sleep=[Math]::Min($IntervalSeconds,$DurationSeconds-$timer.Elapsed.TotalSeconds)
    if($sleep -gt 0){Start-Sleep -Milliseconds ([int]($sleep*1000))}
}while($true)

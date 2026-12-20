# Exercise the hidden 1,500-task fixture only. No interaction with an installed instance.
param([string]$Executable)
$ErrorActionPreference="Stop"
if(!$Executable){
    $target=if($env:CARGO_TARGET_DIR){$env:CARGO_TARGET_DIR}else{Join-Path $PSScriptRoot "..\src-tauri\target"}
    $Executable=Join-Path $target "release\rustyday.exe"
}
if(-not ("RustydayDashboardFixture" -as [type])){
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RustydayDashboardFixture {
    [DllImport("user32.dll",CharSet=CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent,IntPtr after,string name,string title);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w,out uint pid);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr w,out Bounds bounds);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr w,uint m,IntPtr k,IntPtr v,uint flags,uint ms,out IntPtr result);
    [StructLayout(LayoutKind.Sequential)] struct Bounds{public int x,y,w,h;}
    public static bool Toggle(uint probe){
        IntPtr win=IntPtr.Zero;
        while((win=FindWindowEx(IntPtr.Zero,win,"RustydayLocalPlanner",null))!=IntPtr.Zero){
            uint pid;
            GetWindowThreadProcessId(win,out pid);
            if(pid!=probe || IsWindowVisible(win))continue;
            Bounds r;
            if(!GetClientRect(win,out r) || r.w<=0 || r.h<=0)return false;
            long pos=(870*r.w/1040) | ((140*r.h/688)<<16);
            IntPtr result;
            return SendMessageTimeout(win,0x202,IntPtr.Zero,new IntPtr(pos),2,1500,out result)!=IntPtr.Zero;
        }
        return false;
    }
}
"@
}
$process=Start-Process -FilePath (Resolve-Path -LiteralPath $Executable).Path -ArgumentList "--busy-dashboard-test" -WindowStyle Hidden -PassThru
$fixture=Join-Path ([IO.Path]::GetTempPath()) "rd-smoke-$($process.Id)\planner.bin"
Start-Sleep -Milliseconds 1600
$times=@()
for($i=0;$i -lt 10;$i++){
    if($process.HasExited){throw "Dashboard exited before action $i"}
    $before=(Get-Item -LiteralPath $fixture).LastWriteTimeUtc
    Start-Sleep -Milliseconds 20
    $watch=[Diagnostics.Stopwatch]::StartNew()
    if(![RustydayDashboardFixture]::Toggle($process.Id)){throw "Hidden fixture unavailable"}
    $watch.Stop()
    if((Get-Item -LiteralPath $fixture).LastWriteTimeUtc -le $before){throw "Action $i did not update the test vault"}
    $process.Refresh()
    $times+=[pscustomobject]@{Action=$i+1;ElapsedMs=$watch.ElapsedMilliseconds;ResidentMiB=[math]::Round($process.WorkingSet64/1MB,1);PrivateMiB=[math]::Round($process.PrivateMemorySize64/1MB,1)}
}
if(!$process.WaitForExit(12000) -or $process.ExitCode){throw "Dashboard did not exit normally"}
$times

# Check only local help text. Never sends a prompt or asks for account details.
$ErrorActionPreference="Stop"
function Test-RustydayCli {
    param([string]$Name,[string]$File,[string[]]$HelpArgs,[string[]]$RequiredOptions)
    $command=Get-Command $File -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if(!$command){
        return [pscustomobject]@{Provider=$Name;Status="Not installed or not on PATH";MissingOptions=""}
    }
    try{
        $help=(& $command.Source @HelpArgs 2>&1 | Out-String)
        if($LASTEXITCODE -ne 0){throw "$Name help failed"}
        $missing=@($RequiredOptions | Where-Object {$help -notmatch ('(?<![\w-])'+[regex]::Escape($_)+'(?![\w-])')})
        $status=if($missing.Count){"Review CLI options"}else{"Options listed"}
        [pscustomobject]@{Provider=$Name;Status=$status;MissingOptions=($missing -join ", ")}
    }catch{
        [pscustomobject]@{Provider=$Name;Status="Help unavailable";MissingOptions=""}
    }
}
$codex=if(Get-Command codex.cmd -CommandType Application -ErrorAction SilentlyContinue){"codex.cmd"}else{"codex.exe"}
Test-RustydayCli "Codex" $codex @("exec","--help") @("--skip-git-repo-check","--ephemeral","--ignore-user-config","--sandbox")
Test-RustydayCli "OpenCode" "opencode.exe" @("run","--help") @("--standalone","--agent")
Test-RustydayCli "Antigravity" "agy.exe" @("--help") @("--mode","--sandbox","--disable-slash-commands","--print-timeout","--print")

# Runs the real scripts as processes, against a temporary user profile and a local HTTP stub.
# Keep this file ASCII: Windows PowerShell 5.1 reads a script without a BOM in the system code page.

$ToolFolder = Split-Path $PSScriptRoot
$PowerShellExe = Join-Path $PSHOME 'powershell.exe'
$TestKey = 'cmsrk_test-key-0123456789abcdef'
$Utf8 = New-Object Text.UTF8Encoding $false

# A profile with a space and Chinese characters in its path, as a Windows user name can have.
function New-TestProfile {
    $name = 'cms token {0}{1} {2}' -f [char]0x6E2C, [char]0x8A66, [guid]::NewGuid().ToString('N').Substring(0, 8)
    $path = Join-Path ([IO.Path]::GetTempPath()) $name
    New-Item -ItemType Directory -Force (Join-Path $path '.claude\projects') | Out-Null
    $path
}

function Remove-TestProfile([string]$UserProfile) {
    foreach ($process in Get-HookProcess $UserProfile) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($UserProfile -like '*cms token *') { Remove-Item -LiteralPath $UserProfile -Recurse -Force }
}

# The state the installer leaves: the script and its settings in the profile.
function Install-TestHook([string]$UserProfile, [string]$ApiUrl) {
    $folder = Join-Path $UserProfile '.cms-token-report'
    New-Item -ItemType Directory -Force $folder | Out-Null
    Copy-Item (Join-Path $ToolFolder 'report.ps1') $folder
    $config = @{ apiUrl = $ApiUrl; reportKey = $TestKey } | ConvertTo-Json
    [IO.File]::WriteAllText((Join-Path $folder 'config.json'), $config, $Utf8)
}

# Only processes that run the hook of this temporary profile.
function Get-HookProcess([string]$UserProfile) {
    $script = Join-Path $UserProfile '.cms-token-report\report.ps1'
    @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($script) })
}

function Wait-HookProcess([string]$UserProfile, [int]$Seconds = 60) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    while (@(Get-HookProcess $UserProfile).Count) {
        if ([DateTime]::UtcNow -gt $deadline) { throw 'The reporting process did not end.' }
        Start-Sleep -Milliseconds 100
    }
}

function Start-Script([string]$UserProfile, [string]$Arguments, [string]$InputText, [switch]$KeepInputOpen) {
    Start-Program $UserProfile $PowerShellExe "-NoProfile -ExecutionPolicy Bypass $Arguments" $InputText -KeepInputOpen:$KeepInputOpen
}

# With -KeepInputOpen the caller can write more input, and must close it.
function Start-Program([string]$UserProfile, [string]$Path, [string]$Arguments, [string]$InputText, [switch]$KeepInputOpen) {
    $start = New-Object Diagnostics.ProcessStartInfo $Path, $Arguments
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.WorkingDirectory = $UserProfile
    $start.EnvironmentVariables['USERPROFILE'] = $UserProfile
    $process = [Diagnostics.Process]::Start($start)
    $bytes = $Utf8.GetBytes($InputText)
    $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
    if ($KeepInputOpen) { $process.StandardInput.BaseStream.Flush() } else { $process.StandardInput.Close() }
    $process
}

function Complete-Script($Process, [int]$Seconds = 60) {
    $errorText = $Process.StandardError.ReadToEndAsync()
    $output = $Process.StandardOutput.ReadToEnd()
    if (-not $Process.WaitForExit($Seconds * 1000)) { $Process.Kill(); throw 'The script did not end.' }
    [pscustomobject]@{ ExitCode = $Process.ExitCode; Output = $output; Error = $errorText.Result }
}

function Get-SessionEndJson([string]$SessionId, [string]$TranscriptPath, [string]$Cwd) {
    ConvertTo-Json -Compress -InputObject ([ordered]@{
        session_id = $SessionId; transcript_path = $TranscriptPath; cwd = $Cwd
        hook_event_name = 'SessionEnd'; reason = 'prompt_input_exit' })
}

# Ends a session: runs the hook as Claude Code does, then waits for the process it left behind.
function Invoke-Hook([string]$UserProfile, [string]$InputText) {
    $script = Join-Path $UserProfile '.cms-token-report\report.ps1'
    $watch = [Diagnostics.Stopwatch]::StartNew()
    $result = Complete-Script (Start-Script $UserProfile "-NonInteractive -File `"$script`"" $InputText)
    $result | Add-Member Seconds $watch.Elapsed.TotalSeconds
    Wait-HookProcess $UserProfile
    $result
}

function New-UsageLine {
    param(
        [string]$SessionId, [string]$MessageId, $Time = [DateTime]::UtcNow.AddHours(-1), [string]$Cwd = 'C:\no-such-folder\shop',
        [string]$Model = 'claude-sonnet-5-5', [long]$In = 10, [long]$Write = 20, [long]$Read = 30, [long]$Out = 40, $Content = 'made up',
        # The part of -Write that is kept for 1 hour.
        [long]$Write1h = 0)
    if ($Time -is [DateTime]) { $Time = $Time.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", [Globalization.CultureInfo]::InvariantCulture) }
    ConvertTo-Json -Compress -Depth 10 -InputObject ([ordered]@{
        type = 'assistant'; timestamp = $Time; cwd = $Cwd; sessionId = $SessionId
        message = [ordered]@{
            id = $MessageId; type = 'message'; role = 'assistant'; model = $Model; content = @(@{ type = 'text'; text = $Content })
            usage = [ordered]@{
                input_tokens = $In; cache_creation_input_tokens = $Write; cache_read_input_tokens = $Read; output_tokens = $Out
                cache_creation = [ordered]@{ ephemeral_5m_input_tokens = $Write - $Write1h; ephemeral_1h_input_tokens = $Write1h }
            }
        }
    })
}

# Writes a transcript, or with -Subagent one of the session's subagent transcripts, and returns its path.
function Add-Transcript([string]$UserProfile, [string]$SessionId, [string[]]$Lines, [string]$Subagent, [double]$MinutesAgo = 60) {
    $path = Join-Path $UserProfile '.claude\projects\C--work-shop'
    $path = if ($Subagent) { Join-Path $path "$SessionId\subagents\$Subagent.jsonl" } else { Join-Path $path "$SessionId.jsonl" }
    New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
    [IO.File]::WriteAllText($path, (($Lines -join "`n") + "`n"), $Utf8)
    [IO.File]::SetLastWriteTimeUtc($path, [DateTime]::UtcNow.AddMinutes(-$MinutesAgo))
    $path
}

function Get-ReportFile([string]$UserProfile, [string]$Folder = 'outbox') {
    $path = Join-Path $UserProfile ".cms-token-report\$Folder"
    if (Test-Path -LiteralPath $path) { @(Get-ChildItem -LiteralPath $path -File | Sort-Object Name | ForEach-Object Name) }
}

# Stands in for POST /api/token-usages. Status and DelayMs are set per session id; the statuses and bodies are those of
# TokenUsageReportsController and ReportKeyAuthenticationHandler.
function Start-Stub {
    $probe = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback), 0
    $probe.Start(); $port = $probe.LocalEndpoint.Port; $probe.Stop()
    $listener = New-Object Net.HttpListener
    $listener.Prefixes.Add("http://localhost:$port/")
    $listener.Start()
    $state = [hashtable]::Synchronized(@{
        Requests = [Collections.ArrayList]::Synchronized((New-Object Collections.ArrayList)); Status = @{}; DelayMs = @{} })
    $runner = [powershell]::Create()
    $null = $runner.AddScript({
        param($listener, $state)
        while ($listener.IsListening) {
            try { $context = $listener.GetContext() } catch { break }
            try {
                $buffer = New-Object IO.MemoryStream
                $context.Request.InputStream.CopyTo($buffer)
                $text = (New-Object Text.UTF8Encoding $false, $true).GetString($buffer.ToArray())
                $body = $text | ConvertFrom-Json
                $null = $state.Requests.Add([pscustomobject]@{
                    Method = $context.Request.HttpMethod; Path = $context.Request.Url.AbsolutePath
                    Authorization = $context.Request.Headers['Authorization']; ContentType = $context.Request.ContentType
                    Text = $text; Body = $body })
                $id = [string]$body.sessionId
                if ($state.DelayMs[$id]) { Start-Sleep -Milliseconds $state.DelayMs[$id] }
                $status = if ($state.Status[$id]) { $state.Status[$id] } else { 200 }
                $answer = if ($status -eq 200) { '{"added":1,"skipped":0}' } else { '{"status":' + $status + ',"detail":"stub refusal ' + $context.Request.Headers['Authorization'] + '"}' }
                $context.Response.StatusCode = $status
                $bytes = [Text.Encoding]::UTF8.GetBytes($answer)
                $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
            } catch { } finally { try { $context.Response.Close() } catch { } }
        }
    }).AddArgument($listener).AddArgument($state)
    $null = $runner.BeginInvoke()
    [pscustomobject]@{ Url = "http://localhost:$port"; State = $state; Requests = $state.Requests; Listener = $listener; Runner = $runner }
}

function Stop-Stub($Stub) {
    $Stub.Listener.Close()
    $Stub.Runner.Dispose()
}

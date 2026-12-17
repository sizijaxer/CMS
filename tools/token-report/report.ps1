#Requires -Version 5.1
#Requires -PSEdition Desktop
# Claude Code SessionEnd hook: reports the session's token usage to the CMS API (docs/feature-notes.md).
# Claude Code waits for the hook, so the hook only starts a hidden process that does the work, and returns.
# Keep this file ASCII: Windows PowerShell 5.1 reads a script without a BOM in the system code page.
param(
    # Prints the reports instead of sending them, one JSON body per line. Writes nothing and needs no config.json.
    [switch]$DryRun,
    # With -DryRun: report only this transcript, not the sessions a sweep would find.
    [string]$TranscriptPath,
    # With -DryRun: the time to take as now, such as 2026-12-16T12:00:00Z.
    [string]$AsOf,
    # Set by the hook for its own background process, with the SessionEnd input as UTF-8 in base64, and when that came.
    [switch]$Worker,
    [string]$SessionEnd,
    [string]$EndedAt
)

$ErrorActionPreference = 'Stop'
$Invariant = [Globalization.CultureInfo]::InvariantCulture
$Utf8 = New-Object Text.UTF8Encoding $false
$HomeFolder = Join-Path $env:USERPROFILE '.cms-token-report'
$Outbox = Join-Path $HomeFolder 'outbox'
$Failed = Join-Path $HomeFolder 'failed'
$LogFile = Join-Path $HomeFolder 'last-run.log'
$Key = ''
$MaxMessages = 5000

Add-Type -AssemblyName System.Web.Extensions
$Json = New-Object Web.Script.Serialization.JavaScriptSerializer
$Json.MaxJsonLength = [int]::MaxValue
$Json.RecursionLimit = 1000

function Set-Clock([DateTimeOffset]$Time) {
    $script:Now = $Time
    # The API takes messages from 90 days ago on, as a date in Taipei. The ten minutes are for reports sent past midnight.
    $script:Earliest = New-Object DateTimeOffset $Time.AddMinutes(10).ToOffset('08:00:00').Date.AddDays(-90), '08:00:00'
}

function Start-Worker {
    $reader = New-Object IO.StreamReader ([Console]::OpenStandardInput()), $Utf8
    $text = [Convert]::ToBase64String($Utf8.GetBytes($reader.ReadToEnd()))
    $argument = if ($text) { "-SessionEnd $text" }
    # When Claude Code started this process: nothing the session holds is later, unless it is resumed.
    $ended = [Diagnostics.Process]::GetCurrentProcess().StartTime.ToUniversalTime().ToString('o', $Invariant)
    # Start-Process goes through the shell, so the process inherits no handle that Claude Code could wait on.
    # It works in its own folder, or it would lock the session's folder.
    Start-Process (Join-Path $PSHOME 'powershell.exe') -WindowStyle Hidden -WorkingDirectory $PSScriptRoot -ArgumentList (
        "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Worker -EndedAt $ended $argument")
}

function Test-Text($Value, [int]$MaxLength) {
    $Value -is [string] -and $Value.Trim() -and $Value.Length -le $MaxLength
}

# The message in a transcript entry, or nothing if it is not a real model call or the API would refuse it: the API
# refuses a whole report over one message (TokenUsageReportRules).
function Get-Message($Entry) {
    $message = $Entry['message']
    if ($message -isnot [Collections.IDictionary] -or $message['usage'] -isnot [Collections.IDictionary]) { return }
    if (-not (Test-Text $message['id'] 100) -or -not (Test-Text $message['model'] 100) -or $message['model'] -eq '<synthetic>') { return }

    $usage = $message['usage']
    # Throws if one is not a number.
    $counts = [long[]]($usage['input_tokens'], $usage['cache_creation_input_tokens'], $usage['cache_read_input_tokens'], $usage['output_tokens'])
    if (($counts -lt 0) -or ($counts -gt 1000000000) -or -not ($counts -gt 0)) { return }

    # How many of the cache writes are kept for 1 hour. 0, the cheaper price, if the entry does not say, or says what cannot
    # be: the message's other counts are still good.
    $write1h = 0
    $detail = $usage['cache_creation']
    if ($detail -is [Collections.IDictionary]) {
        $value = $detail['ephemeral_1h_input_tokens']
        if (($value -is [int] -or $value -is [long]) -and $value -ge 0 -and $value -le $counts[1]) { $write1h = $value }
    }

    $time = [DateTimeOffset]::MinValue
    if (-not [DateTimeOffset]::TryParse([string]$Entry['timestamp'], $Invariant, 'AssumeUniversal', [ref]$time)) { return }
    if ($time -lt $Earliest -or $time -gt $Now) { return }

    [ordered]@{
        messageId = $message['id']; model = $message['model']
        usageTime = $time.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", $Invariant)
        inputTokens = $counts[0]; cacheCreationTokens = $counts[1]; cacheCreation1hTokens = $write1h
        cacheReadTokens = $counts[2]; outputTokens = $counts[3]
    }
}

# What a session's transcripts hold:
# - its messages, one per id: the one with the most output, because a message is written several times while it streams.
#   Ids that differ only in case are one message here, as they are to the API;
# - the folder it worked in last, from its own transcript if that names one.
function Read-Session([string[]]$Paths) {
    $messages = [ordered]@{}
    $cwd = ''
    foreach ($path in $Paths) {
        $fileCwd = ''
        # Not ReadLines: it keeps Claude Code from writing to the file, and fails while Claude Code has it open to write.
        $stream = New-Object IO.FileStream $path, 'Open', 'Read', 'ReadWrite, Delete'
        $reader = New-Object IO.StreamReader $stream, $Utf8
        try {
            while ($null -ne ($line = $reader.ReadLine())) {
                # Parsing is slow, so only lines that can hold a message's usage are parsed.
                if (-not $line.Contains('"usage"') -or -not $line.Contains('"assistant"')) { continue }
                # JavaScriptSerializer, because ConvertFrom-Json fails on names that are empty or differ only in case.
                try { $entry = $Json.DeserializeObject($line) } catch { continue }
                if ($entry -isnot [Collections.IDictionary] -or $entry['type'] -ne 'assistant') { continue }
                if ($entry['cwd']) { $fileCwd = [string]$entry['cwd'] }
                try { $message = Get-Message $entry } catch { continue }
                if (-not $message) { continue }
                $known = $messages[$message.messageId]
                if (-not $known -or $message.outputTokens -gt $known.outputTokens) { $messages[$message.messageId] = $message }
            }
        } finally { $reader.Dispose() }
        if (-not $cwd) { $cwd = $fileCwd }
    }
    @{ Messages = @($messages.Values); Cwd = $cwd }
}

# owner/repo of the origin remote, else the folder's name.
function Get-Project([string]$Cwd) {
    $folder = $Cwd
    # The folder may be gone, such as a deleted worktree: the repository is then around the nearest one that is left.
    while ($folder -and -not [IO.Directory]::Exists($folder)) { $folder = [IO.Path]::GetDirectoryName($folder) }
    $remote = ''
    if ($folder) {
        $ErrorActionPreference = 'Continue'
        try { $remote = [string](& git -C $folder remote get-url origin 2>$null) } catch { }
    }
    # https://host/owner/repo.git, ssh://git@host:22/owner/repo.git or git@host:owner/repo.git; not a path such as C:\repo.
    if ($remote -match '^(?:https?|ssh|git)://[^/]+/(?<path>.+)$' -or $remote -match '^[^/\\:]{2,}:(?!//)(?<path>.+)$') {
        $parts = @($Matches['path'].Trim('/') -replace '\.git$' -split '/' | Where-Object { $_ })
        $project = ($parts | Select-Object -Last 2) -join '/'
        $project = $project.ToLowerInvariant()
    } else {
        $project = [IO.Path]::GetFileName($Cwd.TrimEnd('\', '/'))
        if (-not $project) { $project = $Cwd }
    }
    if ($project.Length -gt 200) { $project = $project.Substring(0, 200) }
    if ($project) { $project } else { 'unknown' }
}

# Every session under ~/.claude/projects: its id, and where its transcript is or would be. The same session can be in
# several project folders.
function Get-Sessions {
    $sessions = @{}
    $projects = Join-Path $env:USERPROFILE '.claude\projects'
    if ([IO.Directory]::Exists($projects)) {
        foreach ($project in [IO.Directory]::GetDirectories($projects)) {
            # A session has a transcript, a folder with its subagents, or both.
            foreach ($path in [IO.Directory]::GetFileSystemEntries($project)) {
                $id = [IO.Path]::GetFileName($path) -replace '\.jsonl$'
                if (-not (Test-SessionId $id)) { continue }
                $transcript = Join-Path $project "$id.jsonl"
                if (-not $sessions[$id]) { $sessions[$id] = @($transcript) }
                elseif ($sessions[$id] -notcontains $transcript) { $sessions[$id] += $transcript }
            }
        }
    }
    $sessions
}

# Also keeps anything else out of the outbox's file names.
function Test-SessionId($Value) {
    $id = [guid]::Empty
    $Value -is [string] -and [guid]::TryParseExact($Value, 'D', [ref]$id)
}

# The session's own transcripts and those of its subagents.
function Get-SessionFiles([string[]]$Transcripts) {
    foreach ($transcript in $Transcripts) {
        if ([IO.File]::Exists($transcript)) { $transcript }
    }
    foreach ($transcript in $Transcripts) {
        $subagents = Join-Path ($transcript -replace '\.jsonl$') 'subagents'
        if ([IO.Directory]::Exists($subagents)) {
            [IO.Directory]::GetFiles($subagents, '*.jsonl', 'AllDirectories') | Where-Object { $_.EndsWith('.jsonl') }
        }
    }
}

# Whether the sweep reports the session: changed in the last 7 days, but not in the last 10 minutes. A session that is
# still running may hold half a message, and the API never replaces what it has stored.
function Test-Due([string]$SessionId, [string[]]$Files) {
    if (-not $Files) { return $false }
    $changed = ($Files | ForEach-Object { [IO.File]::GetLastWriteTimeUtc($_) } | Measure-Object -Maximum).Maximum
    if ($changed -lt $Now.UtcDateTime.AddDays(-7) -or $changed -gt $Now.UtcDateTime.AddMinutes(-10)) { return $false }
    # What the API refused is not sent again unless the session went on.
    foreach ($refused in Get-ReportFiles $Failed $SessionId) {
        if ([IO.File]::GetLastWriteTimeUtc($refused) -ge $changed) { return $false }
    }
    $true
}

# The session's reports as JSON bodies, none if it has no usage.
function Get-Reports([string]$SessionId, [string[]]$Files, [string]$Cwd) {
    $session = Read-Session $Files
    $messages = $session.Messages
    if (-not $messages.Count) { return }
    if (-not $Cwd) { $Cwd = $session.Cwd }
    $project = Get-Project $Cwd
    for ($first = 0; $first -lt $messages.Count; $first += $MaxMessages) {
        $last = [Math]::Min($first + $MaxMessages, $messages.Count) - 1
        ConvertTo-Json -Depth 5 -Compress -InputObject ([ordered]@{
            sessionId = $SessionId; project = $project; messages = @($messages[$first..$last]) })
    }
}

# The report files in a folder, or only those of one session.
function Get-ReportFiles([string]$Folder, [string]$SessionId) {
    if ([IO.Directory]::Exists($Folder)) {
        [IO.Directory]::GetFiles($Folder, "$SessionId*.json") | Where-Object { $_.EndsWith('.json') }
    }
}

# Saves the ending session's reports in the outbox without the lock, one JSON body per line. Another run may be sending
# or replacing the session's reports, so this only adds a file, under a name no other run uses. Receive-Ending does the rest.
function Save-Ending([string]$SessionId, [string[]]$Files, [string]$Cwd) {
    $reports = @(Get-Reports $SessionId $Files $Cwd)
    if (-not $reports.Count) { return }
    $path = Join-Path $Outbox "$SessionId.$($Now.UtcTicks).ending"
    [IO.File]::WriteAllText("$path.tmp", ($reports -join "`n"), $Utf8)
    [IO.File]::Move("$path.tmp", $path)
}

# Makes reports to send of what Save-Ending left, by this run or by one that is waiting or was cut off. Needs the lock.
function Receive-Ending {
    foreach ($path in [IO.Directory]::GetFiles($Outbox, '*.ending') | Where-Object { $_.EndsWith('.ending') }) {
        try {
            $id, $ticks = [IO.Path]::GetFileName($path).Split('.')[0, 1]
            $upTo = New-Object DateTime ([long]$ticks), 'Utc'
            # A later report of the session holds all that this one does.
            $later = @(Get-ReportFiles $Outbox $id) + @(Get-ReportFiles $Failed $id) |
                Where-Object { $_ -and [IO.File]::GetLastWriteTimeUtc($_) -gt $upTo }
            if (-not $later) { Set-Reports $id ([IO.File]::ReadAllLines($path)) $upTo }
            [IO.File]::Delete($path)
        } catch { Write-Log "$([IO.Path]::GetFileName($path)): $_" }
    }
}

# Puts the session's reports in the outbox, in place of any older ones. Needs the lock. The time of a report's file is the
# time up to which it covers the session.
function Set-Reports([string]$SessionId, [string[]]$Reports, [DateTime]$UpTo) {
    foreach ($old in @(Get-ReportFiles $Outbox $SessionId) + @(Get-ReportFiles $Failed $SessionId)) {
        if ($old) { [IO.File]::Delete($old) }
    }
    for ($i = 0; $i -lt $Reports.Count; $i++) {
        $name = if ($i) { "$SessionId.$($i + 1).json" } else { "$SessionId.json" }
        $path = Join-Path $Outbox $name
        # Moved into place when complete, so a half-written report is never sent.
        [IO.File]::WriteAllText("$path.tmp", $Reports[$i], $Utf8)
        [IO.File]::SetLastWriteTimeUtc("$path.tmp", $UpTo)
        [IO.File]::Delete($path)
        [IO.File]::Move("$path.tmp", $path)
    }
}

function New-Client {
    $config = [IO.File]::ReadAllText((Join-Path $HomeFolder 'config.json')) | ConvertFrom-Json
    $script:Key = $config.reportKey
    Add-Type -AssemblyName System.Net.Http
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    [Net.ServicePointManager]::Expect100Continue = $false
    $handler = New-Object Net.Http.HttpClientHandler
    # A redirected POST would come back as a GET, whose success says nothing about the report.
    $handler.AllowAutoRedirect = $false
    $client = New-Object Net.Http.HttpClient $handler
    $client.BaseAddress = New-Object Uri ($config.apiUrl.TrimEnd('/') + '/')
    $client.Timeout = [TimeSpan]::FromSeconds(5)
    $client.DefaultRequestHeaders.Authorization = New-Object Net.Http.Headers.AuthenticationHeaderValue 'ReportKey', $Key
    $client
}

# Sends reports from the outbox. One that fails stays there, or is set aside if the API refused it, and the next is sent.
function Send-Reports($Client, [string[]]$Paths) {
    foreach ($path in $Paths) {
        $name = [IO.Path]::GetFileName($path)
        try {
            $content = New-Object Net.Http.StringContent ([IO.File]::ReadAllText($path)), $Utf8, 'application/json'
            $response = $Client.PostAsync('api/token-usages', $content).GetAwaiter().GetResult()
            $status = [int]$response.StatusCode
            Write-Log "${name}: $status $($response.Content.ReadAsStringAsync().GetAwaiter().GetResult())"
            if ($response.IsSuccessStatusCode) {
                [IO.File]::Delete($path)
            } elseif ($status -in 400, 403) {
                [IO.File]::Delete((Join-Path $Failed $name))
                [IO.File]::Move($path, (Join-Path $Failed $name))
            }
        } catch { Write-Log "${name}: not sent: $($_.Exception.GetBaseException().Message)" }
    }
}

# last-run.log holds what the last run did, for a developer whose reports do not arrive. Never the key.
function Write-Log([string]$Text) {
    if ($Key) { $Text = $Text.Replace($Key, '***') }
    if ($Text.Length -gt 500) { $Text = $Text.Substring(0, 500) }
    # Another program may have the file open; that must not stop the reports.
    try { [IO.File]::AppendAllText($LogFile, "$([DateTime]::UtcNow.ToString('u', $Invariant)) $Text`r`n", $Utf8) } catch { }
}

# Runs one at a time: waits for a run that is busy. Windows frees the lock when its process ends, however it ends.
function Wait-Lock {
    $deadline = [DateTime]::UtcNow.AddMinutes(10)
    while ($true) {
        try { return New-Object IO.FileStream (Join-Path $HomeFolder 'lock'), 'OpenOrCreate', 'ReadWrite', 'None' }
        catch { if ([DateTime]::UtcNow -gt $deadline) { throw } }
        Start-Sleep -Milliseconds 200
    }
}

function Invoke-Worker {
    foreach ($folder in $Outbox, $Failed) { [IO.Directory]::CreateDirectory($folder) | Out-Null }
    # The ending session is saved before the wait, which a shutdown can cut short, and up to its end: it may be resumed
    # meanwhile, and the API never replaces a message it got half-written.
    $endingId = ''
    $problem = ''
    try {
        $ending = $Utf8.GetString([Convert]::FromBase64String($SessionEnd)) | ConvertFrom-Json
        if (Test-SessionId $ending.session_id) {
            $endingId = $ending.session_id
            Set-Clock ([DateTimeOffset]::Parse($EndedAt, $Invariant, 'AssumeUniversal'))
            $transcripts = @(@($ending.transcript_path) + @((Get-Sessions)[$endingId]) | Where-Object { $_ } | Select-Object -Unique)
            Save-Ending $endingId (Get-SessionFiles $transcripts) $ending.cwd
        }
    } catch { $problem = "Ending session: $_" }

    $lock = Wait-Lock
    try {
        Set-Clock ([DateTimeOffset]::UtcNow)
        try { [IO.File]::Delete($LogFile) } catch { }
        if ($problem) { Write-Log $problem }
        $client = $null
        try { $client = New-Client } catch { Write-Log 'config.json cannot be used. Run install.ps1 again.' }
        Receive-Ending

        # The ending session first: it is the one that matters if the computer is being shut down.
        if ($endingId -and $client) { Send-Reports $client (Get-ReportFiles $Outbox $endingId) }

        $sessions = Get-Sessions
        foreach ($id in $sessions.Keys) {
            if ($id -eq $endingId) { continue }
            try {
                $files = @(Get-SessionFiles $sessions[$id])
                $reports = @(if (Test-Due $id $files) { Get-Reports $id $files })
                if ($reports.Count) { Set-Reports $id $reports $Now.UtcDateTime }
            } catch { Write-Log "${id}: $_" }
        }
        if ($client) {
            Send-Reports $client (Get-ReportFiles $Outbox | Where-Object {
                -not $endingId -or -not [IO.Path]::GetFileName($_).StartsWith($endingId, 'OrdinalIgnoreCase') })
        }
    } finally { $lock.Dispose() }
}

function Invoke-DryRun {
    $time = [DateTimeOffset]::UtcNow
    if ($AsOf) { $time = [DateTimeOffset]::Parse($AsOf, $Invariant, 'AssumeUniversal') }
    Set-Clock $time
    if ($TranscriptPath) {
        $path = (Resolve-Path -LiteralPath $TranscriptPath).ProviderPath
        $id = [IO.Path]::GetFileNameWithoutExtension($path)
        if (-not (Test-SessionId $id)) { throw "The file name of a transcript is its session id: $path" }
        return Get-Reports $id (Get-SessionFiles $path)
    }
    $sessions = Get-Sessions
    foreach ($id in $sessions.Keys) {
        $files = @(Get-SessionFiles $sessions[$id])
        if (Test-Due $id $files) { Get-Reports $id $files }
    }
}

if ($DryRun) {
    try { Invoke-DryRun } catch { [Console]::Error.WriteLine("$_"); exit 1 }
    exit 0
}
# Whatever goes wrong, Claude Code closes as usual.
try {
    if ($Worker) { Invoke-Worker } else { Start-Worker }
} catch { }
exit 0

# Pester 3.4. Keep this file ASCII (see TestSupport.ps1).
. (Join-Path $PSScriptRoot 'TestSupport.ps1')

$Ending = '11111111-1111-4111-8111-111111111111'
$Other = '22222222-2222-4222-8222-222222222222'
$Third = '33333333-3333-4333-8333-333333333333'

Describe 'Token report hook' {
    BeforeEach {
        $userProfile = New-TestProfile
        $stub = Start-Stub
        Install-TestHook $userProfile $stub.Url
    }
    AfterEach {
        Stop-Stub $stub
        Remove-TestProfile $userProfile
    }

    # Ends $Ending with these lines in its transcript.
    function Invoke-SessionEnd([string[]]$Lines, [string]$Cwd = 'C:\no-such-folder\shop') {
        $path = Add-Transcript $userProfile $Ending $Lines -MinutesAgo 0
        Invoke-Hook $userProfile (Get-SessionEndJson $Ending $path $Cwd)
    }

    It 'sends the ending session to the API with the report key' {
        $result = Invoke-SessionEnd @(
            (New-UsageLine $Ending 'msg_A' -Model 'claude-opus-5-5' -In 1 -Write 20 -Write1h 15 -Read 3 -Out 4))

        $result.ExitCode | Should Be 0
        $result.Output + $result.Error | Should BeNullOrEmpty
        $stub.Requests.Count | Should Be 1
        $request = $stub.Requests[0]
        "$($request.Method) $($request.Path)" | Should Be 'POST /api/token-usages'
        $request.Authorization | Should Be "ReportKey $TestKey"
        $request.ContentType | Should Match '^application/json'
        $request.Body.sessionId | Should Be $Ending
        $request.Body.project | Should Be 'shop'
        $request.Text | Should Match '"messages":\[\{'
        $message = $request.Body.messages[0]
        $message.messageId | Should Be 'msg_A'
        $message.model | Should Be 'claude-opus-5-5'
        "$($message.inputTokens) $($message.cacheCreationTokens) $($message.cacheCreation1hTokens) $($message.cacheReadTokens) $($message.outputTokens)" | Should Be '1 20 15 3 4'
    }

    # The messages sent for a session, over all its requests, as "id output".
    function Get-Sent([string]$SessionId = $Ending) {
        @($stub.Requests | Where-Object { $_.Body.sessionId -eq $SessionId } | ForEach-Object { $_.Body.messages } |
            ForEach-Object { "$($_.messageId) $($_.outputTokens)" } | Sort-Object) -join ', '
    }

    It 'counts a message written several times once, with its largest output' {
        Invoke-SessionEnd @(
            (New-UsageLine $Ending 'msg_A' -Out 5), (New-UsageLine $Ending 'msg_A' -Out 90), (New-UsageLine $Ending 'msg_A' -Out 7),
            (New-UsageLine $Ending 'msg_B' -Out 8))
        Get-Sent | Should Be 'msg_A 90, msg_B 8'
    }

    It 'reports 0 tokens of 1-hour cache writes when the transcript does not say, or not credibly, and keeps the message' {
        $line = New-UsageLine $Ending 'msg_ID' -Write 20 -Write1h 15
        $detail = '"cache_creation":{"ephemeral_5m_input_tokens":5,"ephemeral_1h_input_tokens":15}'
        $line.Contains($detail) | Should Be $true
        $lines = @($line.Replace('msg_ID', 'msg_whole'), $line.Replace('msg_ID', 'msg_none').Replace(",$detail", ''))
        $odd = 'null', '"many"', '"15"', 'true', '1.5', '-1', '21', '99999999999999999999', '{}', '[15]'
        $lines += 0..9 | ForEach-Object { $line.Replace('msg_ID', "msg_odd$_").Replace('tokens":15', "tokens`":$($odd[$_])") }
        $lines += $line.Replace('msg_ID', 'msg_text').Replace($detail, '"cache_creation":"15"')
        $lines += $line.Replace('msg_ID', 'msg_all').Replace($detail, '"cache_creation":{"ephemeral_1h_input_tokens":20}')
        $null = Invoke-SessionEnd $lines
        $messages = $stub.Requests[0].Body.messages
        @($messages).Count | Should Be 14
        @($messages | Where-Object { $_.cacheCreationTokens -ne 20 }).Count | Should Be 0
        # Read from the text: a missing count and a null would both read as nothing from the parsed body.
        $sent = [regex]::Matches($stub.Requests[0].Text, '"messageId":"([^"]+)"[^}]*"cacheCreation1hTokens":([^,}]+)')
        @($sent).Count | Should Be 14
        ($sent | Where-Object { $_.Groups[2].Value -ne '0' } | ForEach-Object { "$($_.Groups[1].Value) $($_.Groups[2].Value)" }) -join ', ' |
            Should Be 'msg_whole 15, msg_all 20'
    }

    It 'counts subagents with the session that started them' {
        $null = Add-Transcript $userProfile $Ending (New-UsageLine $Ending 'msg_S1' -Out 1) -Subagent 'agent-1'
        $null = Add-Transcript $userProfile $Ending (New-UsageLine $Ending 'msg_S2' -Out 2) -Subagent 'workflows\wf_1\agent-2'
        Invoke-SessionEnd (New-UsageLine $Ending 'msg_A' -Out 3)
        Get-Sent | Should Be 'msg_A 3, msg_S1 1, msg_S2 2'
    }

    It 'leaves out what was not a real model call' {
        Invoke-SessionEnd @(
            (New-UsageLine $Ending 'msg_synthetic' -Model '<synthetic>'),
            (New-UsageLine $Ending 'msg_empty' -In 0 -Write 0 -Read 0 -Out 0),
            ('{"type":"user","timestamp":"2026-12-17T01:00:00.000Z","toolUseResult":{"type":"assistant","usage":{"output_tokens":99}}}'),
            (New-UsageLine $Ending 'msg_A' -In 0 -Write 0 -Read 0 -Out 1))
        Get-Sent | Should Be 'msg_A 1'
    }

    It 'reads past lines that are cut off, and content that ConvertFrom-Json cannot read' {
        $sameName = (New-UsageLine $Ending 'msg_A' -Out 1).Replace('"made up"', '{"a":1,"A":2,"":3}')
        $cut = (New-UsageLine $Ending 'msg_cut' -Out 1) -replace '.{5}$'
        Invoke-SessionEnd @($cut, '"usage" "assistant"', $sameName, (New-UsageLine $Ending 'msg_B' -Out 2), $cut)
        Get-Sent | Should Be 'msg_A 1, msg_B 2'
    }

    It 'leaves out a message the API would refuse, so the rest is accepted' {
        Invoke-SessionEnd @(
            (New-UsageLine $Ending ('x' * 101)), (New-UsageLine $Ending ''), (New-UsageLine $Ending 'msg_model' -Model ('m' * 101)),
            (New-UsageLine $Ending 'msg_time' -Time 'yesterday'), (New-UsageLine $Ending 'msg_negative' -Read -1),
            (New-UsageLine $Ending 'msg_large' -Read 1000000001), (New-UsageLine $Ending 'msg_future' -Time ([DateTime]::UtcNow.AddDays(2))),
            (New-UsageLine $Ending 'msg_A' -Out 1), (New-UsageLine $Ending 'MSG_a' -Out 2))
        Get-Sent | Should Be 'MSG_a 2'
    }

    It 'sends UTC times to the millisecond, on both sides of midnight in Taipei' {
        $day = [DateTime]::UtcNow.Date.AddDays(-2)
        $date = $day.ToString('yyyy-MM-dd', [Globalization.CultureInfo]::InvariantCulture)
        Invoke-SessionEnd @(
            (New-UsageLine $Ending 'msg_A' -Time $day.AddHours(16).AddMilliseconds(-1)), (New-UsageLine $Ending 'msg_B' -Time $day.AddHours(16)),
            (New-UsageLine $Ending 'msg_C' -Time "${date}T23:30:00+08:00"))
        $times = [regex]::Matches($stub.Requests[0].Text, '"usageTime":"([^"]+)"') | ForEach-Object { $_.Groups[1].Value }
        $times -join ' ' | Should Be "${date}T15:59:59.999Z ${date}T16:00:00.000Z ${date}T15:30:00.000Z"
    }

    It 'drops history older than 90 days that a resume copied' {
        Invoke-SessionEnd @(
            (New-UsageLine $Ending 'msg_old' -Time ([DateTime]::UtcNow.AddDays(-92))),
            (New-UsageLine $Ending 'msg_89' -Out 1 -Time ([DateTime]::UtcNow.AddDays(-89))), (New-UsageLine $Ending 'msg_A' -Out 2))
        Get-Sent | Should Be 'msg_89 1, msg_A 2'
    }

    It 'sends nothing for a session without usage' {
        (Invoke-SessionEnd '{"type":"user","message":{"role":"user","content":"hi"}}').ExitCode | Should Be 0
        $stub.Requests.Count | Should Be 0
    }

    It 'splits a session of more than 5,000 messages' {
        $line = New-UsageLine $Ending 'msg_ID' -Out 1
        Invoke-SessionEnd @(1..5001 | ForEach-Object { $line.Replace('msg_ID', "msg_$_") })
        ($stub.Requests | ForEach-Object { $_.Body.messages.Count } | Sort-Object -Descending) -join ' ' | Should Be '5000 1'
        ($stub.Requests | Where-Object { $_.Body.messages.Count -eq 1 }).Text | Should Match '"messages":\[\{'
        @($stub.Requests | ForEach-Object { $_.Body.messages.messageId } | Select-Object -Unique).Count | Should Be 5001
    }

    Context 'Project' {
        # The project reported for a session that ends in $Cwd.
        function Get-Project([string]$Cwd) {
            $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A') -Cwd $Cwd
            $stub.Requests[$stub.Requests.Count - 1].Body.project
        }

        function New-Repository([string]$Name, [string]$Remote) {
            $path = Join-Path $userProfile $Name
            git init --quiet $path
            if ($Remote) { git -C $path remote add origin $Remote }
            $path
        }

        It 'is owner/repo in lower case, the same for https and ssh' {
            $repository = New-Repository 'Work' 'https://github.com/Sizijaxer/CMS.git'
            Get-Project $repository | Should Be 'sizijaxer/cms'
            foreach ($remote in 'git@github.com:Sizijaxer/CMS.git', 'ssh://git@github.com:22/Sizijaxer/CMS.git', 'https://github.com/sizijaxer/cms/') {
                git -C $repository remote set-url origin $remote
                Get-Project $repository | Should Be 'sizijaxer/cms'
            }
        }

        It 'never carries a password from the remote' {
            Get-Project (New-Repository 'Work' 'https://someone:hunter2@example.com/Owner/Repo') | Should Be 'owner/repo'
            $stub.Requests[0].Text | Should Not Match 'hunter2|someone'
        }

        It 'comes from the repository around a subfolder' {
            $repository = New-Repository 'Work' 'https://github.com/Owner/Repo'
            New-Item -ItemType Directory "$repository\src\app" | Out-Null
            Get-Project "$repository\src\app" | Should Be 'owner/repo'
        }

        It 'is the folder name without an origin, and without a repository' {
            Get-Project (New-Repository 'Local Only') | Should Be 'Local Only'
            $plain = Join-Path $userProfile ('Notes ' + [char]0x7B46 + [char]0x8A18)
            New-Item -ItemType Directory $plain | Out-Null
            Get-Project $plain | Should Be (Split-Path $plain -Leaf)
        }

        It 'comes from the nearest folder that still exists when the session folder is gone' {
            $repository = New-Repository 'Work' 'https://github.com/Owner/Repo'
            New-Item -ItemType Directory "$repository\.claude\worktrees" | Out-Null
            Get-Project "$repository\.claude\worktrees\agent-1\src" | Should Be 'owner/repo'
            Get-Project (Join-Path $userProfile 'gone\Folder') | Should Be 'Folder'
        }

        It 'is the drive at the root of a drive, and never too long for the API' {
            Get-Project 'C:\' | Should Be 'C:\'
            (Get-Project ('C:\' + ('p' * 220))).Length | Should Be 200
        }

        It 'comes from the transcript when the input names no folder' {
            $repository = New-Repository 'Work' 'https://github.com/Owner/Repo'
            $null = Invoke-SessionEnd @((New-UsageLine $Ending 'msg_A'), (New-UsageLine $Ending 'msg_B' -Cwd $repository)) -Cwd ''
            $stub.Requests[0].Body.project | Should Be 'owner/repo'
        }
    }

    function Get-SentSessions { @($stub.Requests | ForEach-Object { $_.Body.sessionId }) -join ' ' }

    Context 'Outbox' {
        It 'is empty after a success' {
            $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            $stub.Requests.Count | Should Be 1
            Get-ReportFile $userProfile | Should BeNullOrEmpty
            Get-ReportFile $userProfile 'failed' | Should BeNullOrEmpty
        }

        foreach ($status in 400, 403) {
            It "sets a report aside after a $status, and does not retry it" {
                $stub.State.Status[$Ending] = $status
                (Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')).ExitCode | Should Be 0
                Get-ReportFile $userProfile | Should BeNullOrEmpty
                Get-ReportFile $userProfile 'failed' | Should Be "$Ending.json"

                # The sweep of a later session would build the same report again.
                $null = Add-Transcript $userProfile $Ending (New-UsageLine $Ending 'msg_A') -MinutesAgo 60
                $path = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B') -MinutesAgo 0
                $null = Invoke-Hook $userProfile (Get-SessionEndJson $Other $path 'C:\x')
                Get-SentSessions | Should Be "$Ending $Other"
            }
        }

        It 'sends a refused session again once the session goes on' {
            $stub.State.Status[$Ending] = 400
            $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            $stub.State.Status[$Ending] = 200
            $null = Invoke-SessionEnd @((New-UsageLine $Ending 'msg_A'), (New-UsageLine $Ending 'msg_B'))
            Get-SentSessions | Should Be "$Ending $Ending"
            Get-ReportFile $userProfile 'failed' | Should BeNullOrEmpty
        }

        foreach ($status in 401, 500, 302) {
            It "keeps a report after a $status, and sends it with a later session" {
                $stub.State.Status[$Ending] = $status
                (Invoke-SessionEnd (New-UsageLine $Ending 'msg_A' -Out 7)).ExitCode | Should Be 0
                Get-ReportFile $userProfile | Should Be "$Ending.json"
                $stub.Requests.Count | Should Be 1

                # Its transcript is gone by then, so only the outbox can hold it.
                Remove-Item -LiteralPath (Join-Path $userProfile '.claude\projects\C--work-shop') -Recurse
                $stub.State.Status[$Ending] = 200
                $stub.Requests.Clear()
                $path = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B') -MinutesAgo 0
                $null = Invoke-Hook $userProfile (Get-SessionEndJson $Other $path 'C:\x')
                Get-SentSessions | Should Be "$Other $Ending"
                Get-Sent | Should Be 'msg_A 7'
                Get-ReportFile $userProfile | Should BeNullOrEmpty
            }
        }

        It 'keeps a report when the API cannot be reached' {
            Install-TestHook $userProfile 'http://localhost:1'
            (Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')).ExitCode | Should Be 0
            Get-ReportFile $userProfile | Should Be "$Ending.json"
        }

        It 'keeps a report when there are no settings' {
            Remove-Item -LiteralPath (Join-Path $userProfile '.cms-token-report\config.json')
            (Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')).ExitCode | Should Be 0
            Get-ReportFile $userProfile | Should Be "$Ending.json"
        }

        It 'gives up on a report after 5 seconds and goes on with the others' {
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B')
            $stub.State.DelayMs[$Ending] = 6500
            $result = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            $result.ExitCode | Should Be 0
            Get-SentSessions | Should Be "$Ending $Other"
            Get-ReportFile $userProfile | Should Be "$Ending.json"
        }

        It 'holds the key in no file but the settings, also when the API repeats it' {
            $stub.State.Status[$Ending] = 400
            $stub.State.Status[$Other] = 500
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B')
            $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            $files = Get-ChildItem -LiteralPath $userProfile -Recurse -File | Where-Object { [IO.File]::ReadAllText($_.FullName).Contains($TestKey) }
            @($files | ForEach-Object Name) -join ' ' | Should Be 'config.json'
        }

        It 'says what the API answered in last-run.log' {
            $stub.State.Status[$Ending] = 400
            $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            $log = [IO.File]::ReadAllText((Join-Path $userProfile '.cms-token-report\last-run.log'))
            $log | Should Match "$Ending.json: 400 .*stub refusal"
        }
    }

    Context 'Sweep' {
        It 'reports sessions of the last 7 days that ended without the event, after the ending one' {
            $repository = Join-Path $userProfile 'Work'
            git init --quiet $repository
            git -C $repository remote add origin 'https://github.com/Owner/Repo'
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B' -Cwd $repository) -MinutesAgo (6 * 1440)
            $null = Add-Transcript $userProfile $Third (New-UsageLine $Third 'msg_C') -MinutesAgo (8 * 1440)
            $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            Get-SentSessions | Should Be "$Ending $Other"
            $stub.Requests[1].Body.project | Should Be 'owner/repo'
        }

        It 'leaves out other sessions written in the last 10 minutes, by a subagent too' {
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B') -MinutesAgo 5
            $null = Add-Transcript $userProfile $Third (New-UsageLine $Third 'msg_C') -MinutesAgo 60
            $null = Add-Transcript $userProfile $Third (New-UsageLine $Third 'msg_D') -MinutesAgo 5 -Subagent 'agent-1'
            $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            Get-SentSessions | Should Be $Ending
        }

        It 'reports a whole session when only a subagent wrote in the last 7 days' {
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B' -Out 1) -MinutesAgo (9 * 1440)
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_S' -Out 2) -MinutesAgo (2 * 1440) -Subagent 'agent-1'
            $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            Get-Sent $Other | Should Be 'msg_B 1, msg_S 2'
        }

        It 'reports history copied by a resume under both sessions, for the API to skip' {
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_A' -Out 1)
            $null = Invoke-SessionEnd @((New-UsageLine $Ending 'msg_A' -Out 1), (New-UsageLine $Ending 'msg_B' -Out 2))
            Get-Sent | Should Be 'msg_A 1, msg_B 2'
            Get-Sent $Other | Should Be 'msg_A 1'
        }

        It 'still runs, and exits 0, when the input is not usable' {
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B')
            foreach ($text in '', 'not json', '[]', '{"session_id":"../../evil","transcript_path":"C:\\no-such-file.jsonl","cwd":"C:\\x"}') {
                $stub.Requests.Clear()
                $result = Invoke-Hook $userProfile $text
                $result.ExitCode | Should Be 0
                $result.Output + $result.Error | Should BeNullOrEmpty
                Get-SentSessions | Should Be $Other
            }
        }
    }

    Context 'Closing Claude Code' {
        It 'does not wait for the report' {
            $stub.State.DelayMs[$Ending] = 4000
            $result = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A')
            $result.Seconds | Should BeLessThan 3
            Get-SentSessions | Should Be $Ending
            Get-ReportFile $userProfile | Should BeNullOrEmpty
        }

        It 'reports every session when several end at once' {
            $ids = 1..5 | ForEach-Object { "0000000$_-0000-4000-8000-000000000000" }
            $script = Join-Path $userProfile '.cms-token-report\report.ps1'
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_O')
            $stub.State.Status[$Other] = 500
            $runs = foreach ($id in $ids) {
                $path = Add-Transcript $userProfile $id (1..300 | ForEach-Object { New-UsageLine $id "msg_${id}_$_" }) -MinutesAgo 0
                Start-Script $userProfile "-File `"$script`"" (Get-SessionEndJson $id $path 'C:\x')
            }
            foreach ($run in $runs) { (Complete-Script $run).ExitCode | Should Be 0 }
            Wait-HookProcess $userProfile

            $ended = @($stub.Requests | Where-Object { $_.Body.sessionId -ne $Other })
            ($ended | ForEach-Object { $_.Body.sessionId } | Sort-Object) -join ' ' | Should Be ($ids -join ' ')
            @($ended | Where-Object { $_.Body.messages.Count -ne 300 }).Count | Should Be 0
            Get-ReportFile $userProfile | Should Be "$Other.json"
        }
    }

    Context 'Waiting for another run' {
        # What a busy run does: no other run sends until it is disposed.
        function Lock-Hook {
            [IO.File]::Open((Join-Path $userProfile '.cms-token-report\lock'), 'OpenOrCreate', 'ReadWrite', 'None')
        }

        function Wait-Until([scriptblock]$Condition, [string]$What) {
            $deadline = [DateTime]::UtcNow.AddSeconds(15)
            while (-not (& $Condition)) {
                if ([DateTime]::UtcNow -gt $deadline) { throw "Waited too long: $What" }
                Start-Sleep -Milliseconds 50
            }
        }

        function Get-OutboxFile([string]$Text) {
            $outbox = Join-Path $userProfile '.cms-token-report\outbox'
            if (Test-Path -LiteralPath $outbox) {
                Get-ChildItem -LiteralPath $outbox -File | Where-Object { $_.Extension -ne '.tmp' } |
                    Where-Object { [IO.File]::ReadAllText($_.FullName).Contains($Text) }
            }
        }

        # Ends a session and returns at once, with its report still to be sent.
        function Start-SessionEnd([string[]]$Lines) {
            $path = Add-Transcript $userProfile $Ending $Lines -MinutesAgo 0
            $script = Join-Path $userProfile '.cms-token-report\report.ps1'
            $json = Get-SessionEndJson $Ending $path 'C:\x'
            (Complete-Script (Start-Script $userProfile "-NonInteractive -File `"$script`"" $json)).ExitCode | Should Be 0
        }

        # What a shutdown does to the runs that are waiting.
        function Stop-Runs([int[]]$Except) {
            Get-HookProcess $userProfile | Where-Object { $Except -notcontains $_.ProcessId } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
        }

        # A later session, when the transcript of the first is gone: only the outbox can hold its report.
        function Invoke-LaterSession {
            Remove-Item -LiteralPath (Join-Path $userProfile '.claude\projects\C--work-shop') -Recurse
            $path = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_O') -MinutesAgo 0
            $null = Invoke-Hook $userProfile (Get-SessionEndJson $Other $path 'C:\x')
        }

        It 'reports nothing that was written after the session ended' {
            $lock = Lock-Hook
            try {
                Start-SessionEnd (New-UsageLine $Ending 'msg_A' -Out 1)
                # The session is resumed, and its next message is still streaming.
                $path = Join-Path $userProfile ".claude\projects\C--work-shop\$Ending.jsonl"
                [IO.File]::AppendAllText($path, (New-UsageLine $Ending 'msg_half' -Out 2 -Time ([DateTime]::UtcNow)) + "`n", $Utf8)
                Start-Sleep -Seconds 2
            } finally { $lock.Dispose() }
            Wait-HookProcess $userProfile
            Get-Sent | Should Be 'msg_A 1'
        }

        It 'has the report in the outbox before it waits, so a shutdown does not lose it' {
            $lock = Lock-Hook
            try {
                Start-SessionEnd (New-UsageLine $Ending 'msg_A' -Out 1)
                Wait-Until { Get-OutboxFile 'msg_A' } 'the report in the outbox'
                Stop-Runs
                Wait-HookProcess $userProfile
            } finally { $lock.Dispose() }
            Invoke-LaterSession
            Get-Sent | Should Be 'msg_A 1'
            Get-ReportFile $userProfile | Should BeNullOrEmpty
        }

        It 'keeps a newer report of the session that another run is sending' {
            $stub.State.DelayMs[$Ending] = 4000
            Start-SessionEnd (New-UsageLine $Ending 'msg_A' -Out 1)
            Wait-Until { $stub.Requests.Count } 'the first request'
            $sender = @(Get-HookProcess $userProfile)[0].ProcessId

            Start-SessionEnd @((New-UsageLine $Ending 'msg_A' -Out 1), (New-UsageLine $Ending 'msg_B' -Out 2))
            Wait-Until { Get-OutboxFile 'msg_B' } 'the newer report in the outbox'
            Stop-Runs -Except $sender
            $stub.Requests.Count | Should Be 1
            Wait-HookProcess $userProfile

            $stub.State.DelayMs.Clear()
            $stub.Requests.Clear()
            Invoke-LaterSession
            Get-Sent | Should Be 'msg_A 1, msg_B 2'
            Get-ReportFile $userProfile | Should BeNullOrEmpty
        }

        It 'does not let an older report that was saved late replace a newer one' {
            $late = Join-Path $userProfile 'late'
            $lock = Lock-Hook
            try {
                Start-SessionEnd (New-UsageLine $Ending 'msg_A' -Out 1)
                Wait-Until { Get-OutboxFile 'msg_A' } 'the older report in the outbox'
                Stop-Runs
                Wait-HookProcess $userProfile
                $older = Get-OutboxFile 'msg_A'
                Move-Item -LiteralPath $older.FullName $late
            } finally { $lock.Dispose() }

            $stub.State.Status[$Ending] = 500
            $null = Invoke-SessionEnd @((New-UsageLine $Ending 'msg_A' -Out 1), (New-UsageLine $Ending 'msg_B' -Out 2))
            Move-Item -LiteralPath $late $older.FullName
            $stub.State.Status[$Ending] = 200
            $stub.Requests.Clear()
            Invoke-LaterSession
            Get-Sent | Should Be 'msg_A 1, msg_B 2'
            Get-ReportFile $userProfile | Should BeNullOrEmpty
        }
    }

    Context 'Dry run' {
        $sample = Join-Path $ToolFolder 'sample\5a3c1e70-0000-4000-8000-00000000c0de.jsonl'
        $script = Join-Path $ToolFolder 'report.ps1'

        # Runs the script of the repository, as a developer would, in a profile without an installed hook.
        function Invoke-DryRun([string]$Arguments) {
            Remove-Item -LiteralPath (Join-Path $userProfile '.cms-token-report') -Recurse
            Complete-Script (Start-Script $userProfile "-File `"$script`" -DryRun $Arguments" '')
        }

        It 'prints the reports of one transcript, and neither sends nor writes' {
            $result = Invoke-DryRun "-TranscriptPath `"$sample`" -AsOf 2026-12-16T12:00:00Z"
            $result.Error | Should BeNullOrEmpty
            $result.ExitCode | Should Be 0
            $report = $result.Output | ConvertFrom-Json
            $report.sessionId | Should Be '5a3c1e70-0000-4000-8000-00000000c0de'
            $report.project | Should Be 'sample-shop'
            ($report.messages | ForEach-Object {
                "$($_.messageId) $($_.usageTime) $($_.cacheCreationTokens)/$($_.cacheCreation1hTokens) $($_.outputTokens)" }) -join ', ' | Should Be (
                'msg_sample_1 2026-12-15T15:58:07.200Z 3000/3000 210, msg_sample_2 2026-12-15T16:01:30.000Z 400/300 95, ' +
                'msg_sample_sub_1 2026-12-15T15:59:10.000Z 900/0 40')
            $stub.Requests.Count | Should Be 0
            Test-Path -LiteralPath (Join-Path $userProfile '.cms-token-report') | Should Be $false
        }

        It 'counts 90 days back in Taipei' {
            # It is 17 December in Taipei; 90 days before starts at 16:00 UTC on 17 September.
            $path = Add-Transcript $userProfile $Other @(
                (New-UsageLine $Other 'msg_before' -Time '2026-09-17T15:59:59.999Z'), (New-UsageLine $Other 'msg_first' -Time '2026-09-17T16:00:00.000Z'))
            $report = (Invoke-DryRun "-TranscriptPath `"$path`" -AsOf 2026-12-16T18:00:00Z").Output | ConvertFrom-Json
            $report.messages.messageId | Should Be 'msg_first'
        }

        It 'prints the sessions a sweep would report when no transcript is named' {
            $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B')
            $null = Add-Transcript $userProfile $Third (New-UsageLine $Third 'msg_C') -MinutesAgo 5
            ((Invoke-DryRun).Output | ConvertFrom-Json).sessionId | Should Be $Other
        }

        It 'says what is wrong with the transcript' {
            $result = Invoke-DryRun '-TranscriptPath C:\no-such-file.jsonl'
            $result.ExitCode | Should Be 1
            $result.Error | Should Match 'no-such-file'
        }

        It 'does not depend on the culture of the machine' {
            # Thai years are 543 ahead.
            $command = "[Threading.Thread]::CurrentThread.CurrentCulture = 'th-TH'; & '$script' -DryRun -TranscriptPath '$sample' -AsOf 2026-12-16T12:00:00Z"
            $result = Complete-Script (Start-Script $userProfile "-Command `"$command`"" '')
            ($result.Output | ConvertFrom-Json).messages[0].usageTime | Should Be '2026-12-15T15:58:07.200Z'
        }
    }

    It 'is plain ASCII, which every code page reads alike' {
        foreach ($file in Get-ChildItem $ToolFolder -Recurse -Filter *.ps1) {
            [IO.File]::ReadAllText($file.FullName) -match '[^\x00-\x7F]' | Should Be $false
        }
    }

    It 'goes on past a count that is not a number' {
        $text = (New-UsageLine $Ending 'msg_text').Replace('"output_tokens":40', '"output_tokens":"many"')
        Invoke-SessionEnd @($text, (New-UsageLine $Ending 'msg_A' -Out 1))
        Get-Sent | Should Be 'msg_A 1'
    }

    It 'reports while another program holds last-run.log open' {
        $null = Add-Transcript $userProfile $Other (New-UsageLine $Other 'msg_B')
        $log = [IO.File]::Open((Join-Path $userProfile '.cms-token-report\last-run.log'), 'Create', 'ReadWrite', 'None')
        try { $null = Invoke-SessionEnd (New-UsageLine $Ending 'msg_A') } finally { $log.Dispose() }
        Get-SentSessions | Should Be "$Ending $Other"
        Get-ReportFile $userProfile | Should BeNullOrEmpty
    }
}

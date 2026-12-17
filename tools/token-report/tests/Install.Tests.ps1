# Pester 3.4. Keep this file ASCII (see TestSupport.ps1).
. (Join-Path $PSScriptRoot 'TestSupport.ps1')

Describe 'Token report installer' {
    BeforeEach {
        $userProfile = New-TestProfile
        $folder = Join-Path $userProfile '.cms-token-report'
        $settingsPath = Join-Path $userProfile '.claude\settings.json'
        $stub = Start-Stub
    }
    AfterEach {
        Stop-Stub $stub
        Remove-TestProfile $userProfile
    }

    function Invoke-Installer([string]$Url = $stub.Url, [string]$Key = $TestKey) {
        Complete-Script (Start-Script $userProfile "-File `"$(Join-Path $ToolFolder 'install.ps1')`"" "$Url`r`n$Key`r`n")
    }

    function Set-Settings([string]$Text) { [IO.File]::WriteAllText($settingsPath, $Text, $Utf8) }
    function Get-Settings { [IO.File]::ReadAllText($settingsPath) | ConvertFrom-Json }
    function Get-Config { [IO.File]::ReadAllText((Join-Path $folder 'config.json')) | ConvertFrom-Json }
    function Get-Backups { @(Get-ChildItem -LiteralPath (Split-Path $settingsPath) -Filter 'settings.json.*.bak' -File) }

    # Every SessionEnd handler that runs the hook.
    function Get-HookEntries {
        @((Get-Settings).hooks.SessionEnd | ForEach-Object { $_.hooks } | Where-Object { "$($_.command) $($_.args)" -like '*.cms-token-report*' })
    }

    It 'sets up a hook that Claude Code can run and that reports' {
        Remove-Item -LiteralPath (Join-Path $userProfile '.claude') -Recurse
        $result = Invoke-Installer
        $result.Error | Should BeNullOrEmpty
        $result.ExitCode | Should Be 0

        $entry = @(Get-HookEntries)
        $entry.Count | Should Be 1
        $entry[0].type | Should Be 'command'
        $entry[0].timeout | Should Be 60
        [IO.File]::ReadAllText($settingsPath) | Should Match '"SessionEnd": \[\s*\{'

        # Runs the entry the way Claude Code does: the command with its arguments, without a shell.
        $id = '11111111-1111-4111-8111-111111111111'
        $path = Add-Transcript $userProfile $id (New-UsageLine $id 'msg_A') -MinutesAgo 0
        $arguments = ($entry[0].args | ForEach-Object { "`"$_`"" }) -join ' '
        $run = Start-Program $userProfile $entry[0].command $arguments (Get-SessionEndJson $id $path 'C:\no-such-folder\shop')
        (Complete-Script $run).ExitCode | Should Be 0
        Wait-HookProcess $userProfile
        $stub.Requests.Count | Should Be 1
        $stub.Requests[0].Authorization | Should Be "ReportKey $TestKey"
    }

    It 'keeps every existing setting and hook' {
        $chinese = -join [char[]](0x7E41, 0x9AD4)
        $original = '{
  "model": "opus", "unknownSetting": {"a": {"b": {"c": {"d": {"e": {"f": [1, [2, [3]]]}}}}}},
  "one": ["only"], "none": [], "empty": {}, "nothing": null, "yes": true, "number": 1.50, "big": 12345678901234567890,
  "nested": [[[1, 2]], [null], [[]], [{}], [[null]], [[{"a": [[3]]}]], [], [""], [false], [0]], "pair": [[1, 2]], "hole": [null], "hollow": [[]],
  "numbers": [-1, 0.1, 1e5, 1E-7, 2147483648, 9007199254740991, 0.30000000000000004, 123456789012345678901234567890123],
  "special": {"date": "\/Date(1)\/", "line": "\u2028 \ud83d\ude00 \t / \/"},
  "text": "' + $chinese + ' <b> & ''q'' \"d\" \\ \u0007 \n", "Case": 1, "case": 2, "": 3,
  "permissions": {"allow": ["Bash(git status:*)"]},
  "hooks": {
    "Stop": [{"hooks": [{"type": "command", "command": "stop.cmd"}]}],
    "SessionEnd": [{"matcher": "clear", "hooks": [{"type": "command", "command": "mine.cmd", "timeout": 5}]}]
  }
}'
        Set-Settings $original
        (Invoke-Installer).ExitCode | Should Be 0

        $text = [IO.File]::ReadAllText($settingsPath)
        $text | Should Match $chinese
        $text.Contains('<b> & ''q'' \"d\" \\ ') | Should Be $true
        [IO.File]::ReadAllBytes($settingsPath)[0] | Should Be ([byte][char]'{')

        # Apart from the added entry, the settings must be the same to a JSON reader other than the installer's own.
        $compare = 'const fs=require("fs");const [a,b]=process.argv.slice(1).map(f=>JSON.parse(fs.readFileSync(f,"utf8")));' +
            'const added=b.hooks.SessionEnd.pop();console.log(added.hooks.length,JSON.stringify(a)===JSON.stringify(b))'
        node -e $compare.Replace('"', '\"') @(Get-Backups)[0].FullName $settingsPath | Should Be '1 true'
        [IO.File]::ReadAllText(@(Get-Backups)[0].FullName) | Should BeExactly $original
    }

    It 'keeps a setting that Claude Code saves while the installer waits for an answer' {
        Set-Settings '{ "model": "opus" }'
        $run = Start-Script $userProfile "-File `"$(Join-Path $ToolFolder 'install.ps1')`"" "$($stub.Url)`r`n" -KeepInputOpen
        try {
            # It waits for the key once it uses no processor time.
            $used = -1
            while (($now = $run.TotalProcessorTime.TotalMilliseconds) -eq 0 -or $now -ne $used) {
                $used = $now
                Start-Sleep -Milliseconds 1500
                $run.Refresh()
            }
            $run.HasExited | Should Be $false
            Set-Settings '{ "model": "sonnet", "added": true }'
            $run.StandardInput.WriteLine($TestKey)
        } finally { $run.StandardInput.Close() }
        (Complete-Script $run).ExitCode | Should Be 0

        $settings = Get-Settings
        "$($settings.model) $($settings.added)" | Should Be 'sonnet True'
        @(Get-HookEntries).Count | Should Be 1
        [IO.File]::ReadAllText(@(Get-Backups)[0].FullName) | Should BeExactly '{ "model": "sonnet", "added": true }'
    }

    It 'leaves one hook when it runs again, also beside a hook of the user' {
        (Invoke-Installer).ExitCode | Should Be 0
        $settings = Get-Settings
        # The user moved the entry into a group of their own.
        $settings.hooks.SessionEnd[0].hooks = @(@{ type = 'command'; command = 'mine.cmd' }) + $settings.hooks.SessionEnd[0].hooks
        Set-Settings ($settings | ConvertTo-Json -Depth 20)
        (Invoke-Installer 'http://localhost:5001/' 'cmsrk_second').ExitCode | Should Be 0

        @(Get-HookEntries).Count | Should Be 1
        @((Get-Settings).hooks.SessionEnd | ForEach-Object { $_.hooks } | Where-Object { $_.command -eq 'mine.cmd' }).Count | Should Be 1
        "$((Get-Config).apiUrl) $((Get-Config).reportKey)" | Should Be 'http://localhost:5001 cmsrk_second'

        # Nothing left to change: the file stays as it is, without another backup.
        $before = [IO.File]::ReadAllText($settingsPath)
        $backups = @(Get-Backups).Count
        (Invoke-Installer).ExitCode | Should Be 0
        [IO.File]::ReadAllText($settingsPath) | Should BeExactly $before
        @(Get-Backups).Count | Should Be $backups
    }

    It 'keeps the current address and key when the answers are empty' {
        (Invoke-Installer 'http://localhost:5001/api/').ExitCode | Should Be 0
        $result = Invoke-Installer '' ''
        $result.ExitCode | Should Be 0
        "$((Get-Config).apiUrl) $((Get-Config).reportKey)" | Should Be "http://localhost:5001 $TestKey"
        $result.Output | Should Not Match $TestKey
    }

    foreach ($text in '{ "model": "opus", }', ('{ // comment' + "`n" + '"model": "opus" }'), '["model"]', '{ "hooks": [] }',
        '{ "hooks": { "SessionEnd": {} } }', '{ "hooks": { "SessionEnd": ["x"] } }') {
        It "refuses settings it cannot read, and changes nothing: $($text -replace '\s+', ' ')" {
            Set-Settings $text
            $result = Invoke-Installer
            $result.ExitCode | Should Be 1
            $result.Error | Should Match 'settings\.json'
            [IO.File]::ReadAllText($settingsPath) | Should BeExactly $text
            Test-Path -LiteralPath $folder | Should Be $false
        }
    }

    It 'refuses an address or a key that cannot be right' {
        foreach ($answers in @('localhost:5000', $TestKey), @('ftp://x', $TestKey), @('http://localhost:5000', 'not a key'), @('', ''), @('http://localhost:5000', '')) {
            (Invoke-Installer $answers[0] $answers[1]).ExitCode | Should Be 1
        }
        Test-Path -LiteralPath $folder | Should Be $false
        Test-Path -LiteralPath $settingsPath | Should Be $false
    }

    It 'lets only the current user read the settings with the key, and shows the key nowhere' {
        foreach ($run in 1, 2) {
            $result = Invoke-Installer
            "$($result.Output) $($result.Error)" | Should Not Match $TestKey
            $acl = Get-Acl -LiteralPath (Join-Path $folder 'config.json')
            $acl.AreAccessRulesProtected | Should Be $true
            $me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
            @($acl.Access | ForEach-Object { "$($_.IdentityReference) $($_.AccessControlType)" }) -join ', ' | Should Be "$me Allow"
        }
        (Get-Config).reportKey | Should Be $TestKey
        [IO.File]::ReadAllText($settingsPath) | Should Not Match $TestKey
    }
}

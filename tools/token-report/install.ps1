#Requires -Version 5.1
#Requires -PSEdition Desktop
# Sets up the token usage hook for every Claude Code session of this Windows user (docs/feature-notes.md):
#   powershell -ExecutionPolicy Bypass -File tools\token-report\install.ps1
# Safe to run again, to update the hook or to change the address or the key.
# Keep this file ASCII: Windows PowerShell 5.1 reads a script without a BOM in the system code page.

$ErrorActionPreference = 'Stop'
$Utf8 = New-Object Text.UTF8Encoding $false
$HomeFolder = Join-Path $env:USERPROFILE '.cms-token-report'
$HookScript = Join-Path $HomeFolder 'report.ps1'
$ConfigPath = Join-Path $HomeFolder 'config.json'
$SettingsPath = Join-Path $env:USERPROFILE '.claude\settings.json'

# Not ConvertFrom-Json and ConvertTo-Json: they fail on names that differ only in case, and cut off what is nested deeply.
Add-Type -AssemblyName System.Web.Extensions
$Json = New-Object Web.Script.Serialization.JavaScriptSerializer
$Json.MaxJsonLength = [int]::MaxValue
$Json.RecursionLimit = 1000

function Add-Json([Text.StringBuilder]$Text, $Value, [string]$Indent) {
    $inner = $Indent + '  '
    if ($Value -is [Collections.IDictionary] -or $Value -is [array]) {
        $isObject = $Value -is [Collections.IDictionary]
        # Not $items = if ...: that takes an array of one element for the element.
        $items = $Value
        if ($isObject) { $items = $Value.GetEnumerator() }
        $null = $Text.Append($(if ($isObject) { '{' } else { '[' }))
        $separator = ''
        foreach ($item in $items) {
            $null = $Text.Append("$separator`n$inner")
            if ($isObject) {
                Add-Json $Text $item.Key $inner
                $null = $Text.Append(': ')
                Add-Json $Text $item.Value $inner
            } else { Add-Json $Text $item $inner }
            $separator = ','
        }
        if ($separator) { $null = $Text.Append("`n$Indent") }
        $null = $Text.Append($(if ($isObject) { '}' } else { ']' }))
    } else {
        # The serializer writes < > & ' as \u00XX; put the characters back, for a person to read.
        $null = $Text.Append([regex]::Replace($Json.Serialize($Value), '(?<!\\)((?:\\\\)*)\\u00(3c|3e|26|27)', {
            param($match) $match.Groups[1].Value + [char][Convert]::ToInt32($match.Groups[2].Value, 16) }))
    }
}

function Test-OwnHook($Handler) {
    "$($Handler['command']) $($Handler['args'])".Replace('/', '\').Contains('.cms-token-report\report.ps1')
}

# The text of settings.json with this hook in it once, and everything else as it was. Throws if the file is not what
# Claude Code writes: better no hook than a lost setting.
function Get-NewSettings([string]$Text) {
    $refusal = "$SettingsPath cannot be read as Claude Code settings. The file was not changed. Correct it and run this again."
    $settings = New-Object 'Collections.Generic.Dictionary[string,object]'
    if ($Text.Trim()) {
        try { $settings = $Json.DeserializeObject($Text) } catch { throw $refusal }
    }
    if ($settings -isnot [Collections.IDictionary]) { throw $refusal }
    if (-not $settings.ContainsKey('hooks')) { $settings['hooks'] = New-Object 'Collections.Generic.Dictionary[string,object]' }
    $hooks = $settings['hooks']
    if ($hooks -isnot [Collections.IDictionary]) { throw $refusal }
    if ($hooks.ContainsKey('SessionEnd') -and $hooks['SessionEnd'] -isnot [array]) { throw $refusal }

    $groups = New-Object Collections.ArrayList
    foreach ($group in $hooks['SessionEnd']) {
        if ($group -isnot [Collections.IDictionary] -or $group['hooks'] -isnot [array]) { throw $refusal }
        if (@($group['hooks'] | Where-Object { $_ -isnot [Collections.IDictionary] }).Count) { throw $refusal }
        $others = @($group['hooks'] | Where-Object { -not (Test-OwnHook $_) })
        # A group that held only this hook goes; one of the user's stays, even if it was empty.
        if ($others.Count -or -not $group['hooks'].Count) {
            $group['hooks'] = $others
            $null = $groups.Add($group)
        }
    }
    # With args, Claude Code starts the program itself, without a shell that would read the path its own way.
    $null = $groups.Add([ordered]@{ hooks = @([ordered]@{
        type = 'command'
        command = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        args = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $HookScript)
        timeout = 60 }) })
    $hooks['SessionEnd'] = $groups.ToArray()

    $result = New-Object Text.StringBuilder
    Add-Json $result $settings ''
    $result = $result.ToString()
    if (-not $Text -or $Text.EndsWith("`n")) { $result += "`n" }
    if ($Text.Contains("`r`n")) { $result = $result.Replace("`n", "`r`n") }
    $result
}

# Asks for a value; the key is not shown while it is typed.
function Read-Answer([string]$Question, [switch]$Secret) {
    if ([Console]::IsInputRedirected) { return ([string][Console]::In.ReadLine()).Trim() }
    if (-not $Secret) { return (Read-Host $Question).Trim() }
    (New-Object Net.NetworkCredential '', (Read-Host $Question -AsSecureString)).Password.Trim()
}

# Writes a file that only the current user can open. The access is set before the content is written.
function Write-PrivateFile([string]$Path, [string]$Text) {
    if (-not [IO.File]::Exists($Path)) { [IO.File]::Create($Path).Close() }
    $security = New-Object Security.AccessControl.FileSecurity
    $security.SetAccessRuleProtection($true, $false)
    $security.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule (
        [Security.Principal.WindowsIdentity]::GetCurrent().User, 'FullControl', 'Allow')))
    [IO.File]::SetAccessControl($Path, $security)
    [IO.File]::WriteAllText($Path, $Text, $Utf8)
}

function Read-Settings {
    if ([IO.File]::Exists($SettingsPath)) { [IO.File]::ReadAllText($SettingsPath) } else { '' }
}

function Install-Hook {
    # Refuses a file it cannot read before it asks anything.
    $null = Get-NewSettings (Read-Settings)

    $current = $null
    if ([IO.File]::Exists($ConfigPath)) {
        try { $current = [IO.File]::ReadAllText($ConfigPath) | ConvertFrom-Json } catch { }
    }
    $apiUrl = Read-Answer $(if ($current) { "CMS API address (Enter to keep $($current.apiUrl))" } else { 'CMS API address, such as http://localhost:5000' })
    if (-not $apiUrl) { $apiUrl = [string]$current.apiUrl }
    $apiUrl = $apiUrl.TrimEnd('/') -replace '/api$'
    $uri = $null
    if (-not [Uri]::TryCreate($apiUrl, 'Absolute', [ref]$uri) -or $uri.Scheme -notin 'http', 'https') {
        throw 'The address must start with http:// or https://. Nothing was changed.'
    }
    $key = Read-Answer -Secret $(if ($current) { 'Report key (Enter to keep the current one)' } else { 'Report key, from My Profile in the CMS' })
    if (-not $key) { $key = [string]$current.reportKey }
    if ($key -notmatch '^cmsrk_[A-Za-z0-9_-]+$') { throw 'That is not a report key: one starts with cmsrk_. Nothing was changed.' }

    $null = [IO.Directory]::CreateDirectory($HomeFolder)
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'report.ps1') $HookScript -Force
    Write-PrivateFile $ConfigPath (ConvertTo-Json ([ordered]@{ apiUrl = $apiUrl; reportKey = $key }))

    # Read again: Claude Code may have saved a setting while the questions were open.
    $oldSettings = Read-Settings
    $newSettings = Get-NewSettings $oldSettings
    if ($newSettings -cne $oldSettings) {
        $null = [IO.Directory]::CreateDirectory((Split-Path $SettingsPath))
        if ([IO.File]::Exists($SettingsPath)) {
            $backup = "$SettingsPath.$([DateTime]::Now.ToString('yyyyMMdd-HHmmssfff', [Globalization.CultureInfo]::InvariantCulture)).bak"
            [IO.File]::Copy($SettingsPath, $backup)
            Write-Output "Your settings before this change: $backup"
        }
        [IO.File]::WriteAllText($SettingsPath, $newSettings, $Utf8)
    }
    Write-Output "Installed. Claude Code sessions report their token usage to $apiUrl when they end."
    Write-Output "If usage does not arrive, see $(Join-Path $HomeFolder 'last-run.log')."
}

try { Install-Hook } catch { [Console]::Error.WriteLine("$($_.Exception.Message)"); exit 1 }
exit 0

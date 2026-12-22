<#
.SYNOPSIS
  Ralph - long-running AI agent loop for GitHub Copilot (Windows PowerShell port of ralph.sh).

.DESCRIPTION
  Repeatedly spawns a fresh GitHub Copilot CLI instance with scripts/ralph/prompt.md until every
  user story in prd.json has passes=true, or the iteration limit is reached.
  Works with Windows PowerShell 5.1 and PowerShell 7. No bash/jq needed.

.EXAMPLE
  .\scripts\ralph\ralph.ps1
  .\scripts\ralph\ralph.ps1 -MaxIterations 20 -Model claude-sonnet-5.5
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)][int]$MaxIterations = 10,
  [string]$Model,
  [string]$CopilotPath,
  [int]$PauseSeconds = 2
)

$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$PrdFile = Join-Path $ScriptDir 'prd.json'
$ProgressFile = Join-Path $ScriptDir 'progress.txt'
$ArchiveDir = Join-Path $ScriptDir 'archive'
$LastBranchFile = Join-Path $ScriptDir '.last-branch'
$PromptFile = Join-Path $ScriptDir 'prompt.md'

# Locate the Copilot CLI: explicit path > PATH > the CLI bundled with the Copilot desktop app.
function Find-Copilot {
  if ($CopilotPath) {
    if (Test-Path $CopilotPath) { return (Resolve-Path $CopilotPath).Path }
    throw "CopilotPath '$CopilotPath' not found."
  }
  $cmd = Get-Command copilot -ErrorAction SilentlyContinue | Where-Object { $_.CommandType -eq 'Application' } | Select-Object -First 1
  if ($cmd) { return $cmd.Source }
  $bundled = Join-Path $env:LOCALAPPDATA 'copilot-sdk\cli'
  if (Test-Path $bundled) {
    $exe = Get-ChildItem $bundled -Directory | Sort-Object { try { [version]($_.Name -replace '-.*$', '') } catch { [version]'0.0' } } -Descending |
      ForEach-Object { Join-Path $_.FullName 'copilot.exe' } | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($exe) { return $exe }
  }
  throw "Copilot CLI not found. Install it (winget install GitHub.Copilot) or pass -CopilotPath."
}

function Get-Prd {
  if (-not (Test-Path $PrdFile)) { return $null }
  try { Get-Content $PrdFile -Raw | ConvertFrom-Json } catch { $null }
}

function Initialize-Progress {
  Set-Content -Path $ProgressFile -Value @('# Ralph Progress Log', "Started: $(Get-Date)", '---') -Encoding UTF8
}

$Copilot = Find-Copilot

# Ralph needs git: it commits after every story and uses branches.
Push-Location $ScriptDir
try { $RepoRoot = (& git rev-parse --show-toplevel 2>$null) } catch { $RepoRoot = $null }
Pop-Location
if (-not $RepoRoot) { throw "Not inside a git repository. Run 'git init' in your project root first (and make an initial commit)." }
$RepoRoot = (Resolve-Path $RepoRoot).Path
if (-not (Test-Path $PrdFile)) { throw "prd.json not found at $PrdFile. Create it with the 'ralph' skill first." }
if (-not (Test-Path $PromptFile)) { throw "prompt.md not found at $PromptFile." }

# Archive previous run if the branch changed
$prd = Get-Prd
if ($prd -and (Test-Path $LastBranchFile)) {
  $current = [string]$prd.branchName
  $last = (Get-Content $LastBranchFile -Raw).Trim()
  if ($current -and $last -and $current -ne $last) {
    $folder = Join-Path $ArchiveDir ("{0}-{1}" -f (Get-Date -Format 'yyyy-MM-dd'), ($last -replace '^ralph/', '' -replace '[\\/:*?"<>|]', '-'))
    Write-Host "Archiving previous run: $last"
    New-Item -ItemType Directory -Force $folder | Out-Null
    Copy-Item $PrdFile $folder -Force
    if (Test-Path $ProgressFile) { Copy-Item $ProgressFile $folder -Force }
    Write-Host "   Archived to: $folder"
    Initialize-Progress
  }
}
if ($prd -and $prd.branchName) { Set-Content -Path $LastBranchFile -Value $prd.branchName -NoNewline }
if (-not (Test-Path $ProgressFile)) { Initialize-Progress }

$relPrompt = $PromptFile.Substring($RepoRoot.Length).TrimStart('\', '/') -replace '\\', '/'
$instruction = "You are running as one iteration of the Ralph autonomous loop. Read the file '$relPrompt' and follow its instructions exactly. Do not ask the user any questions."

$copilotArgs = @('-p', $instruction, '--allow-all', '--no-ask-user', '--no-color')
if ($Model) { $copilotArgs += @('--model', $Model) }

Write-Host "Starting Ralph - Copilot CLI: $Copilot - Max iterations: $MaxIterations"
Push-Location $RepoRoot
try {
  for ($i = 1; $i -le $MaxIterations; $i++) {
    Write-Host ""
    Write-Host "==============================================================="
    Write-Host "  Ralph Iteration $i of $MaxIterations (copilot)"
    Write-Host "==============================================================="

    $lines = New-Object System.Collections.Generic.List[string]
    $ErrorActionPreference = 'Continue'
    & $Copilot @copilotArgs 2>&1 | ForEach-Object {
      $line = if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { "$_" }
      Write-Host $line
      $lines.Add($line)
    }
    $ErrorActionPreference = 'Stop'
    $output = $lines -join "`n"

    # prd.json is the source of truth; the promise tag is a fallback.
    $prd = Get-Prd
    $allPass = $prd -and $prd.userStories -and -not ($prd.userStories | Where-Object { -not $_.passes })
    if ($allPass -or $output -match '(?m)^\s*<promise>COMPLETE</promise>\s*$') {
      Write-Host ""
      Write-Host "Ralph completed all tasks!"
      Write-Host "Completed at iteration $i of $MaxIterations"
      exit 0
    }

    Write-Host "Iteration $i complete. Continuing..."
    Start-Sleep -Seconds $PauseSeconds
  }
}
finally { Pop-Location }

Write-Host ""
Write-Host "Ralph reached max iterations ($MaxIterations) without completing all tasks."
Write-Host "Check $ProgressFile for status."
exit 1

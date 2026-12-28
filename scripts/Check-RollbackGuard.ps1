# Rollback guard: run before releasing BBS reservation, installing, or ending a session.
# Exit 1 when work could be lost or an install would roll features back.
param([string]$Repo = (Split-Path $PSScriptRoot -Parent), [switch]$Fetch)
Set-Location $Repo
$bad = @()
if ($Fetch) { git fetch -q origin 2>$null }
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
$dirty = @(git status --short).Count
if ($dirty -gt 0) { $bad += "$dirty uncommitted/untracked files - commit them (they are lost on reset/checkout/overwrite)" }
$up = "origin/$branch"
if (git rev-parse --verify -q $up) {
  $ahead = [int](git rev-list --count "$up..HEAD")
  $behind = [int](git rev-list --count "HEAD..$up")
  if ($ahead -gt 0 -and $behind -gt 0) { $bad += "DIVERGED from $up (ahead $ahead / behind $behind) - merge before building or releasing; each side lacks the other's features" }
  elseif ($ahead -gt 0) { $bad += "$ahead unpushed commits - release/update builds come from $up and will NOT contain them" }
  elseif ($behind -gt 0) { $bad += "behind $up by $behind commits - pull first or you will overwrite newer work" }
}
if ($bad.Count) { $bad | ForEach-Object { Write-Warning $_ }; exit 1 }
Write-Host "Rollback guard OK: clean, in sync with $up"

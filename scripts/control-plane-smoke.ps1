$ErrorActionPreference = "Stop"
$runtimeRoot = Join-Path $env:TEMP "hytrax-gtm-control-plane"
New-Item -ItemType Directory -Force -Path $runtimeRoot | Out-Null
$pnpmPath = (Get-Command pnpm.cmd).Source
$apiOut = Join-Path $runtimeRoot "api.out.log"
$apiErr = Join-Path $runtimeRoot "api.err.log"
$api = Start-Process -WindowStyle Hidden -PassThru -FilePath $pnpmPath -ArgumentList "--filter", "@hytrax/api", "dev" -WorkingDirectory (Get-Location).Path -RedirectStandardOutput $apiOut -RedirectStandardError $apiErr
try {
  $ready = $false
  for ($attempt = 0; $attempt -lt 45; $attempt += 1) {
    Start-Sleep -Seconds 1
    try {
      $health = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:8787/health" -TimeoutSec 2
      if ($health.StatusCode -eq 200) { $ready = $true; break }
    } catch {
      # Continue while Wrangler compiles.
    }
  }
  if (-not $ready) { throw "Local API did not become ready." }

  $dashboard = Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/dashboard" -TimeoutSec 30
  $missionBody = '{"name":"Verify mission","targetUrl":"https://rehai.rarestar.studio","goal":"prepare grounded drafts"}'
  $mission = Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/runs/gtm" -Method Post -ContentType "application/json" -Body $missionBody -TimeoutSec 30
  $approvalId = $mission.data.approval.id
  $decisionBody = '{"decision":"approve","note":"verification"}'
  $decision = Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/approvals/$approvalId/decision" -Method Post -ContentType "application/json" -Body $decisionBody -TimeoutSec 30

  [pscustomobject]@{
    DashboardOk = $dashboard.ok
    AutonomyMode = $dashboard.data.autonomyMode
    SeededApprovals = $dashboard.data.approvals.Count
    MissionStatus = $mission.data.run.status
    DecisionStatus = $decision.data.approval.status
    RunStatusAfterApproval = $decision.data.run.status
  } | Format-List
} finally {
  if ($api -and -not $api.HasExited) { & taskkill.exe /PID $api.Id /T /F | Out-Null }
}

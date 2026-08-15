$ErrorActionPreference = "Stop"
$workspacePath = (Get-Location).Path
$env:XDG_CONFIG_HOME = Join-Path $workspacePath ".xdg-config"
$env:XDG_DATA_HOME = Join-Path $workspacePath ".xdg-data"
New-Item -ItemType Directory -Force -Path $env:XDG_CONFIG_HOME, $env:XDG_DATA_HOME | Out-Null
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
  $providerConfigBody = '{"providerAccountRef":"smoke-account","secretRef":"vault://hytrax/smoke/exa","capabilities":["site_read"]}'
  $providerConfig = Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/connectors/exa/configure" -Method Post -ContentType "application/json" -Body $providerConfigBody -TimeoutSec 30
  if ($providerConfig.data.secretStored -ne $false) { throw "Connector setup persisted a secret value." }
  $providerHealth = Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/connectors/exa/health" -Method Post -TimeoutSec 30
  if ($providerHealth.data.status -eq "connected") { throw "Unimplemented provider adapter reported connected." }
  $missionBody = '{"name":"Verify mission","targetUrl":"https://rehai.rarestar.studio","goal":"prepare grounded drafts"}'
  $mission = Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/runs/gtm" -Method Post -ContentType "application/json" -Body $missionBody -TimeoutSec 30
  $approvalId = $null
  for ($attempt = 0; $attempt -lt 45; $attempt += 1) {
    Start-Sleep -Seconds 2
    $current = Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/dashboard" -TimeoutSec 30
    $run = @($current.data.runs | Where-Object { $_.id -eq $mission.data.run.id } | Select-Object -First 1)
    $approval = @($current.data.approvals | Where-Object { $run.Count -gt 0 -and $_.id -eq $run[0].approvalId -and $_.status -eq "pending" } | Select-Object -First 1)
    if ($approval.Count -gt 0) {
      $approvalId = $approval[0].id
      break
    }
  }
  if (-not $approvalId) { throw "Workflow did not produce a pending approval packet within 90 seconds." }
  $decisionBody = '{"decision":"approve","note":"verification"}'
  $decision = Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/approvals/$approvalId/decision" -Method Post -ContentType "application/json" -Body $decisionBody -TimeoutSec 30

  [pscustomobject]@{
    DashboardOk = $dashboard.ok
    AutonomyMode = $dashboard.data.autonomyMode
    ProviderSetupStatus = $providerConfig.data.status
    ProviderHealthStatus = $providerHealth.data.status
    SeededApprovals = $dashboard.data.approvals.Count
    MissionStatus = $mission.data.run.status
    DecisionStatus = $decision.data.approval.status
    RunStatusAfterApproval = $decision.data.run.status
  } | Format-List
} finally {
  if ($api -and -not $api.HasExited) { & taskkill.exe /PID $api.Id /T /F 2>$null | Out-Null }
}

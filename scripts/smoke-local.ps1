$ErrorActionPreference = "Stop"

$runtimeRoot = Join-Path $env:TEMP "hytrax-gtm-runtime"
New-Item -ItemType Directory -Force -Path $runtimeRoot | Out-Null
$apiOut = Join-Path $runtimeRoot "api.out.log"
$apiErr = Join-Path $runtimeRoot "api.err.log"
$pnpmPath = (Get-Command pnpm.cmd).Source
$apiProcess = Start-Process -WindowStyle Hidden -PassThru -FilePath $pnpmPath -ArgumentList "--filter", "@hytrax/api", "dev" -WorkingDirectory (Get-Location).Path -RedirectStandardOutput $apiOut -RedirectStandardError $apiErr

try {
  $ready = $false
  for ($attempt = 0; $attempt -lt 45; $attempt += 1) {
    Start-Sleep -Seconds 1
    try {
      $health = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:8787/health" -TimeoutSec 2
      if ($health.StatusCode -eq 200) {
        $ready = $true
        Write-Output "health: $($health.Content)"
        break
      }
    } catch {
      # The Worker may still be compiling.
    }
  }

  if (-not $ready) {
    Write-Output "API did not become ready. Logs:"
    Get-Content $apiOut -ErrorAction SilentlyContinue
    Get-Content $apiErr -ErrorAction SilentlyContinue
    throw "API not ready"
  }

  $payload = @{ url = "https://example.com"; maxPages = 1 } | ConvertTo-Json
  $result = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:8787/v1/intelligence" -Method Post -ContentType "application/json" -Body $payload -TimeoutSec 30
  Write-Output "intelligence: $($result.Content)"
  $run = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:8787/v1/runs/site-intelligence" -Method Post -ContentType "application/json" -Body $payload -TimeoutSec 30
  Write-Output "workflow: $($run.Content)"
} finally {
  if ($apiProcess -and -not $apiProcess.HasExited) {
    & taskkill.exe /PID $apiProcess.Id /T /F | Out-Null
  }
}

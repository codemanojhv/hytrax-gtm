$ErrorActionPreference = "Stop"
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:8787"
$runtimeRoot = Join-Path $env:TEMP "hytrax-gtm-runtime"
New-Item -ItemType Directory -Force -Path $runtimeRoot | Out-Null
$pnpmPath = (Get-Command pnpm.cmd).Source
$apiOut = Join-Path $runtimeRoot "browser-api.out.log"
$apiErr = Join-Path $runtimeRoot "browser-api.err.log"
$webOut = Join-Path $runtimeRoot "browser-web.out.log"
$webErr = Join-Path $runtimeRoot "browser-web.err.log"
$api = Start-Process -WindowStyle Hidden -PassThru -FilePath $pnpmPath -ArgumentList "--filter", "@hytrax/api", "dev" -WorkingDirectory (Get-Location).Path -RedirectStandardOutput $apiOut -RedirectStandardError $apiErr
$web = Start-Process -WindowStyle Hidden -PassThru -FilePath $pnpmPath -ArgumentList "--filter", "@hytrax/web", "dev" -WorkingDirectory (Get-Location).Path -RedirectStandardOutput $webOut -RedirectStandardError $webErr

try {
  foreach ($port in @(8787, 3000)) {
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt += 1) {
      Start-Sleep -Seconds 1
      try {
        $path = if ($port -eq 8787) { "/health" } else { "/" }
        $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$port$path" -TimeoutSec 2
        if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) { $ready = $true; break }
      } catch {
        # Continue while the server compiles.
      }
    }
    if (-not $ready) { throw "Port $port did not become ready" }
  }
  python scripts/browser-smoke.py
} finally {
  if ($api -and -not $api.HasExited) { & taskkill.exe /PID $api.Id /T /F | Out-Null }
  if ($web -and -not $web.HasExited) { & taskkill.exe /PID $web.Id /T /F | Out-Null }
}

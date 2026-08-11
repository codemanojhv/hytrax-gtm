$ErrorActionPreference = "Stop"

$runtimeRoot = Join-Path $env:TEMP "hytrax-gtm-runtime"
New-Item -ItemType Directory -Force -Path $runtimeRoot | Out-Null
$webOut = Join-Path $runtimeRoot "web.out.log"
$webErr = Join-Path $runtimeRoot "web.err.log"
$pnpmPath = (Get-Command pnpm.cmd).Source
$webProcess = Start-Process -WindowStyle Hidden -PassThru -FilePath $pnpmPath -ArgumentList "--filter", "@hytrax/web", "dev" -WorkingDirectory (Get-Location).Path -RedirectStandardOutput $webOut -RedirectStandardError $webErr

try {
  $ready = $false
  for ($attempt = 0; $attempt -lt 45; $attempt += 1) {
    Start-Sleep -Seconds 1
    try {
      $page = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:3000/" -TimeoutSec 2
      if ($page.StatusCode -eq 200) {
        $ready = $true
        if ($page.Content -notmatch "HYTRAX") { throw "Expected Hytrax page marker was missing" }
        Write-Output "web: HTTP $($page.StatusCode), Hytrax marker present"
        break
      }
    } catch {
      # Next may still be compiling.
    }
  }

  if (-not $ready) {
    Get-Content $webOut -ErrorAction SilentlyContinue
    Get-Content $webErr -ErrorAction SilentlyContinue
    throw "Web app not ready"
  }
} finally {
  if ($webProcess -and -not $webProcess.HasExited) {
    & taskkill.exe /PID $webProcess.Id /T /F | Out-Null
  }
}

# Runs the Bujhchi worker pipeline against the hosted Supabase, in a loop.
#
# Prereq: apps/worker/.env must have SUPABASE_SERVICE_ROLE_KEY filled in
#   (Supabase dashboard -> Project Settings -> API Keys -> service_role secret).
#
# Usage (from D:\bujhchi):  ./scripts/run-workers.ps1
# Stop with Ctrl+C.
#
# Each cycle runs the three classroom-loop workers once:
#   processing  -> picks up closed deliveries, enqueues grading jobs
#   grading     -> grades each answer (fake grading by default), releases results
#   notification-> sends result-ready / held notifications
# The DB's pg_cron auto-closes deliveries past their deadline every minute, so
# you only need a delivery's deadline to pass for this loop to grade it.

$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

$envFile = "apps/worker/.env"
if (-not (Test-Path $envFile)) { Write-Error "Missing $envFile"; exit 1 }
if ((Get-Content $envFile -Raw) -match "PASTE_SERVICE_ROLE_KEY_HERE") {
  Write-Error "Fill SUPABASE_SERVICE_ROLE_KEY in $envFile before running."; exit 1
}

$workers = @("processing-worker", "grading-worker", "notification-worker")

Write-Host "Bujhchi worker pipeline started (Ctrl+C to stop)." -ForegroundColor Cyan
while ($true) {
  foreach ($w in $workers) {
    $ts = Get-Date -Format "HH:mm:ss"
    Write-Host "[$ts] $w" -ForegroundColor DarkGray
    npx tsx --env-file=$envFile "apps/worker/src/$w/run-once.ts"
  }
  Start-Sleep -Seconds 20
}

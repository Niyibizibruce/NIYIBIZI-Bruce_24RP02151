# Start all 3 local services for the FYP Management System (Windows PowerShell)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting Python AI Similarity Service on http://127.0.0.1:8001 ..." -ForegroundColor Green
$ai = Start-Process -FilePath "python" -ArgumentList "app.py" -WorkingDirectory "$root\ai-service" -PassThru

Write-Host "Starting Node.js Backend API on http://127.0.0.1:4000 ..." -ForegroundColor Green
$api = Start-Process -FilePath "node" -ArgumentList "server.js" -WorkingDirectory "$root\backend" -PassThru

Write-Host "Starting React Frontend on http://localhost:5173 ..." -ForegroundColor Green
$web = Start-Process -FilePath "npm.cmd" -ArgumentList "run", "dev" -WorkingDirectory "$root\frontend" -PassThru

Write-Host "`nAll services started! Press Enter to stop all processes..." -ForegroundColor Cyan
Read-Host | Out-Null

Stop-Process -Id $web.Id, $api.Id, $ai.Id -Force -ErrorAction SilentlyContinue
Write-Host "Stopped all FYP Management System services."

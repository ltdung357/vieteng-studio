param(
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Test-Path "$PSScriptRoot\node_modules")) {
  Write-Host "Dang cai dat thu vien Node.js..." -ForegroundColor Cyan
  npm install
}

$lanIps = @(Get-NetIPConfiguration -ErrorAction SilentlyContinue |
  Where-Object { $_.IPv4Address -and $_.IPv4DefaultGateway } |
  Sort-Object { if ($_.InterfaceAlias -match 'Wi-Fi|WiFi|WLAN') { 0 } else { 1 } } |
  ForEach-Object { [PSCustomObject]@{ Alias = $_.InterfaceAlias; IP = $_.IPv4Address[0].IPAddress } })

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Green
Write-Host "  VietEng Studio WebApp (PWA + Multi-User + SRS)" -ForegroundColor Green
Write-Host "=====================================================" -ForegroundColor Green
Write-Host "  May tinh (Local):  http://localhost:$Port" -ForegroundColor Cyan
foreach ($item in $lanIps) {
  Write-Host "  Dien thoai ($($item.Alias)): http://$($item.IP):$Port" -ForegroundColor Yellow
}
if ($lanIps.Count -eq 0) {
  Write-Host "  Khong tim thay card mang co Default Gateway (Wi-Fi/LAN)." -ForegroundColor Red
}
Write-Host "  Nhan Ctrl+C de dung may chu." -ForegroundColor DarkGray
Write-Host "=====================================================" -ForegroundColor Green
Write-Host ""

$env:PORT = "$Port"
node "$PSScriptRoot\server.mjs"

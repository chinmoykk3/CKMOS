param(
  [string]$Container = "ckmos-postgres",
  [string]$DbUser = "ckmos",
  [string]$DbName = "ckmos",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$sqlDir = Join-Path $PSScriptRoot "..\..\apps\api\prisma\sql"
$files = Get-ChildItem -Path $sqlDir -Filter "*.sql" | Sort-Object Name

if (-not $files -or $files.Count -eq 0) {
  Write-Error "No SQL files found in $sqlDir"
  exit 1
}

Write-Host "CKMOS SQL supplements ($($files.Count) files):"
foreach ($file in $files) {
  if ($DryRun) {
    Write-Host "  [dry-run] $($file.Name)"
    continue
  }
  Write-Host "  Applying $($file.Name) ..."
  Get-Content $file.FullName -Raw | docker exec -i $Container psql -v ON_ERROR_STOP=1 -U $DbUser -d $DbName
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed applying $($file.Name) (exit $LASTEXITCODE)"
    exit $LASTEXITCODE
  }
}

if (-not $DryRun) {
  Write-Host "PASS: All $($files.Count) SQL supplements applied cleanly to $DbName."
}

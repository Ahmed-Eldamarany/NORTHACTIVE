<#
.SYNOPSIS
  NORTHACTIVE — PostgreSQL Backup Script (Windows PowerShell)
.EXAMPLE
  .\scripts\backup-db.ps1
  .\scripts\backup-db.ps1 -ContainerName northactive-postgres -RetentionDays 14
#>
param(
  [string]$ContainerName = "northactive-postgres",
  [string]$DbUser = $(if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { "postgres" }),
  [string]$DbName = $(if ($env:POSTGRES_DB) { $env:POSTGRES_DB } else { "northactive_dev" }),
  [string]$BackupDir = ".\backups",
  [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupDir)) {
  New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$backupFile = Join-Path $BackupDir "${DbName}_${timestamp}.sql"

Write-Host "[backup] Dumping $DbName from container $ContainerName..."
docker exec $ContainerName pg_dump -U $DbUser -d $DbName --no-owner --no-acl | Out-File -FilePath $backupFile -Encoding utf8

if ($LASTEXITCODE -ne 0) {
  throw "pg_dump failed with exit code $LASTEXITCODE"
}

Write-Host "[backup] Saved: $backupFile"

$cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupDir -Filter "${DbName}_*.sql" |
  Where-Object { $_.LastWriteTime -lt $cutoff } |
  Remove-Item -Force

Write-Host "[backup] Pruned backups older than $RetentionDays days."

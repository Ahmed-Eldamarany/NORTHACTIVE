#!/usr/bin/env bash
set -euo pipefail

# NORTHACTIVE — PostgreSQL Backup Script (Linux / VPS)
# Usage: ./scripts/backup-db.sh [container_name] [retention_days]

CONTAINER_NAME="${1:-northactive-postgres}"
RETENTION_DAYS="${2:-14}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_USER="${POSTGRES_USER:-postgres}"
DB_NAME="${POSTGRES_DB:-northactive_dev}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"

echo "[backup] Dumping ${DB_NAME} from container ${CONTAINER_NAME}..."
docker exec "${CONTAINER_NAME}" pg_dump -U "${DB_USER}" -d "${DB_NAME}" --no-owner --no-acl | gzip > "${BACKUP_FILE}"

echo "[backup] Saved: ${BACKUP_FILE}"

# Prune old backups
find "${BACKUP_DIR}" -type f -name "${DB_NAME}_*.sql.gz" -mtime +"${RETENTION_DAYS}" -delete
echo "[backup] Pruned backups older than ${RETENTION_DAYS} days."

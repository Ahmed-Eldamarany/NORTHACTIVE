# Local Infrastructure Management

This directory contains configuration and operational scripts for managing local backing services via Docker Compose.

## Services Included

1. **PostgreSQL 16**: Primary relational database store
   - Port: `5432` (bound to `127.0.0.1`)
   - Default Database: `northactive_dev`
2. **Redis 7**: In-memory cache and BullMQ job queue broker
   - Port: `6379` (bound to `127.0.0.1`)
3. **MinIO**: S3-compatible local object storage
   - S3 API Port: `9000`
   - Console UI Port: `9001` (accessible at `http://localhost:9001`)

## Commands

```bash
# Start all infrastructure in the background
docker compose up -d

# Check service status and health checks
docker compose ps

# View logs
docker compose logs -f [postgres|redis|minio]

# Stop all infrastructure
docker compose down

# Stop and wipe persistent development volumes
docker compose down -v
```

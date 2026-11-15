# Development Setup & Operations Guide

## Prerequisites

- **Node.js**: `v20.x` or higher (verified on `v26.x`)
- **npm**: `v10.x` or higher
- **Git**: `v2.x` or higher
- **Docker & Docker Compose**: (Optional for local backing services)

## Monorepo Port Allocations

| Service       | Target Port | Protocol | Description                                        |
| :------------ | :---------- | :------- | :------------------------------------------------- |
| `apps/web`    | `2020`      | HTTP     | React + Vite frontend development server           |
| `apps/api`    | `5050`      | HTTP     | Express REST API server                            |
| PostgreSQL    | `5432`      | TCP      | Local development database (127.0.0.1)             |
| Redis         | `6379`      | TCP      | Local development cache & queue broker (127.0.0.1) |
| MinIO S3 API  | `9000`      | HTTP     | Local S3 API compatible storage                    |
| MinIO Console | `9001`      | HTTP     | Local storage administrative web UI                |

## Quick Start

1. **Clone & Enter Repository**:

   ```bash
   cd northactive
   ```

2. **Setup Environment**:

   ```bash
   cp .env.example .env
   ```

3. **Install Dependencies**:

   ```bash
   npm install
   ```

4. **Start Docker Backing Services** (requires Docker):

   ```bash
   docker compose up -d
   ```

5. **Start Development Services**:
   ```bash
   # Run all apps concurrently (Web, API, Worker):
   npm run dev

   # Or run individually:
   npm run dev:web     # Frontend on http://localhost:2020
   npm run dev:api     # Backend API on http://localhost:5050
   npm run dev:worker  # Background worker
   ```

## Health Verification

```bash
# Process Liveness:
curl http://localhost:5050/health/live

# Dependency Readiness:
curl http://localhost:5050/health/ready

# Versioned API:
curl http://localhost:5050/api/v1
```

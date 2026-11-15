# NORTHACTIVE Architecture Overview

## System Identity

**NORTHACTIVE — Business Operations & Data Intelligence OS**

## Architectural Paradigm: Modular Monolith

NORTHACTIVE is structured as a modular monolith within a monorepo workspace. This provides clear domain boundaries and code colocation while avoiding the operational complexity and network latency overhead of premature microservices.

```
┌─────────────────────────────────────────────────────────────────┐
│                      NORTHACTIVE MONOREPO                       │
├─────────────────┬───────────────────────────────┬───────────────┤
│    apps/web     │           apps/api            │  apps/worker  │
│  (React + Vite) │       (Node.js + Express)     │(Node.js+BullMQ│
│   Port: 2020    │           Port: 5050          │   Queue Jobs  │
└────────┬────────┴───────────────┬───────────────┴───────┬───────┘
         │                        │                       │
         └───────────────┐        │        ┌──────────────┘
                         ▼        ▼        ▼
                   ┌─────────────────────────────┐
                   │       packages/shared       │
                   │ (Schemas, Errors, Constants)│
                   └─────────────────────────────┘
                                  │
         ┌────────────────────────┴───────────────────────┐
         ▼                                                ▼
┌──────────────────┐                            ┌───────────────────┐
│    PostgreSQL    │                            │       Redis       │
│  (Data Storage)  │                            │ (Job Queues/Cache)│
└──────────────────┘                            └───────────────────┘
```

## Workspaces Breakdown

### 1. `apps/web` (Client Tier)

- **Role**: Single Page Application (SPA) client interface.
- **Tech Stack**: React 18, Vite, Tailwind CSS, JavaScript (ESM + JSX).
- **Port**: `2020`.
- **Boundaries**: Strictly presents UI, validates client inputs using shared Zod schemas, communicates with the API tier via HTTP REST.

### 2. `apps/api` (Core Business & HTTP Tier)

- **Role**: RESTful API server.
- **Tech Stack**: Node.js, Express.js, Prisma ORM, Zod, JavaScript (ESM).
- **Port**: `5050`.
- **API Versioning**: Mounted under `/api/v1`.
- **Core Principles**:
  - Request ID tracing propagated across responses via `X-Request-Id`.
  - Centralized error handling using standardized error objects (`AppError`).
  - Strict input validation middleware powered by Zod.
  - Dedicated operational health check endpoints (`/health/live`, `/health/ready`).

### 3. `apps/worker` (Asynchronous Task Tier)

- **Role**: Background task and asynchronous job processor.
- **Tech Stack**: Node.js, BullMQ, Redis (ioredis), JavaScript (ESM).
- **Core Principles**:
  - Decoupled from HTTP request lifecycle.
  - Graceful shutdown handling (`SIGTERM`/`SIGINT`) with queue pause and drain.

### 4. `packages/shared` (Shared Foundations)

- **Role**: Cross-workspace library.
- **Contents**: Common Zod validation schemas, custom application error classes (`AppError`, `ValidationError`, `NotFoundError`), HTTP status codes, and constants.

## Database & ORM

- **Database Engine**: PostgreSQL 16.
- **ORM**: Prisma Client.
- **Schema Location**: `apps/api/prisma/schema.prisma`.

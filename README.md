# NORTHACTIVE

> **Business Operations & Data Intelligence OS**  
> Commercial SaaS platform engineered as a modular monolith.

---

## 1. Project Overview

NORTHACTIVE is a unified commercial operating system designed for business operations and data intelligence. The repository is architected as a clean, scalable JavaScript monorepo supporting web, API, worker, and shared libraries with explicit workspace boundaries.

## 2. Technology Stack

- **Runtime & Language**: Node.js (JavaScript ESM, strictly no TypeScript).
- **Frontend**: React 18 + Vite (configured for port `2020`).
- **Styling**: Tailwind CSS + Custom Design System tokens.
- **Backend**: Express.js REST API (configured for port `5050`).
- **API Architecture**: Versioned under `/api/v1` with centralized error handling and request tracing (`X-Request-Id`).
- **Validation**: Zod schema validation across HTTP and shared domains.
- **Database & ORM**: PostgreSQL 16 managed via Prisma ORM.
- **Background Jobs**: BullMQ backed by Redis 7.
- **Local Infrastructure**: Docker Compose (PostgreSQL, Redis, MinIO).

## 3. Repository Structure

```text
northactive/
├── apps/
│   ├── web/                     # React + Vite client (Port 2020)
│   │   ├── src/
│   │   │   ├── styles/globals.css
│   │   │   ├── App.jsx
│   │   │   └── main.jsx
│   │   ├── index.html
│   │   ├── tailwind.config.js
│   │   ├── postcss.config.js
│   │   └── vite.config.js
│   ├── api/                     # Express REST API (Port 5050)
│   │   ├── prisma/
│   │   │   └── schema.prisma    # PostgreSQL Prisma schema
│   │   ├── src/
│   │   │   ├── config/          # Environment & Database client
│   │   │   ├── middlewares/     # Error handler, Request ID, Zod validate
│   │   │   ├── modules/health/  # Liveness & readiness probes
│   │   │   ├── routes/          # Versioned API routes (/api/v1)
│   │   │   ├── app.js           # Express app factory
│   │   │   └── server.js        # Server listener & graceful shutdown
│   │   └── test/                # API & health automated tests
│   └── worker/                  # Background Worker Process
│       ├── src/
│       │   ├── config/          # Worker env & ioredis client
│       │   ├── queues/          # BullMQ queue & worker factory
│       │   └── index.js         # Worker bootstrap & graceful shutdown
│       └── test/                # Worker unit tests
├── packages/
│   └── shared/                  # Shared domain contracts & utilities
│       ├── src/
│       │   ├── constants/       # HTTP status codes & constants
│       │   ├── errors/          # AppError, ValidationError, NotFoundError
│       │   └── validation/      # Shared Zod schemas (pagination, UUID)
│       └── test/                # Shared package tests
├── infrastructure/
│   └── docker/                  # Backing service configurations
├── docs/                        # Architecture & setup documentation
├── scripts/                     # Operational verification scripts
├── .env.example                 # Documented environment template
├── .gitignore                   # Monorepo git exclusion rules
├── .prettierrc                  # Prettier formatting rules
├── eslint.config.js             # ESLint flat configuration
├── docker-compose.yml           # Local dev Docker services (Postgres, Redis, MinIO)
├── package.json                 # Monorepo workspaces & root scripts
└── README.md                    # Primary repository documentation
```

## 4. Prerequisites

- **Node.js**: `v20.x` or higher (verified on `v26.1.0`)
- **npm**: `v10.x` or higher (verified on `11.13.0`)
- **Git**: `v2.x` or higher
- **Docker & Docker Compose**: (Optional; required for containerized Postgres/Redis/MinIO)

## 5. Installation Instructions

1. **Clone the repository**:

   ```bash
   git clone <repository-url> northactive
   cd northactive
   ```

2. **Configure environment variables**:

   ```bash
   cp .env.example .env
   ```

3. **Install workspace dependencies**:
   ```bash
   npm install
   ```

## 6. Environment Configuration

All environment variables are declared in `.env.example`. The defaults are configured for local development:

| Variable            | Default Value                                                                 | Description                       |
| :------------------ | :---------------------------------------------------------------------------- | :-------------------------------- |
| `NODE_ENV`          | `development`                                                                 | Runtime environment mode          |
| `PORT`              | `5050`                                                                        | Express API listener port         |
| `VITE_PORT`         | `2020`                                                                        | Frontend Vite listener port       |
| `VITE_API_BASE_URL` | `http://localhost:5050/api/v1`                                                | API base URL for web client       |
| `DATABASE_URL`      | `postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public` | Prisma database connection string |
| `REDIS_URL`         | `redis://localhost:6379`                                                      | Redis connection URL              |
| `SESSION_SECRET`    | `northactive_dev_session_secret...`                                           | Session signing secret key        |
| `S3_ENDPOINT`       | `http://localhost:9000`                                                       | S3-compatible MinIO endpoint      |

## 7. How to Start Docker Services

To launch the local development backing services (PostgreSQL, Redis, MinIO):

```bash
# Start containers in detached mode
docker compose up -d

# Verify container health
docker compose ps

# View container logs
docker compose logs -f
```

To stop containers:

```bash
docker compose down
```

## 8. Development Commands

### Start All Services Concurrently

```bash
npm run dev
```

### Start Services Individually

- **Frontend** (`apps/web` on `http://localhost:2020`):
  ```bash
  npm run dev:web
  ```
- **Backend API** (`apps/api` on `http://localhost:5050`):
  ```bash
  npm run dev:api
  ```
- **Background Worker** (`apps/worker`):
  ```bash
  npm run dev:worker
  ```

## 9. Available Health & API Endpoints

| Endpoint               | Method | Purpose                     | Response Sample                                                    |
| :--------------------- | :----- | :-------------------------- | :----------------------------------------------------------------- |
| `/health/live`         | `GET`  | Process liveness check      | `{"status":"ok","uptimeSeconds":12,"service":"NORTHACTIVE"}`       |
| `/health/ready`        | `GET`  | Dependency readiness check  | `{"status":"ok","components":{"database":{"status":"connected"}}}` |
| `/api/v1`              | `GET`  | Versioned API root metadata | `{"name":"NORTHACTIVE API","version":"v1","status":"operational"}` |
| `/api/v1/health/live`  | `GET`  | Versioned liveness check    | `{"status":"ok",...}`                                              |
| `/api/v1/health/ready` | `GET`  | Versioned readiness check   | `{"status":"ok",...}`                                              |

## 10. Code Quality & Testing

```bash
# Run lint checks across monorepo
npm run lint

# Check formatting
npm run format:check

# Validate Prisma schema
npm run prisma:validate

# Execute test suite
npm test
```

---

## 11. Author

**Ahmed ElDamarany**  
GitHub: [https://github.com/Ahmed-Eldamarany](https://github.com/Ahmed-Eldamarany)

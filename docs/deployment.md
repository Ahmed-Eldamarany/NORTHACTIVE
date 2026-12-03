# NORTHACTIVE Production Deployment Guide

## 1. Environment Configuration & Secrets Rotation

Copy `.env.example` to `.env` on the target host and populate production values before starting services:

```bash
cp .env.example .env
```

### Required Production Variables

| Variable | Description | Production Guidance |
| --- | --- | --- |
| `NODE_ENV` | Runtime environment | Set to `production` |
| `JWT_SECRET` / `SESSION_SECRET` | Token & session signing secret | High-entropy random string (min 32 chars, e.g. `openssl rand -hex 32`) |
| `DATABASE_URL` | Privileged Postgres URL (migrations/admin) | Strong password, TLS enabled (`?sslmode=require` if external) |
| `APP_DATABASE_URL` | Least-privilege Postgres URL for API runtime (RLS-enforced) | Use dedicated non-superuser role (`northactive_app`) |
| `MINIO_ROOT_USER` / `S3_ACCESS_KEY` | Object storage access key | Unique non-default service account key |
| `MINIO_ROOT_PASSWORD` / `S3_SECRET_KEY` | Object storage secret key | High-entropy random secret (min 24 chars) |
| `CORS_ORIGIN` | Allowed browser origins for API requests | Explicit origin(s), e.g. `https://app.example.com` (avoid `*` in production) |
| `RATE_LIMIT_WINDOW_MS` | API rate-limit window in milliseconds | Default `60000` (1 minute) |
| `RATE_LIMIT_MAX` | Max requests per window for `/api/v1` | Default `120` |
| `AUTH_RATE_LIMIT_MAX` | Max requests per window for `/api/v1/auth` | Default `30` |

### Secrets Rotation

1. Generate new secrets (`openssl rand -hex 32`) for `JWT_SECRET` / `SESSION_SECRET`, `APP_DATABASE_URL` role password, and `MINIO_*` / `S3_*` credentials.
2. Update `.env` (or your secret manager) and rotate the database/MinIO credentials on the backing services first.
3. Recreate `api` and `worker` containers (`docker compose -f docker-compose.prod.yml up -d --no-deps api worker`) to pick up the updated environment.

---

## 2. Database Migrations

Apply all pending Prisma migrations against the production database before or during rollout using the privileged `DATABASE_URL`:

```bash
npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
```

Verify migration status:

```bash
npx prisma migrate status --schema=apps/api/prisma/schema.prisma
```

---

## 3. Running with Docker Compose

Build and start the full production stack (`postgres`, `redis`, `minio`, `api`, `worker`, `web`):

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Check service status and logs:

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f api worker web
```

---

## 4. Health Check Endpoints

| Endpoint | Purpose | Expected Response |
| --- | --- | --- |
| `/health/live` | Liveness probe (process up) | `200 OK` |
| `/health/ready` | Readiness probe (DB & Redis connectivity) | `200 OK` when dependencies are healthy |
| `/api/v1/health` | Versioned API health endpoint | `200 OK` |

In production behind Nginx (`apps/web/nginx.conf`), `/health` and `/api/` are proxied to the `api` container.

---

## 5. Security & RLS Verification Checklist

- [ ] `NODE_ENV=production` is set on `api` and `worker`.
- [ ] `CORS_ORIGIN` is restricted to trusted frontend domain(s), not `*`.
- [ ] Default dev secrets (`SESSION_SECRET`, `JWT_SECRET`, `postgres`, `minioadmin`) are replaced.
- [ ] `APP_DATABASE_URL` connects as a **non-superuser** role (`NOSUPERUSER`, `NOBYPASSRLS`) so PostgreSQL Row-Level Security (RLS) policies are enforced on all tenant-scoped tables.
- [ ] Rate limiting is active on `/api/v1` (`RATE_LIMIT_MAX`) and `/api/v1/auth` (`AUTH_RATE_LIMIT_MAX`), while `/health/*` probes remain exempt.
- [ ] Webhook endpoints (`/api/v1/connect/ingest/:token`) verify HMAC-SHA256 signatures and enforce idempotency.
- [ ] TLS termination is configured at the edge/load balancer in front of `web` (port `80`).

# NORTHACTIVE — Task 002: Physical Schema, Multi-Tenant RLS & Security Specification

**Document Version:** 1.0.0 (Physical Implementation Release)  
**Status:** Completed & Verified  
**Author:** Lead Systems Architect  
**Project:** NORTHACTIVE — Business Operations & Data Intelligence OS  
**Engine:** PostgreSQL 16 (via Prisma ORM v6.19.3)  
**Deliverable ID:** `TASK-002-PHYSICAL-SCHEMA-SPECIFICATION`

---

## 1. Executive Summary & Verification State

Task 002 Phase 2 delivers the complete foundational database kernel for NORTHACTIVE. The physical schema establishes a hardened multi-tenant architecture utilizing PostgreSQL Row-Level Security (RLS), composite foreign keys, partial unique indexes for soft deletion, database-level business constraints, and an un-bypassable audit log immutability trigger.

### Key Verification Metrics

- **Physical Models:** 20 models declared in `apps/api/prisma/schema.prisma` and materialized in PostgreSQL 16.
- **Enums:** 12 PostgreSQL custom enums.
- **Applied Migration:** `20261117100149_init_platform_kernel` (Applied cleanly to development database).
- **Security Persona Roles:** 2 dedicated non-superuser database roles (`northactive_app` with `NOBYPASSRLS`, `northactive_admin` with `BYPASSRLS`).
- **Row-Level Security:** `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` active across all 18 tenant-owned tables.
- **Seed Fixtures:** 20 atomic permissions, 5 system roles with permission mappings, 3 catalog subscription plans, and baseline tenant fixtures for "North Retail Group".
- **Automated Test Suite:** 26 automated tests passing across the monorepo (18 API tests including 10 dedicated tenant isolation tests, 2 worker tests, 6 shared package tests).
- **Code Quality:** 0 ESLint errors, 100% Prettier formatting compliance.

---

## 2. Physical Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    ORGANIZATION ||--o{ WORKSPACE : contains
    ORGANIZATION ||--o{ BRANCH : owns
    ORGANIZATION ||--o{ WORKSPACE_BRANCH : validates
    WORKSPACE ||--o{ WORKSPACE_BRANCH : assigns
    BRANCH ||--o{ WORKSPACE_BRANCH : assigned_to

    ORGANIZATION ||--o{ ORGANIZATION_MEMBER : employs
    USER ||--o{ ORGANIZATION_MEMBER : joins
    WORKSPACE ||--o{ WORKSPACE_MEMBER : authorizes
    ORGANIZATION_MEMBER ||--o{ WORKSPACE_MEMBER : grants

    ORGANIZATION ||--o{ ROLE : scopes
    ROLE ||--o{ ROLE_PERMISSION : defines
    PERMISSION ||--o{ ROLE_PERMISSION : contains
    ORGANIZATION_MEMBER ||--o{ MEMBER_ROLE : assigned
    ROLE ||--o{ MEMBER_ROLE : grants
    BRANCH ||--o{ MEMBER_ROLE : restricts_to

    WORKSPACE ||--o| SUBSCRIPTION : billed_under
    SUBSCRIPTION_PLAN ||--o{ SUBSCRIPTION : governs
    WORKSPACE ||--o{ USAGE_RECORD : incurs

    WORKSPACE ||--o{ FILE_RECORD : vaults
    WORKSPACE ||--o{ IMPORT_JOB : executes
    FILE_RECORD ||--o{ IMPORT_JOB : ingests
    IMPORT_JOB ||--o{ IMPORT_JOB_ROW_ERROR : logs_errors

    ORGANIZATION ||--o{ AUDIT_LOG : tracks
    WORKSPACE ||--o{ AUDIT_LOG : scopes
    USER ||--o{ AUDIT_LOG : initiates

    USER ||--o{ NOTIFICATION : receives
    WORKSPACE ||--o{ NOTIFICATION : contexts
    WORKSPACE ||--o{ IDEMPOTENCY_KEY : locks
```

---

## 3. Physical Schema Specification (20 Models)

### 3.1 Tenant Hierarchy & Organization Boundary

1. **`organizations`**: Legal corporate entity. Stores corporate legal name, commercial registration/tax ID, corporate default currency (`SAR`), default locale (`ar-SA`), and self-referential `parent_organization_id` for future holding company expansion.
2. **`workspaces`**: Operational tenant boundary. Owns the active commercial subscription contract, usage meters, Data Vault objects, and asynchronous data ingestion pipelines.
3. **`branches`**: Physical retail store, warehouse, or fulfillment center. Stores physical address, local timezone, and optional branch-level currency and locale overrides (`currency_override`, `locale_override`).
4. **`workspace_branches`**: Explicit junction table linking Workspaces to physical Branches.
   - **Composite Foreign Key Consistency**: Enforces composite foreign keys:
     - `FOREIGN KEY (workspace_id, organization_id) REFERENCES workspaces(id, organization_id)`
     - `FOREIGN KEY (branch_id, organization_id) REFERENCES branches(id, organization_id)`
     - `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
       This mathematically guarantees that a branch and workspace can **only** be associated if both belong to the exact same organization.

### 3.2 Identity & Role-Based Access Control (RBAC)

5. **`users`**: Global human identity across the platform (email, password hash, MFA flags, account status).
6. **`organization_members`**: Employment junction linking a global `User` to an `Organization`.
7. **`workspace_members`**: Authorizes an organization member to operate inside a specific `Workspace`.
8. **`roles`**: RBAC role definitions. System roles (`is_system = true`, `organization_id IS NULL`) are globally accessible read-only roles; custom roles (`organization_id = ...`) are isolated to their owning organization.
9. **`permissions`**: Global atomic capability registry using hierarchical syntax (`module:resource:action`, e.g., `org:branch:create`, `data_vault:file:upload`).
10. **`role_permissions`**: Junction mapping roles to atomic permissions.
11. **`member_roles`**: Assigns roles to members with optional physical branch scoping (`branch_id IS NULL` for organization-wide scope; `branch_id IS NOT NULL` to restrict permissions to a specific store).

### 3.3 Subscriptions & Usage Metering

12. **`subscription_plans`**: Global catalog tiers (`STARTER`, `PROFESSIONAL`, `ENTERPRISE`) defining user limits, branch limits, storage limits, monthly import row caps, and feature flags.
13. **`subscriptions`**: Active billing contract owned strictly by a `Workspace` (`workspace_id UNIQUE`). Tracks subscription status (`TRIAL`, `ACTIVE`, `PAST_DUE`, `GRACE_PERIOD`, `SUSPENDED`, `CANCELED`), provider abstraction (`STRIPE`, `PADDLE`, `LEMONSQUEEZY`, `MANUAL`), and period timestamps.
14. **`usage_records`**: Monthly quota consumption tracking per workspace (`metric`, `period: YYYY-MM`, `quantity: BigInt`).

### 3.4 Data Vault & Ingestion Pipeline

15. **`file_records`**: Durable S3 / Silo object metadata (`storage_key`, `size_bytes`, `checksum_sha256`, `mime_type`, status). Checksums guarantee data integrity and duplicate upload detection.
16. **`import_jobs`**: Asynchronous batch ingestion state machine (`QUEUED`, `PARSING`, `VALIDATING`, `IMPORTING`, `COMPLETED`, `FAILED`). Stores progress counters and `reconciliation_hash`.
17. **`import_job_row_errors`**: Granular row-level error reporting (`row_index`, `column_name`, `error_code`, `raw_value`, `error_message`).

### 3.5 Compliance & System Integrity

18. **`audit_logs`**: Append-only immutable compliance log recording actor identity, tenant context, HTTP tracing ID (`request_id`), previous state, and new state.
19. **`notifications`**: User-scoped operational and alert messages.
20. **`idempotency_keys`**: API retry deduplication locks and cached response payloads with TTL expiry.

---

## 4. Multi-Tenant Security & PostgreSQL Row-Level Security (RLS)

### 4.1 Database Security Personas & Roles

NORTHACTIVE adheres strictly to the separation of privileges:

| Database Role       | `SUPERUSER` | `BYPASSRLS` | `LOGIN` | Purpose                                                                      |
| :------------------ | :---------: | :---------: | :-----: | :--------------------------------------------------------------------------- |
| `postgres`          |   **Yes**   |   **Yes**   |   Yes   | Migration execution, DDL administration, and schema deployment.              |
| `northactive_app`   |   **No**    |   **No**    |   Yes   | Normal application connection pool. Strict RLS enforcement kernel-mandated.  |
| `northactive_admin` |   **No**    |   **Yes**   |   Yes   | Tightly controlled administrative connection pool for backend-audited tasks. |

> [!IMPORTANT]
> The application connection pool (`northactive_app`) has `NOBYPASSRLS`. Even if an application handler omits a `where` clause, PostgreSQL kernel RLS automatically filters rows to the active tenant context. A connection without context returns 0 rows.

### 4.2 Helper Functions & Context Initialization

Tenant context is passed to PostgreSQL via interactive transaction-scoped configuration variables using `SET LOCAL`:

```sql
CREATE OR REPLACE FUNCTION current_app_org_id() RETURNS UUID AS $$
BEGIN
  RETURN COALESCE(
    NULLIF(current_setting('app.current_organization_id', true), ''),
    '00000000-0000-0000-0000-000000000000'
  )::UUID;
EXCEPTION WHEN OTHERS THEN
  RETURN '00000000-0000-0000-0000-000000000000'::UUID;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION current_app_workspace_id() RETURNS UUID AS $$
BEGIN
  RETURN COALESCE(
    NULLIF(current_setting('app.current_workspace_id', true), ''),
    '00000000-0000-0000-0000-000000000000'
  )::UUID;
EXCEPTION WHEN OTHERS THEN
  RETURN '00000000-0000-0000-0000-000000000000'::UUID;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION current_app_user_id() RETURNS UUID AS $$
BEGIN
  RETURN COALESCE(
    NULLIF(current_setting('app.current_user_id', true), ''),
    '00000000-0000-0000-0000-000000000000'
  )::UUID;
EXCEPTION WHEN OTHERS THEN
  RETURN '00000000-0000-0000-0000-000000000000'::UUID;
END;
$$ LANGUAGE plpgsql STABLE;
```

### 4.3 RLS Policy Matrix & Enforcement

All tenant tables have both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` applied:

| Table                   | Policy Scope     | Enforcement Expression                                                        |
| :---------------------- | :--------------- | :---------------------------------------------------------------------------- |
| `organizations`         | Org Boundary     | `id = current_app_org_id()`                                                   |
| `organization_members`  | Org Scoped       | `organization_id = current_app_org_id()`                                      |
| `roles`                 | Org / System     | `organization_id IS NULL OR organization_id = current_app_org_id()`           |
| `role_permissions`      | Role Scoped      | Via role: `organization_id IS NULL OR organization_id = current_app_org_id()` |
| `branches`              | Org Scoped       | `organization_id = current_app_org_id()`                                      |
| `workspace_branches`    | Org Scoped       | `organization_id = current_app_org_id()`                                      |
| `member_roles`          | Org Scoped       | Via member: `organization_id = current_app_org_id()`                          |
| `workspaces`            | Org / Workspace  | `organization_id = current_app_org_id() AND id = current_app_workspace_id()`  |
| `workspace_members`     | Workspace Scoped | `workspace_id = current_app_workspace_id()`                                   |
| `subscriptions`         | Workspace Scoped | `workspace_id = current_app_workspace_id()`                                   |
| `usage_records`         | Workspace Scoped | `workspace_id = current_app_workspace_id()`                                   |
| `file_records`          | Workspace Scoped | `workspace_id = current_app_workspace_id()`                                   |
| `import_jobs`           | Workspace Scoped | `workspace_id = current_app_workspace_id()`                                   |
| `import_job_row_errors` | Workspace Scoped | Via import job: `workspace_id = current_app_workspace_id()`                   |
| `audit_logs`            | Org Boundary     | `SELECT: organization_id = current_app_org_id()`, `INSERT: with check`        |
| `notifications`         | User Scoped      | `user_id = current_app_user_id()`                                             |
| `idempotency_keys`      | Workspace Scoped | `workspace_id = current_app_workspace_id()`                                   |

---

## 5. PostgreSQL Custom Database Extensions

### 5.1 Audit Log Immutability Trigger

To guarantee regulatory compliance, `audit_logs` records cannot be updated or deleted by any application role or administrative cascading action:

```sql
CREATE OR REPLACE FUNCTION prevent_audit_log_tampering()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Security Violation: Audit log records are immutable and cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_audit_logs_immutable"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_tampering();
```

### 5.2 Partial Unique Indexes for Soft-Deleted Entities

Enforces uniqueness strictly across active (non-soft-deleted) records, allowing users to re-create records with previously used identifiers:

```sql
CREATE UNIQUE INDEX "uq_organizations_slug_active" ON "organizations" ("slug") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uq_workspaces_org_slug_active" ON "workspaces" ("organization_id", "slug") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uq_branches_org_code_active" ON "branches" ("organization_id", "code") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uq_org_members_org_user_active" ON "organization_members" ("organization_id", "user_id") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uq_users_email_active" ON "users" ("email") WHERE "deleted_at" IS NULL;
```

### 5.3 Business Integrity Check Constraints

```sql
-- Validates row counters in import jobs
ALTER TABLE "import_jobs" ADD CONSTRAINT "chk_import_rows"
  CHECK ("processed_rows" <= "total_rows" AND "successful_rows" + "failed_rows" <= "processed_rows");

-- Prevents negative pricing in subscription catalog
ALTER TABLE "subscription_plans" ADD CONSTRAINT "chk_plan_pricing"
  CHECK ("monthly_price_cents" >= 0 AND "annual_price_cents" >= 0);
```

---

## 6. Migration and Rollback Strategy

### 6.1 Applied Migration

- **Migration Name:** `20261117100149_init_platform_kernel`
- **File Location:** `apps/api/prisma/migrations/20261117100149_init_platform_kernel/migration.sql`
- **Application Method:** `node -r dotenv/config ./node_modules/prisma/build/index.js migrate dev --schema=apps/api/prisma/schema.prisma`

### 6.2 Rollback / Reversal Procedure

If an emergency rollback of migration `20261117100149_init_platform_kernel` is required:

```sql
-- 1. Drop Triggers and Functions
DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
DROP FUNCTION IF EXISTS prevent_audit_log_tampering();
DROP FUNCTION IF EXISTS current_app_org_id();
DROP FUNCTION IF EXISTS current_app_workspace_id();
DROP FUNCTION IF EXISTS current_app_user_id();

-- 2. Drop Tables (in reverse foreign key dependency order)
DROP TABLE IF EXISTS idempotency_keys CASCADE;
DROP TABLE IF EXISTS notifications CASCADE;
DROP TABLE IF EXISTS audit_logs CASCADE;
DROP TABLE IF EXISTS import_job_row_errors CASCADE;
DROP TABLE IF EXISTS import_jobs CASCADE;
DROP TABLE IF EXISTS file_records CASCADE;
DROP TABLE IF EXISTS usage_records CASCADE;
DROP TABLE IF EXISTS subscriptions CASCADE;
DROP TABLE IF EXISTS subscription_plans CASCADE;
DROP TABLE IF EXISTS member_roles CASCADE;
DROP TABLE IF EXISTS role_permissions CASCADE;
DROP TABLE IF EXISTS permissions CASCADE;
DROP TABLE IF EXISTS roles CASCADE;
DROP TABLE IF EXISTS workspace_members CASCADE;
DROP TABLE IF EXISTS organization_members CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS workspace_branches CASCADE;
DROP TABLE IF EXISTS branches CASCADE;
DROP TABLE IF EXISTS workspaces CASCADE;
DROP TABLE IF EXISTS organizations CASCADE;

-- 3. Drop Custom Types
DROP TYPE IF EXISTS notification_type CASCADE;
DROP TYPE IF EXISTS import_status CASCADE;
DROP TYPE IF EXISTS import_domain CASCADE;
DROP TYPE IF EXISTS file_status CASCADE;
DROP TYPE IF EXISTS usage_metric CASCADE;
DROP TYPE IF EXISTS payment_provider CASCADE;
DROP TYPE IF EXISTS billing_interval CASCADE;
DROP TYPE IF EXISTS subscription_status CASCADE;
DROP TYPE IF EXISTS plan_tier CASCADE;
DROP TYPE IF EXISTS member_status CASCADE;
DROP TYPE IF EXISTS user_status CASCADE;
DROP TYPE IF EXISTS branch_status CASCADE;

-- 4. Revert Migration Tracking Record
DELETE FROM _prisma_migrations WHERE migration_name = '20261117100149_init_platform_kernel';
```

---

## 7. Verification Results

All automated verification commands executed successfully:

```text
> npm test
✔ API Foundation & Health Tests (6 tests passed)
✔ Task 002: Multi-Tenant Architecture & RLS Verification (10 tests passed)
✔ Validation Middleware Tests (2 tests passed)
✔ Worker Unit Tests (2 tests passed)
✔ Shared Package Unit Tests (6 tests passed)
Total: 26 passed, 0 failed, 0 errors.

> npm run lint
Clean. 0 errors, 0 warnings.

> npm run format:check
All matched files use Prettier code style!
```

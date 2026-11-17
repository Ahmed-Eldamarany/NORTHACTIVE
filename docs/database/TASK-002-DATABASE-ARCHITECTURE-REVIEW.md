# NORTHACTIVE — Task 002: Phase 1 Database Architecture Review & Schema Planning

**Document Version:** 1.0.0  
**Status:** Under Architectural Review  
**Author:** Lead Systems Architect  
**Project:** NORTHACTIVE — Business Operations & Data Intelligence OS  
**Target Engine:** PostgreSQL 16 (via Prisma ORM v6)  
**Deliverable ID:** `TASK-002-DATABASE-ARCHITECTURE-REVIEW`

---

## 1. Documentation Discovery Results

An exhaustive audit of the project repository, workspace filesystem, and git history was conducted to locate the 13 foundational project documents specified in Task 002.

### 1.1 Document Discovery Inventory

| #      | Document Required                   | Discovered Path        | Version  | Status      | Notes                                                                              |
| :----- | :---------------------------------- | :--------------------- | :------- | :---------- | :--------------------------------------------------------------------------------- |
| **1**  | Product Blueprint                   | _Not Found_            | —        | **MISSING** | No formal Product Blueprint markdown or document in repo.                          |
| **2**  | PRD (Product Requirements Document) | _Not Found_            | —        | **MISSING** | Core business requirements inferred from Task briefings only.                      |
| **3**  | System Architecture                 | `docs/architecture.md` | `v0.1.0` | **FOUND**   | Establishes modular monolith, workspace tiers, and port matrix.                    |
| **4**  | Database Design & ERD               | _Not Found_            | —        | **MISSING** | No physical or logical ERD diagrams present.                                       |
| **5**  | Final Database Schema v2.0          | _Not Found_            | —        | **MISSING** | `apps/api/prisma/schema.prisma` currently has only datasource/generator.           |
| **6**  | Security Architecture               | _Not Found_            | —        | **MISSING** | Only transport security (Helmet, CORS) and request tracing exist in API code.      |
| **7**  | Final API Contract v2.0             | _Not Found_            | —        | **MISSING** | Health check endpoints & `/api/v1` root router documented in README.md.            |
| **8**  | Subscription & Entitlements Spec    | _Not Found_            | —        | **MISSING** | Commercial tier specifications are undefined.                                      |
| **9**  | Import & Data Processing Spec       | _Not Found_            | —        | **MISSING** | File ingestion workflows and queue semantics are undefined.                        |
| **10** | Analytics Metric Dictionary         | _Not Found_            | —        | **MISSING** | Data intelligence KPI formulas and aggregates are undefined.                       |
| **11** | AI Tool Architecture                | _Not Found_            | —        | **MISSING** | AI agent tool definitions and context schemas are undefined.                       |
| **12** | Testing Strategy                    | `README.md` (Partial)  | `v0.1.0` | **PARTIAL** | Basic test commands and node:test setup exist; no comprehensive strategy document. |
| **13** | Implementation Roadmap              | _Not Found_            | —        | **MISSING** | Overall multi-task progression sequence is not formally documented.                |

### 1.2 Gap Analysis & Strategy for Task 002

Because 10 of the 13 formal specification documents are missing, **we do not invent arbitrary business rules, unvetted pricing models, or final domain-specific schemas (e.g., specific POS cart structures or accounting tax trees)**.

Instead, Task 002 focuses strictly on architecting the **Foundational Multi-Tenant Platform Kernel**:

1. **Tenant Identity & Organization Hierarchy** (Organizations, Workspaces, Branches, Users, Memberships, Roles).
2. **Subscription & Entitlements Framework** (Plans, Subscriptions, Feature Toggles, Usage Metering).
3. **Operational Core & Data Infrastructure** (Data Vault / File Storage, Import Jobs, Audit Logs, Notifications).
4. **Architectural Extension Slots** designed specifically to accommodate future domain modules (Inventory, Sales, Purchasing, Finance, Analytics, and AI) without requiring structural breaking changes to the core tenant isolation model.

---

## 2. Architecture Assessment & Domain Modeling

### 2.1 Multi-Tenancy Paradigm: Single-Database, Shared-Schema with Row-Level Isolation

For NORTHACTIVE, a **Shared-Database, Shared-Schema** model backed by PostgreSQL 16 is selected over Database-per-Tenant or Schema-per-Tenant for the following reasons:

- **Operational Scalability**: Schema-per-tenant creates significant migration overhead and connection pool exhaustion when managing thousands of SME tenants.
- **Cross-Tenant Aggregation & Intelligence**: The platform identity centers on _Data Intelligence OS_. Benchmarking, machine learning models, and system-wide aggregations require unified querying capabilities.
- **Cost Efficiency**: Shared-schema allows efficient utilization of pooled PostgreSQL connections and Docker resources during early-stage commercial rollout.

### 2.2 Core Domain Breakdown

```mermaid
erDiagram
    ORGANIZATION ||--o{ WORKSPACE : contains
    ORGANIZATION ||--o{ BRANCH : operates
    ORGANIZATION ||--o{ ORGANIZATION_MEMBER : employs
    USER ||--o{ ORGANIZATION_MEMBER : joins
    ORGANIZATION_MEMBER ||--o{ MEMBER_ROLE : assigned
    ROLE ||--o{ MEMBER_ROLE : grants
    ROLE ||--o{ ROLE_PERMISSION : defines
    PERMISSION ||--o{ ROLE_PERMISSION : contains

    ORGANIZATION ||--o| SUBSCRIPTION : holds
    SUBSCRIPTION_PLAN ||--o{ SUBSCRIPTION : specifies
    ORGANIZATION ||--o{ USAGE_RECORD : tracks

    ORGANIZATION ||--o{ FILE_RECORD : stores
    ORGANIZATION ||--o{ IMPORT_JOB : executes
    FILE_RECORD ||--o{ IMPORT_JOB : provides

    ORGANIZATION ||--o{ AUDIT_LOG : logs
    USER ||--o{ AUDIT_LOG : triggers
    ORGANIZATION ||--o{ NOTIFICATION : receives
    USER ||--o{ NOTIFICATION : addressed_to
```

#### 1. Organization & Tenant Boundary

- `organizations`: The primary tenant boundary representing the paying legal entity or business account. All multi-tenant data is anchored to `organization_id`.
- `workspaces`: Optional logical operating partitions within an organization (e.g., "Wholesale Division" vs. "Retail Stores"). For SMEs, a default workspace is automatically provisioned upon signup.

#### 2. User Identity & Authentication

- `users`: Global identity record representing a physical human actor. An individual user registers once with an email address and can belong to multiple organizations without credential duplication.
- Authentication credentials (salted Argon2id or bcrypt password hash, reset tokens, email verification, MFA configuration) live on `users`.

#### 3. Organization Memberships & RBAC

- `organization_members`: Junction table establishing the user's employment or administrative relationship with a specific tenant organization.
- `roles` & `permissions`: Granular Role-Based Access Control. Standard system roles (`OWNER`, `ADMIN`, `MANAGER`, `OPERATOR`, `VIEWER`) are pre-seeded, with support for custom tenant-defined roles.
- `member_roles`: Associates members with roles. Can optionally scope permissions to specific workspaces or branches.

#### 4. Branch Management

- `branches`: Physical locations, warehouses, retail storefronts, or fulfillment centers.
- Features: Branch code, operating currency, tax identifier, timezone, physical address, and status.
- Designed to integrate seamlessly with future POS, inventory stock transfers, and store-level reporting.

#### 5. Subscription & Entitlements

- `subscription_plans`: Tier definitions (e.g., `STARTER`, `PROFESSIONAL`, `ENTERPRISE`) defining base quotas.
- `subscriptions`: Active billing status, renewal cycles, trial periods, and cancellation state.
- `entitlements`: Tenant-specific overrides and feature flags (e.g., `max_branches: 5`, `ai_insights_enabled: true`, `data_vault_gb: 50`).

#### 6. Data Vault & File Storage

- `file_records`: Tracks physical files stored in S3/Silo. Stores storage key, bucket, file size in bytes, original name, MIME type, and SHA-256 content checksum for deduplication and integrity.

#### 7. Import Jobs & Background Processing

- `import_jobs`: Asynchronous ingestion pipeline state machine (`PENDING`, `PARSING`, `VALIDATING`, `IMPORTING`, `COMPLETED`, `FAILED`, `CANCELLED`).
- Tracks progress metrics: `total_rows`, `processed_rows`, `successful_rows`, `failed_rows`, and structured error payloads in JSONB.

#### 8. Audit Logs & Compliance Trail

- `audit_logs`: Append-only immutable log capturing every state-altering administrative action.
- Stores `organization_id`, actor `user_id`, `action` (`CREATE`, `UPDATE`, `DELETE`, `LOGIN`, `EXPORT`), target `entity_type`, `entity_id`, client IP address, User-Agent, correlation `request_id`, and diff snapshots (`before_state`, `after_state`).

#### 9. Notifications

- `notifications`: User-facing and operational alert pipeline supporting read receipts, priority tiers (`INFO`, `WARNING`, `CRITICAL`), and deep-link resource targets.

#### 10. Usage Metering

- `usage_records`: Time-bucketed metrics capturing consumption against plan quotas (e.g., storage GB-hours, import rows processed, active branch counts, AI query counts).

---

## 3. Security & Data Integrity Review

### 3.1 Defense-in-Depth Tenant Isolation

A commercial B2B platform cannot rely solely on application-level query filtering (`where: { organizationId }`). A single omitted `where` clause in an API handler results in catastrophic cross-tenant data leakage.

NORTHACTIVE mandates a **Dual-Layer Isolation Strategy**:

1. **Layer 1 (Application Level)**: The Express middleware validates authentication, extracts the active `organization_id`, and explicitly injects it into all Prisma queries.
2. **Layer 2 (Database Level)**: PostgreSQL **Row-Level Security (RLS)** is enforced at the database kernel level for all multi-tenant tables.

```
┌───────────────────────────────────────────────────────────┐
│                      HTTP REST API                        │
│   Auth Middleware extracts active organization_id from    │
│   JWT / Session context and attaches to request           │
└─────────────────────────────┬─────────────────────────────┘
                              │
                              ▼
┌───────────────────────────────────────────────────────────┐
│                    PRISMA CLIENT (ORM)                    │
│   Layer 1: Automatically injects where: { organizationId }│
│   via Prisma Client Extensions                            │
└─────────────────────────────┬─────────────────────────────┘
                              │
                              │ Opens Interactive Transaction
                              │ Executes: SET LOCAL app.current_organization_id = '...'
                              ▼
┌───────────────────────────────────────────────────────────┐
│                   POSTGRESQL 16 KERNEL                    │
│   Layer 2: Row-Level Security (RLS) Policy Engine         │
│   FORCES organization_id = current_setting('...')         │
│   Blocks any query attempting to cross tenant boundary    │
└───────────────────────────────────────────────────────────┘
```

### 3.2 PostgreSQL Row-Level Security (RLS) Mechanics

For every table containing tenant data:

```sql
-- 1. Enable and force RLS on the table
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;

-- 2. Define Tenant Isolation Policy
CREATE POLICY tenant_isolation_policy ON organizations
  USING (id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);

-- 3. Define Child Tables Policy
CREATE POLICY tenant_isolation_policy ON branches
  USING (organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);
```

#### Prisma Compatibility with PostgreSQL RLS

Prisma uses connection pooling under a shared database role (`postgres`). To safely execute RLS with pooled connections:

- **Rule**: Session-level `SET` commands (`SET app.current_organization_id = '...'`) **must never be used**, as connection pooling causes tenant credentials to bleed into subsequent requests executed by different tenants on the same pooled socket.
- **Enforcement**: Must strictly use **`SET LOCAL` within interactive transactions** (`prisma.$transaction(async (tx) => { ... })`). `SET LOCAL` is automatically dropped by PostgreSQL when the transaction ends (commit or rollback), guaranteeing zero connection state contamination.
- **Prisma Extension Implementation**:
  ```javascript
  const tenantPrisma = prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query, model }) {
          // Wrap operations in an interactive transaction with SET LOCAL
          return prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgId}, true)`;
            return query(args);
          });
        }
      }
    }
  });
  ```

### 3.3 Foreign Key Cascades & Deletion Policies

- **`ON DELETE RESTRICT` (Default)**: Used for all primary master data records (`organizations`, `users`, `branches`, `subscription_plans`). An organization cannot be deleted if it has active transactions, branches, or audit records.
- **`ON DELETE CASCADE` (Isolated)**: Permitted strictly for subordinate, transient metadata records owned entirely by a parent entity (e.g., `member_roles` when a membership is deleted, `import_job_errors` when an import job is purged).
- **Soft Deletion (`deleted_at TIMESTAMPTZ NULL`)**:
  - Implemented on: `organizations`, `workspaces`, `branches`, `users`, `organization_members`.
  - Ensures compliance auditability and enables account restoration.
  - Hard deletion is reserved for expired audit retention cycles and temporary file records.
- **Partial Unique Indexes for Soft-Deleted Entities**:
  Standard `UNIQUE (organization_id, branch_code)` blocks reusing a branch code after soft deletion. We must use PostgreSQL partial unique indexes:
  ```sql
  CREATE UNIQUE INDEX uq_branches_org_code_active
  ON branches (organization_id, code)
  WHERE deleted_at IS NULL;
  ```

### 3.4 Sensitive Data Handling & Idempotency

- **Passwords**: Hashed with Argon2id; zero plaintext storage.
- **Tokens**: Password reset tokens, invite tokens, and API secret keys stored as SHA-256 hashes.
- **Idempotency**: An `idempotency_keys` table to guarantee that retried API requests (e.g., billing events, payment webhooks, import job submissions) do not cause double-processing.

---

## 4. Proposed Prisma Physical Schema Inventory

The proposed physical schema is structured into 4 cohesive functional groups containing **16 foundational models**.

### 4.1 Schema Enums

```prisma
enum UserStatus {
  ACTIVE
  INVITED
  SUSPENDED
  DEACTIVATED
}

enum OrganizationStatus {
  ACTIVE
  TRIALING
  SUSPENDED
  DEACTIVATED
}

enum MembershipStatus {
  ACTIVE
  INVITED
  SUSPENDED
}

enum BranchStatus {
  ACTIVE
  INACTIVE
  CLOSED
}

enum SubscriptionStatus {
  TRIALING
  ACTIVE
  PAST_DUE
  CANCELED
  UNPAID
  PAUSED
}

enum BillingCycle {
  MONTHLY
  ANNUAL
}

enum FileStatus {
  PENDING
  UPLOADED
  PROCESSING
  STORED
  PURGED
  FAILED
}

enum ImportJobStatus {
  PENDING
  QUEUED
  PARSING
  VALIDATING
  IMPORTING
  COMPLETED
  FAILED
  CANCELLED
}

enum AuditAction {
  CREATE
  UPDATE
  DELETE
  LOGIN
  LOGOUT
  EXPORT
  IMPORT
  PASSWORD_RESET
  PERMISSION_CHANGE
}

enum NotificationPriority {
  LOW
  MEDIUM
  HIGH
  CRITICAL
}
```

---

### 4.2 Group A: Identity, Organization & Access Control

#### 1. `Organization` (Tenant Boundary)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `name`: `String @db.VarChar(255)`
- `slug`: `String @unique @db.VarChar(100)`
- `legalName`: `String? @map("legal_name") @db.VarChar(255)`
- `taxId`: `String? @map("tax_id") @db.VarChar(50)`
- `currency`: `String @default("USD") @db.Char(3)`
- `timezone`: `String @default("UTC") @db.VarChar(50)`
- `status`: `OrganizationStatus @default(ACTIVE)`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- `deletedAt`: `DateTime? @map("deleted_at") @db.Timestamptz`
- _Relations_: `workspaces`, `branches`, `members`, `subscriptions`, `fileRecords`, `importJobs`, `auditLogs`, `usageRecords`
- _Mapping_: `@@map("organizations")`

#### 2. `Workspace` (Logical Operating Unit)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @map("organization_id") @db.Uuid`
- `name`: `String @db.VarChar(255)`
- `slug`: `String @db.VarChar(100)`
- `isDefault`: `Boolean @default(false) @map("is_default")`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- `deletedAt`: `DateTime? @map("deleted_at") @db.Timestamptz`
- _Constraints_: `@@unique([organizationId, slug])`, `@@index([organizationId])`
- _Mapping_: `@@map("workspaces")`

#### 3. `Branch` (Physical Outlets & Warehouses)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @map("organization_id") @db.Uuid`
- `code`: `String @db.VarChar(50)`
- `name`: `String @db.VarChar(255)`
- `isHeadquarters`: `Boolean @default(false) @map("is_headquarters")`
- `addressLine1`: `String? @map("address_line1") @db.VarChar(255)`
- `addressLine2`: `String? @map("address_line2") @db.VarChar(255)`
- `city`: `String? @db.VarChar(100)`
- `state`: `String? @db.VarChar(100)`
- `postalCode`: `String? @map("postal_code") @db.VarChar(20)`
- `country`: `String? @db.Char(2)`
- `phone`: `String? @db.VarChar(50)`
- `email`: `String? @db.VarChar(255)`
- `status`: `BranchStatus @default(ACTIVE)`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- `deletedAt`: `DateTime? @map("deleted_at") @db.Timestamptz`
- _Constraints_: `@@unique([organizationId, code])`, `@@index([organizationId, status])`
- _Mapping_: `@@map("branches")`

#### 4. `User` (Global Identity)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `email`: `String @unique @db.VarChar(255)`
- `passwordHash`: `String @map("password_hash") @db.VarChar(255)`
- `fullName`: `String @map("full_name") @db.VarChar(255)`
- `phone`: `String? @db.VarChar(50)`
- `status`: `UserStatus @default(ACTIVE)`
- `emailVerified`: `Boolean @default(false) @map("email_verified")`
- `emailVerifiedAt`: `DateTime? @map("email_verified_at") @db.Timestamptz`
- `avatarUrl`: `String? @map("avatar_url") @db.Text`
- `mfaEnabled`: `Boolean @default(false) @map("mfa_enabled")`
- `lastLoginAt`: `DateTime? @map("last_login_at") @db.Timestamptz`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- `deletedAt`: `DateTime? @map("deleted_at") @db.Timestamptz`
- _Relations_: `memberships`, `auditLogs`, `notifications`
- _Mapping_: `@@map("users")`

#### 5. `OrganizationMember` (Membership Junction)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @map("organization_id") @db.Uuid`
- `userId`: `String @map("user_id") @db.Uuid`
- `status`: `MembershipStatus @default(ACTIVE)`
- `joinedAt`: `DateTime @default(now()) @map("joined_at") @db.Timestamptz`
- `invitedBy`: `String? @map("invited_by") @db.Uuid`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- `deletedAt`: `DateTime? @map("deleted_at") @db.Timestamptz`
- _Constraints_: `@@unique([organizationId, userId])`, `@@index([organizationId, status])`
- _Mapping_: `@@map("organization_members")`

#### 6. `Role` (Authorization Role)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String? @map("organization_id") @db.Uuid` (Null = Global System Role)
- `code`: `String @db.VarChar(50)`
- `name`: `String @db.VarChar(100)`
- `description`: `String? @db.VarChar(255)`
- `isSystem`: `Boolean @default(false) @map("is_system")`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- _Constraints_: `@@unique([organizationId, code])`, `@@index([organizationId])`
- _Mapping_: `@@map("roles")`

#### 7. `Permission` (Atomic Capability)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `code`: `String @unique @db.VarChar(100)` (e.g., `inventory:stock:read`, `sales:orders:create`)
- `module`: `String @db.VarChar(50)`
- `action`: `String @db.VarChar(50)`
- `description`: `String? @db.VarChar(255)`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- _Mapping_: `@@map("permissions")`

#### 8. `RolePermission` (Role-to-Permission Junction)

- `roleId`: `String @map("role_id") @db.Uuid`
- `permissionId`: `String @map("permission_id") @db.Uuid`
- _Constraints_: `@@id([roleId, permissionId])`
- _Mapping_: `@@map("role_permissions")`

#### 9. `MemberRole` (Member-to-Role Junction)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `memberId`: `String @map("member_id") @db.Uuid`
- `roleId`: `String @map("role_id") @db.Uuid`
- `branchId`: `String? @map("branch_id") @db.Uuid` (Optional branch scoping)
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- _Constraints_: `@@unique([memberId, roleId, branchId])`, `@@index([memberId])`
- _Mapping_: `@@map("member_roles")`

---

### 4.3 Group B: Subscriptions, Entitlements & Metering

#### 10. `SubscriptionPlan` (Catalog Tier)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `code`: `String @unique @db.VarChar(50)` (e.g., `STARTER`, `PROFESSIONAL`, `ENTERPRISE`)
- `name`: `String @db.VarChar(100)`
- `description`: `String? @db.Text`
- `monthlyPriceCents`: `Int @map("monthly_price_cents")`
- `annualPriceCents`: `Int @map("annual_price_cents")`
- `currency`: `String @default("USD") @db.Char(3)`
- `maxUsers`: `Int @default(5) @map("max_users")`
- `maxBranches`: `Int @default(1) @map("max_branches")`
- `maxStorageMb`: `Int @default(1024) @map("max_storage_mb")`
- `maxMonthlyImportRows`: `Int @default(10000) @map("max_monthly_import_rows")`
- `features`: `Json @default("{}")`
- `isActive`: `Boolean @default(true) @map("is_active")`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- _Mapping_: `@@map("subscription_plans")`

#### 11. `Subscription` (Tenant Contract)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @unique @map("organization_id") @db.Uuid`
- `planId`: `String @map("plan_id") @db.Uuid`
- `status`: `SubscriptionStatus @default(TRIALING)`
- `billingCycle`: `BillingCycle @default(MONTHLY) @map("billing_cycle")`
- `currentPeriodStart`: `DateTime @map("current_period_start") @db.Timestamptz`
- `currentPeriodEnd`: `DateTime @map("current_period_end") @db.Timestamptz`
- `trialEndsAt`: `DateTime? @map("trial_ends_at") @db.Timestamptz`
- `canceledAt`: `DateTime? @map("canceled_at") @db.Timestamptz`
- `externalCustomerId`: `String? @map("external_customer_id") @db.VarChar(255)`
- `externalSubscriptionId`: `String? @map("external_subscription_id") @db.VarChar(255)`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- _Mapping_: `@@map("subscriptions")`

#### 12. `UsageRecord` (Consumption Tracking)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @map("organization_id") @db.Uuid`
- `metric`: `String @db.VarChar(100)` (e.g., `STORAGE_BYTES`, `IMPORT_ROWS`, `API_CALLS`)
- `quantity`: `BigInt @default(0)`
- `period`: `String @db.VarChar(7)` (Format: `YYYY-MM`)
- `recordedAt`: `DateTime @default(now()) @map("recorded_at") @db.Timestamptz`
- _Constraints_: `@@unique([organizationId, metric, period])`, `@@index([organizationId, period])`
- _Mapping_: `@@map("usage_records")`

---

### 4.4 Group C: Data Vault & Asynchronous Pipelines

#### 13. `FileRecord` (S3/Silo Storage Metadata)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @map("organization_id") @db.Uuid`
- `bucket`: `String @db.VarChar(100)`
- `storageKey`: `String @map("storage_key") @db.VarChar(1024)`
- `originalFilename`: `String @map("original_filename") @db.VarChar(255)`
- `mimeType`: `String @map("mime_type") @db.VarChar(127)`
- `sizeBytes`: `BigInt @map("size_bytes")`
- `checksumSha256`: `String? @map("checksum_sha256") @db.Char(64)`
- `status`: `FileStatus @default(PENDING)`
- `uploadedBy`: `String? @map("uploaded_by") @db.Uuid`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- `deletedAt`: `DateTime? @map("deleted_at") @db.Timestamptz`
- _Constraints_: `@@index([organizationId, status])`, `@@index([storageKey])`
- _Mapping_: `@@map("file_records")`

#### 14. `ImportJob` (Data Ingestion State Machine)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @map("organization_id") @db.Uuid`
- `fileRecordId`: `String @map("file_record_id") @db.Uuid`
- `domain`: `String @db.VarChar(50)` (e.g., `INVENTORY`, `SALES`, `PRODUCTS`, `CUSTOMERS`)
- `status`: `ImportJobStatus @default(PENDING)`
- `totalRows`: `Int @default(0) @map("total_rows")`
- `processedRows`: `Int @default(0) @map("processed_rows")`
- `successfulRows`: `Int @default(0) @map("successful_rows")`
- `failedRows`: `Int @default(0) @map("failed_rows")`
- `errors`: `Json?` (Structured validation error array)
- `startedAt`: `DateTime? @map("started_at") @db.Timestamptz`
- `completedAt`: `DateTime? @map("completed_at") @db.Timestamptz`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- `updatedAt`: `DateTime @updatedAt @map("updated_at") @db.Timestamptz`
- _Constraints_: `@@index([organizationId, status])`, `@@index([fileRecordId])`
- _Mapping_: `@@map("import_jobs")`

---

### 4.5 Group D: Auditability, Notifications & Security

#### 15. `AuditLog` (Immutable Compliance Trail)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @map("organization_id") @db.Uuid`
- `userId`: `String? @map("user_id") @db.Uuid`
- `action`: `AuditAction`
- `entityType`: `String @map("entity_type") @db.VarChar(100)`
- `entityId`: `String? @map("entity_id") @db.VarChar(100)`
- `requestId`: `String? @map("request_id") @db.VarChar(100)` (Traceable to `X-Request-Id`)
- `ipAddress`: `String? @map("ip_address") @db.VarChar(45)`
- `userAgent`: `String? @map("user_agent") @db.Text`
- `beforeState`: `Json? @map("before_state")`
- `afterState`: `Json? @map("after_state")`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- _Constraints_: `@@index([organizationId, createdAt])`, `@@index([organizationId, entityType, entityId])`
- _Mapping_: `@@map("audit_logs")`

#### 16. `Notification` (Alert Pipeline)

- `id`: `String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`
- `organizationId`: `String @map("organization_id") @db.Uuid`
- `userId`: `String @map("user_id") @db.Uuid`
- `type`: `String @db.VarChar(50)`
- `priority`: `NotificationPriority @default(LOW)`
- `title`: `String @db.VarChar(255)`
- `body`: `String @db.Text`
- `link`: `String? @db.VarChar(512)`
- `isRead`: `Boolean @default(false) @map("is_read")`
- `readAt`: `DateTime? @map("read_at") @db.Timestamptz`
- `createdAt`: `DateTime @default(now()) @map("created_at") @db.Timestamptz`
- _Constraints_: `@@index([organizationId, userId, isRead])`, `@@index([userId, createdAt])`
- _Mapping_: `@@map("notifications")`

---

## 5. Constraints & Indexing Strategy

### 5.1 Leading Organization Index Rule

In a multi-tenant PostgreSQL database, **every multi-tenant query must be served by an index whose leftmost column is `organization_id`**.

- Eliminates sequential table scans that cross tenant boundaries.
- Enables PostgreSQL index scans to filter directly within the tenant slice.

### 5.2 Key Index Matrix

| Table                  | Index Columns                               | Index Type                                  | Purpose                            |
| :--------------------- | :------------------------------------------ | :------------------------------------------ | :--------------------------------- |
| `branches`             | `(organization_id, code)`                   | Unique Partial (`WHERE deleted_at IS NULL`) | Code collision prevention          |
| `branches`             | `(organization_id, status)`                 | B-Tree Composite                            | Filter active branches per tenant  |
| `organization_members` | `(organization_id, user_id)`                | Unique Partial (`WHERE deleted_at IS NULL`) | Prevent duplicate membership       |
| `organization_members` | `(user_id)`                                 | B-Tree                                      | List all tenant orgs for a user    |
| `file_records`         | `(organization_id, status)`                 | B-Tree Composite                            | List files by state per tenant     |
| `import_jobs`          | `(organization_id, status, created_at)`     | B-Tree Composite                            | Queue worker and dashboard queries |
| `audit_logs`           | `(organization_id, created_at DESC)`        | B-Tree Composite                            | Timeline compliance auditing       |
| `audit_logs`           | `(organization_id, entity_type, entity_id)` | B-Tree Composite                            | Audit history for specific entity  |
| `usage_records`        | `(organization_id, metric, period)`         | Unique B-Tree                               | Idempotent monthly usage updates   |
| `notifications`        | `(user_id, is_read, created_at DESC)`       | B-Tree Composite                            | In-app notification badge & list   |

---

## 6. Migration Strategy

### 6.1 Strict Rules & Safety Mandate

- **Rule 1**: Existing Docker volumes (`northactive_postgres_data`) must never be purged or dropped.
- **Rule 2**: Initial baseline migrations must be created in non-destructive planning mode.
- **Rule 3**: Custom SQL statements (triggers, RLS policies, functions) must reside in versioned Prisma migration directories (`apps/api/prisma/migrations/`).

### 6.2 Phased Migration Plan

#### Phase 1: Baseline DDL Generation

Generate the core relational tables, foreign key constraints, and default indexes:

```bash
npx prisma migrate dev --create-only --name init_platform_kernel
```

_Review the generated `migration.sql` to verify constraints, data types, and nullability._

#### Phase 2: Row-Level Security (RLS) SQL Scripting

Append custom RLS SQL definitions to `migration.sql` before applying:

1. Create tenant context function:
   ```sql
   CREATE OR REPLACE FUNCTION current_app_tenant() RETURNS uuid AS $$
     SELECT NULLIF(current_setting('app.current_organization_id', true), '')::uuid;
   $$ LANGUAGE sql STABLE;
   ```
2. Enable and attach policies across all tenant tables:
   ```sql
   ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
   ALTER TABLE branches FORCE ROW LEVEL SECURITY;
   CREATE POLICY tenant_isolation_branches ON branches
     FOR ALL
     USING (organization_id = current_app_tenant())
     WITH CHECK (organization_id = current_app_tenant());
   ```
3. Apply migration safely:
   ```bash
   npx prisma migrate dev
   ```

#### Phase 3: Deterministic Development Seed Script

Implement `apps/api/prisma/seed.js` to populate:

- Global System Roles & Granular Permissions (`OWNER`, `ADMIN`, `MANAGER`, etc.).
- Standard Subscription Plans (`STARTER`, `PROFESSIONAL`, `ENTERPRISE`).
- A mock development Tenant Organization (`Acme Trading Co.`), Default Workspace, and Primary Branch (`HQ`).
- A seeded Development Administrator user with known credentials.

#### Phase 4: Production CI/CD Migration Execution

In production / staging pipelines:

```bash
npx prisma migrate deploy
```

_(Executes pending migrations against the target database without regenerating client or prompting for interactive resets)._

#### Phase 5: Rollback Strategy

Because Prisma does not support automated `down` migrations:

- Every migration PR must include an accompanying `down.sql` rollback script reviewed by the architecture team.
- Before applying major migrations in production, a PostgreSQL snapshot / WAL backup must be confirmed.

---

## 7. Future Extensibility & Domain Module Isolation

To ensure NORTHACTIVE scales into a full ERP without structural rewrites, the proposed foundation reserves explicit foreign key anchor patterns for domain modules:

```
┌─────────────────────────────────────────────────────────────────┐
│                    FOUNDATIONAL KERNEL (TASK 002)               │
│         organizations, workspaces, branches, users, members     │
└──────────────┬──────────────────────────┬───────────────────────┘
               │                          │
               ▼                          ▼
┌─────────────────────────────┐  ┌────────────────────────────────┐
│   INVENTORY & CATALOG (FUT) │  │       SALES & ORDERS (FUT)     │
│ products, variants, stocks, │  │ orders, order_items, customers,│
│ movements, categories       │  │ payments, invoices             │
└─────────────────────────────┘  └────────────────────────────────┘
               │                          │
               ▼                          ▼
┌─────────────────────────────┐  ┌────────────────────────────────┐
│   PURCHASING & SUPPLY (FUT) │  │      FINANCE & LEDGER (FUT)    │
│ suppliers, purchase_orders, │  │ chart_of_accounts, journals,   │
│ goods_receipts              │  │ tax_rates, balance_sheets      │
└─────────────────────────────┘  └────────────────────────────────┘
```

1. **Inventory**: Future `products`, `variants`, and `stock_levels` link to `(organization_id, branch_id)`.
2. **Sales**: Future `orders` and `order_items` link to `(organization_id, branch_id, customer_id)`.
3. **Purchasing**: Future `purchase_orders` link to `(organization_id, branch_id, supplier_id)`.
4. **Finance**: Future `ledger_entries` link to `(organization_id, currency)`.
5. **Analytics**: Future `metric_snapshots` aggregate data from these domain tables, partitioned by `organization_id` and time buckets.

---

## 8. Identified Architectural Risks & Unresolved Decisions

1. **Prisma Connection Pooling with RLS (`SET LOCAL`)**:
   - _Risk_: If developers execute raw queries outside interactive transactions, `SET LOCAL` is omitted and RLS evaluates `current_setting('app.current_organization_id', true)` to `NULL`, blocking the query or failing.
   - _Mitigation_: Wrap the Prisma client in a strict middleware/extension that enforces interactive transactions whenever tenant context is present.
2. **Superadmin / Cross-Tenant Support Roles**:
   - _Decision Needed_: Does NORTHACTIVE need platform-level superadmins (support personnel who can inspect tenant data)?
   - _Proposal_: If required, support a database bypass role or a separate `app.is_superadmin = 'true'` setting that can be granted only by verified internal audit tokens.
3. **Missing Business Documents**:
   - _Risk_: Without the formal Product Blueprint and PRD, specific retail domain terms (e.g., whether a "Branch" is identical to a "Store" or can also be a "Warehouse") remain unvalidated by product managers.
   - _Recommendation_: Use generic and standardized enterprise naming (`branches`, `workspaces`, `file_records`) that inherently supports both retail stores and distribution warehouses.

---

## 9. Recommended Implementation Sequence for Task 002

1. **Phase 1 (Complete)**: Documentation discovery, security audit, and physical schema planning. _(This Document)_.
2. **Phase 2 (Pending User Approval)**:
   - Author physical Prisma schema in `apps/api/prisma/schema.prisma`.
   - Validate schema with `npm run prisma:validate`.
3. **Phase 3**:
   - Generate baseline migration `init_platform_kernel`.
   - Add custom PostgreSQL RLS policies in the migration script.
   - Execute migration against local PostgreSQL container.
4. **Phase 4**:
   - Author deterministic seed script `apps/api/prisma/seed.js`.
   - Seed default roles, permissions, plans, and development admin.
5. **Phase 5**:
   - Implement unit and integration tests verifying tenant isolation, foreign keys, and RLS enforcement.
   - Execute test suite (`npm test`), lint (`npm run lint`), and code format.

---

_This document is ready for executive review. No database modifications, migrations, or application code changes have been executed._

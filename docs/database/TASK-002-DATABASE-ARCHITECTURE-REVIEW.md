# NORTHACTIVE — Task 002: Database Architecture Review & Schema Planning (Alignment Review)

**Document Version:** 2.0.0 (Architecture Alignment Review)  
**Status:** Under Architectural Review  
**Author:** Lead Systems Architect  
**Project:** NORTHACTIVE — Business Operations & Data Intelligence OS  
**Target Engine:** PostgreSQL 16 (via Prisma ORM v6)  
**Deliverable ID:** `TASK-002-DATABASE-ARCHITECTURE-REVIEW`

---

## 1. Documentation Discovery Results

An exhaustive audit of the project repository, workspace filesystem, and git history was conducted across the 13 foundational project documents.

### 1.1 Document Discovery Inventory

| #      | Document Required                   | Discovered Path        | Version  | Status      | Notes                                                                    |
| :----- | :---------------------------------- | :--------------------- | :------- | :---------- | :----------------------------------------------------------------------- |
| **1**  | Product Blueprint                   | _Not Found_            | —        | **MISSING** | No formal Product Blueprint markdown or document in repo.                |
| **2**  | PRD (Product Requirements Document) | _Not Found_            | —        | **MISSING** | Core business requirements inferred from Task briefings only.            |
| **3**  | System Architecture                 | `docs/architecture.md` | `v0.1.0` | **FOUND**   | Establishes modular monolith, workspace tiers, and port matrix.          |
| **4**  | Database Design & ERD               | _Not Found_            | —        | **MISSING** | No physical or logical ERD diagrams present.                             |
| **5**  | Final Database Schema v2.0          | _Not Found_            | —        | **MISSING** | Current schema contains only datasource & generator.                     |
| **6**  | Security Architecture               | _Not Found_            | —        | **MISSING** | Transport security (Helmet, CORS) and request tracing exist in API code. |
| **7**  | Final API Contract v2.0             | _Not Found_            | —        | **MISSING** | Health check endpoints & `/api/v1` root router documented in README.md.  |
| **8**  | Subscription & Entitlements Spec    | _Not Found_            | —        | **MISSING** | Commercial tier specifications are undefined in repo.                    |
| **9**  | Import & Data Processing Spec       | _Not Found_            | —        | **MISSING** | File ingestion workflows and queue semantics are undefined in repo.      |
| **10** | Analytics Metric Dictionary         | _Not Found_            | —        | **MISSING** | Data intelligence KPI formulas and aggregates are undefined in repo.     |
| **11** | AI Tool Architecture                | _Not Found_            | —        | **MISSING** | AI agent tool definitions and context schemas are undefined in repo.     |
| **12** | Testing Strategy                    | `README.md` (Partial)  | `v0.1.0` | **PARTIAL** | Command guide exists; comprehensive test plan is missing.                |
| **13** | Implementation Roadmap              | _Not Found_            | —        | **MISSING** | Overall multi-task progression sequence is not formally documented.      |

### 1.2 Gap Analysis & Strategy

Because 10 of the 13 formal specification documents are missing, **we do not invent arbitrary business rules, unvetted pricing models, or final domain-specific schemas (e.g., POS terminal states or double-entry accounting ledgers)**.

Instead, Task 002 focuses strictly on architecting the **Foundational Multi-Tenant Platform Kernel**:

1. **Tenant Identity & Organization Hierarchy** (Organizations, Workspaces, Branches, Users, Organization Members, Workspace Access, Roles, Permissions).
2. **Subscription & Entitlements Framework** (Plans, Workspace Subscriptions, Feature Toggles, Usage Metering).
3. **Operational Core & Data Infrastructure** (Data Vault / S3 Silo Storage, Import Jobs, Row-Level Error Tracking, Audit Logs, Notifications, Idempotency Keys).
4. **Architectural Extension Slots** designed specifically to accommodate future domain modules (Inventory, Sales, Purchasing, Finance, Analytics, and AI) without requiring structural breaking changes to the core tenant isolation model.

---

## 2. Organization, Workspace, and Branch Topology

### 2.1 Entity Responsibilities & Boundaries

```
┌─────────────────────────────────────────────────────────────────┐
│                      ORGANIZATION (Legal Entity)                │
│   Legal Name, Tax ID, Corporate Governance, Master Memberships  │
│   Future: Holding Company / Multi-Company Consolidation Umbrella │
└────────────────┬───────────────────────────────┬────────────────┘
                 │                               │
                 ▼                               ▼
┌────────────────────────────────┐   ┌────────────────────────────┐
│      WORKSPACE A (Retail Ops)  │   │   WORKSPACE B (Wholesale)  │
│  Operational Tenant Boundary   │   │  Operational Tenant Boundary│
│  ★ Owns Active Subscription    │   │  ★ Owns Active Subscription │
│  ★ Owns Data Vault & Imports   │   │  ★ Owns Data Vault & Imports│
│  ★ Workspace Member Roster     │   │  ★ Workspace Member Roster  │
└────────────────┬───────────────┘   └───────────┬────────────────┘
                 │                               │
                 ▼                               ▼
       ┌──────────────────┐            ┌──────────────────┐
       │   BRANCH: Store 1│            │   BRANCH: Store 2│
       │   Physical Outlet│            │   Warehouse Alpha│
       │   (Assigned Ops) │            │   (Assigned Ops) │
       └──────────────────┘            └──────────────────┘
```

1. **Organization (The Legal & Corporate Boundary)**:
   - Represents the legal business entity, company registration, commercial registration number, tax identifier, corporate governance rules, and master organizational roster.
   - An Organization can own one or more Workspaces and one or more physical Branches.
   - **Future Multi-Company Expansion**: While the MVP targets single-organization SMEs, the schema supports future enterprise hierarchies by providing an optional `parent_organization_id` foreign key on `organizations` (self-referential hierarchy for holding companies and subsidiaries), without implementing group consolidation logic in the MVP.
2. **Workspace (The Subscribed Operational Boundary)**:
   - Represents the operational environment / runtime tenant instance where business operations occur (e.g., "North Retail Operations", "Saudi Division", or "Wholesale Trading").
   - **Subscription Ownership**: **Subscriptions belong strictly to Workspaces (`workspace_id`), NOT to Users or Organizations**. Each workspace represents an independently billed operational unit with its own plan limits, quota counters, Data Vault objects, and import pipelines.
   - For standard SMEs, a Default Workspace (`is_default: true`) is provisioned automatically upon Organization registration.
3. **Branch (The Physical Asset Boundary)**:
   - Represents physical retail storefronts, POS terminals, distribution warehouses, or fulfillment hubs.
   - A Branch belongs legally to an `Organization` (`organization_id`), and is assigned operationally to one or more `Workspaces`.
   - Stores physical location coordinates, local tax rates, operating timezone, store code, and local contact details.
4. **User & Membership Topology**:
   - **Global Identity (`users`)**: Represents an individual human actor identified uniquely by email. Users exist globally across the platform and can authenticate once without account duplication.
   - **Organization Membership (`organization_members`)**: Establishes employment or affiliation with an Organization.
   - **Workspace Access (`workspace_members`)**: Controls which specific workspaces within an organization a member is authorized to access and operate within.
   - **Role Scoping**: Roles can be assigned at the Organization level (global corporate access), Workspace level (operational access), or Branch level (restricted to a specific physical retail location).

---

## 3. Relationship Overview & Domain Model

```mermaid
erDiagram
    ORGANIZATION ||--o{ WORKSPACE : contains
    ORGANIZATION ||--o{ BRANCH : owns
    ORGANIZATION ||--o{ ORGANIZATION_MEMBER : employs
    USER ||--o{ ORGANIZATION_MEMBER : joins

    WORKSPACE ||--o{ WORKSPACE_MEMBER : authorizes
    ORGANIZATION_MEMBER ||--o{ WORKSPACE_MEMBER : grants

    ORGANIZATION_MEMBER ||--o{ MEMBER_ROLE : assigned
    ROLE ||--o{ MEMBER_ROLE : grants
    ROLE ||--o{ ROLE_PERMISSION : defines
    PERMISSION ||--o{ ROLE_PERMISSION : contains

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
    WORKSPACE ||--o{ IDEMPOTENCY_KEY : locks
```

---

## 4. Multi-Tenant Security & PostgreSQL Row-Level Security (RLS)

### 4.1 Tenant-Owned vs. Global Platform Tables

Every table in the physical database is explicitly classified as either Tenant-Owned (Enforced RLS) or Global Platform (Bypass/No RLS):

| Table Name              | Isolation Scope  | Tenant Key Column       | RLS Status       | Policy Enforcement Expression                                                |
| :---------------------- | :--------------- | :---------------------- | :--------------- | :--------------------------------------------------------------------------- |
| `users`                 | Global Platform  | N/A (Global)            | **NO RLS**       | Authenticated via identity provider; filtered by user ID                     |
| `subscription_plans`    | Global Platform  | N/A (Global)            | **NO RLS**       | Public catalog; read-only to tenants                                         |
| `permissions`           | Global Platform  | N/A (Global)            | **NO RLS**       | Public permission registry                                                   |
| `organizations`         | Tenant Boundary  | `id`                    | **RLS ENFORCED** | `id = current_app_org_id()`                                                  |
| `organization_members`  | Org-Scoped       | `organization_id`       | **RLS ENFORCED** | `organization_id = current_app_org_id()`                                     |
| `roles`                 | Org / System     | `organization_id`       | **RLS ENFORCED** | `organization_id IS NULL OR organization_id = current_app_org_id()`          |
| `role_permissions`      | Role-Scoped      | `role_id`               | **RLS ENFORCED** | Via role's organization boundary                                             |
| `branches`              | Org-Scoped       | `organization_id`       | **RLS ENFORCED** | `organization_id = current_app_org_id()`                                     |
| `member_roles`          | Org-Scoped       | `organization_id`       | **RLS ENFORCED** | `organization_id = current_app_org_id()`                                     |
| `workspaces`            | Org / Workspace  | `organization_id`, `id` | **RLS ENFORCED** | `organization_id = current_app_org_id() AND id = current_app_workspace_id()` |
| `workspace_members`     | Workspace-Scoped | `workspace_id`          | **RLS ENFORCED** | `workspace_id = current_app_workspace_id()`                                  |
| `subscriptions`         | Workspace-Scoped | `workspace_id`          | **RLS ENFORCED** | `workspace_id = current_app_workspace_id()`                                  |
| `usage_records`         | Workspace-Scoped | `workspace_id`          | **RLS ENFORCED** | `workspace_id = current_app_workspace_id()`                                  |
| `file_records`          | Workspace-Scoped | `workspace_id`          | **RLS ENFORCED** | `workspace_id = current_app_workspace_id()`                                  |
| `import_jobs`           | Workspace-Scoped | `workspace_id`          | **RLS ENFORCED** | `workspace_id = current_app_workspace_id()`                                  |
| `import_job_row_errors` | Workspace-Scoped | `workspace_id`          | **RLS ENFORCED** | `workspace_id = current_app_workspace_id()`                                  |
| `idempotency_keys`      | Workspace-Scoped | `workspace_id`          | **RLS ENFORCED** | `workspace_id = current_app_workspace_id()`                                  |
| `audit_logs`            | Org / Workspace  | `organization_id`       | **RLS ENFORCED** | `organization_id = current_app_org_id()` (INSERT/SELECT only)                |
| `notifications`         | User / Workspace | `user_id`               | **RLS ENFORCED** | `user_id = current_app_user_id()`                                            |

### 4.2 Tenant Context Lifecycle & Transaction Strategy

A commercial SaaS cannot rely solely on application-level filtering (`where: { organizationId }`). A single omitted `where` clause in an API handler causes cross-tenant data leakage.

NORTHACTIVE establishes a **Guaranteed Dual-Layer Security Architecture**:

1. **Application-Level Layer**: Express middleware verifies JWT authentication, extracts `active_organization_id`, `active_workspace_id`, and `user_id`, and attaches them to `req.tenantContext`.
2. **Database-Level Layer**: PostgreSQL **Row-Level Security (RLS)** is enabled and forced on all tenant tables.

#### The `SET LOCAL` Transaction Guarantee

Because Prisma uses pooled connections (a shared connection pool under the `postgres` user):

- **Fatal Anti-Pattern**: Executing session-scoped `SET app.current_organization_id = '...'` will contaminate the pooled database connection, causing subsequent requests from _different_ tenants on the same socket to inherit the previous tenant's identity!
- **Mandatory Safe Pattern**: All tenant-scoped operations must execute inside **interactive transactions using `SET LOCAL`**:
  ```sql
  -- Inside transaction:
  SET LOCAL app.current_organization_id = 'c1a7428f-7489-4e08-8e6d-61e860953a99';
  SET LOCAL app.current_workspace_id = 'b9e4a310-82a1-432a-bc91-382582736190';
  SET LOCAL app.current_user_id = 'f5e6d7c8-b9a0-1234-cdef-567890abcdef';
  ```
  `SET LOCAL` variables are automatically and deterministically discarded by the PostgreSQL kernel upon transaction `COMMIT` or `ROLLBACK`. The connection socket is left pristine before being returned to the Prisma pool.

#### Prisma Client Tenant Extension Implementation

All tenant database queries are executed through a scoped Prisma Client factory:

```javascript
export function getTenantPrisma(tenantContext) {
  const { organizationId, workspaceId, userId } = tenantContext;

  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          return prisma.$transaction(async (tx) => {
            await tx.$executeRaw`
              SELECT 
                set_config('app.current_organization_id', ${organizationId}, true),
                set_config('app.current_workspace_id', ${workspaceId}, true),
                set_config('app.current_user_id', ${userId}, true);
            `;
            return query(args);
          });
        }
      }
    }
  });
}
```

#### Background Workers, Scheduled Cron & System Operations

- **BullMQ Worker Jobs**: When a job is enqueued (e.g., file import, notification delivery), the job payload must include the immutable tenant context:
  ```json
  {
    "jobId": "imp_984712",
    "organizationId": "c1a7428f-7489-4e08-8e6d-61e860953a99",
    "workspaceId": "b9e4a310-82a1-432a-bc91-382582736190",
    "userId": "f5e6d7c8-b9a0-1234-cdef-567890abcdef"
  }
  ```
- The worker process instantiates the tenant-scoped Prisma client using the job's tenant context, ensuring background workers cannot leak or access data outside the originating tenant workspace.
- **System Maintenance / Platform Cron**: Platform-level maintenance jobs (e.g., checking subscription renewals or calculating global metrics) connect using a dedicated internal system context with explicit database role auditing.

#### `FORCE ROW LEVEL SECURITY` Mandate

In PostgreSQL, the table owner (e.g. `postgres` role used in local development) bypasses RLS policies by default unless `FORCE ROW LEVEL SECURITY` is explicitly declared.
Every tenant table must execute:

```sql
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
```

#### Privileged Platform Access & Audit Enforcement

If customer support or engineering personnel require privileged access to inspect tenant data:

- Application connection pools **must never** use a superuser role.
- Support access requires generating an ephemeral, time-bounded elevation token logged directly to `audit_logs` with the reason code, ticket ID, and actor ID before access is permitted.

---

## 5. Identity & Access Control Architecture

### 5.1 Global User Identity vs. Tenant Membership

- A `User` record represents a single human identity across the platform. Authentication (Argon2id password hashes, sessions, MFA credentials, reset tokens) is tied to `users`.
- A user can belong to multiple `Organizations` via `OrganizationMember`, and access multiple `Workspaces` via `WorkspaceMember`.

### 5.2 Roles, Permissions, and Scoping

- **System Roles (`is_system: true`)**: Pre-seeded immutable platform roles:
  - `OWNER`: Full organization control, billing, transfers, and destructive actions.
  - `ADMIN`: Operational management, user invites, role assignments, branch administration.
  - `MANAGER`: Operations manager, import supervisor, analytics and reports viewer.
  - `OPERATOR`: Day-to-day data entry, file upload, import execution.
  - `VIEWER`: Read-only reporting and dashboard access.
- **Custom Organization Roles (`is_system: false`)**: Created by tenant admins with custom permission bundles.
- **Permission Naming Convention**: Standardized hierarchical format `module:resource:action`:
  - `org:branch:create`, `org:branch:update`, `org:member:invite`
  - `data_vault:file:upload`, `data_vault:file:delete`
  - `imports:job:create`, `imports:job:execute`, `imports:job:cancel`
  - `analytics:dashboard:view`, `analytics:export:generate`
  - `subscription:plan:manage`, `subscription:billing:view`
  - `ai:assistant:query`, `audit:logs:view`
- **Role Assignment Scoping (`member_roles`)**:
  - Global Org Scope (`branch_id IS NULL`): Role applies across all branches in the organization.
  - Branch Scope (`branch_id IS NOT NULL`): Role permissions apply strictly to the designated physical branch (e.g., "Branch Cashier at Store 1").

---

## 6. Data Vault & Ingestion Pipeline Specification

### 6.1 Data Vault Storage Architecture

The Data Vault acts as the secure, durable object store for raw customer files (Excel, CSV, PDF invoices, receipts, and images).

- **Physical Storage**: S3-compatible PGSTY Silo object storage.
- **Metadata Record (`file_records`)**:
  - `storage_key`: Structured path `vault/{organization_id}/{workspace_id}/{year}/{month}/{file_id}.{ext}`.
  - `checksum_sha256`: Hexadecimal SHA-256 digest calculated prior to upload and verified post-upload to detect corrupted payloads and identify duplicate uploads.
  - `mime_type` & `size_bytes`: Validated against plan storage quotas.
- **Lifecycle & Validation State Machine**:
  `PENDING` $\rightarrow$ `UPLOADING` $\rightarrow$ `STORED` $\rightarrow$ `VALIDATED` $\rightarrow$ (`REJECTED` | `PURGED`).

### 6.2 Import Pipeline & Reconciliation Architecture

Asynchronous batch processing engine designed for Excel/CSV ingestion:

- **Import States**: `QUEUED` $\rightarrow$ `PARSING` $\rightarrow$ `VALIDATING` $\rightarrow$ `IMPORTING` $\rightarrow$ `COMPLETED` (or `FAILED` / `CANCELLED`).
- **Data Categories**: `SALES`, `INVENTORY`, `PRODUCTS`, `CUSTOMERS`, `SUPPLIERS`.
- **Row-Level Error Reporting (`import_job_row_errors`)**:
  To ensure enterprise data transparency, validation failures do not simply fail silently. Every invalid row records:
  - `row_index`: Line number in the source spreadsheet.
  - `column_name`: Header column that failed validation.
  - `error_code`: Machine-readable code (e.g., `ERR_INVALID_DECIMAL`, `ERR_UNKNOWN_BARCODE`).
  - `raw_value`: Exact text submitted.
  - `error_message`: Human-readable explanation.
- **Reconciliation & Summary**:
  `import_jobs` stores aggregate totals: `total_rows`, `processed_rows`, `successful_rows`, `failed_rows`, and `reconciliation_hash` (checksum of calculated row totals for financial verification).
- **Idempotency & Duplicate Prevention**:
  - Ingestion requests submit an `idempotency_key` via HTTP header `Idempotency-Key` stored in `idempotency_keys`.
  - Re-submitting the same file with identical SHA-256 checksum returns the existing job status instead of creating duplicate database records.
- **Safe Retry & Resiliency**:
  - BullMQ workers process imports in transactional row chunks (e.g., 500 rows per chunk).
  - Failed imports can be retried from the last successful chunk without re-inserting previous rows.
- **Data Retention & Lifecycle**:
  - Raw uploaded files in Data Vault retain a configurable retention period (e.g. 90 days for temporary import sheets, permanent for tax-related invoices). Soft-deleted records are queued for S3 bucket deletion via background worker.

---

## 7. Subscriptions, Entitlements & Usage Metering

### 7.1 Workspace-Level Subscription Modeling

- **Subscription Ownership**: **A Subscription belongs to a `Workspace` (`workspace_id`), NOT a User or Organization**.
- **Plan Catalog (`subscription_plans`)**:
  - Tiers: `STARTER`, `PROFESSIONAL`, `ENTERPRISE`.
  - Quotas: `max_users`, `max_branches`, `max_storage_mb`, `max_monthly_import_rows`, `features` JSONB.
- **Subscription State Machine**:
  - `TRIAL`: 14-day full feature access with trial expiration date.
  - `ACTIVE`: Active paid billing contract in good standing.
  - `PAST_DUE`: Payment failed; automatic retries in progress.
  - `GRACE_PERIOD`: 7-day period where tenant retains read-only access.
  - `SUSPENDED`: Workspace access locked; background jobs halted.
  - `CANCELED`: Contract terminated at the end of billing cycle.
- **Customer Data Preservation**:
  - **Critical Rule**: Customer data is **NEVER deleted or purged upon subscription expiration or cancellation**.
  - Workspaces transitioning to `PAST_DUE` or `CANCELED` enter a read-only archive mode. Customers can reactivate subscriptions at any time and regain immediate access to all historical data.
- **Payment Provider Abstraction**:
  - The schema abstracts payment processing using generic attributes:
    `provider` (`STRIPE`, `PADDLE`, `LEMONSQUEEZY`, `MANUAL`),
    `external_customer_id`, and `external_subscription_id`.
  - No payment provider SDKs or webhook integrations are implemented in the MVP.
- **Usage Metering (`usage_records`)**:
  - Quantities tracked per `(workspace_id, metric, period)` where period is `YYYY-MM`.
  - Metrics tracked: `STORAGE_BYTES`, `IMPORT_ROWS_PROCESSED`, `AI_QUERIES_COUNT`, `ACTIVE_BRANCHES`.

---

## 8. Indexing, Constraints & PostgreSQL-Specific Features

### 8.1 Query Pattern Indexing Strategy

A blanket `organization_id`-leading index on every column is counterproductive as it causes severe index bloat and write degradation. Indexes are targeted directly to planned query patterns:

| Table                   | Index Columns                               | Index Type                                  | Query Target                                 |
| :---------------------- | :------------------------------------------ | :------------------------------------------ | :------------------------------------------- |
| `workspaces`            | `(organization_id, slug)`                   | B-Tree Unique                               | Workspace resolution by URL path             |
| `branches`              | `(organization_id, code)`                   | Unique Partial (`WHERE deleted_at IS NULL`) | Branch resolution without code collisions    |
| `branches`              | `(organization_id, status)`                 | B-Tree Composite                            | Filtering active retail branches             |
| `workspace_members`     | `(workspace_id, member_id)`                 | B-Tree Unique                               | Membership lookup & access checks            |
| `file_records`          | `(workspace_id, status, created_at DESC)`   | B-Tree Composite                            | Data Vault listing and state filter          |
| `file_records`          | `(workspace_id, checksum_sha256)`           | B-Tree Composite                            | Rapid duplicate file detection               |
| `import_jobs`           | `(workspace_id, status, created_at DESC)`   | B-Tree Composite                            | Background worker queue & dashboard          |
| `import_job_row_errors` | `(import_job_id, row_index)`                | B-Tree Composite                            | Paginating error reports in UI               |
| `audit_logs`            | `(organization_id, created_at DESC)`        | B-Tree Composite                            | Chronological compliance logs                |
| `audit_logs`            | `(organization_id, entity_type, entity_id)` | B-Tree Composite                            | Audit trail for specific business entity     |
| `usage_records`         | `(workspace_id, metric, period)`            | B-Tree Unique                               | Idempotent upsert of monthly metric counters |
| `notifications`         | `(user_id, is_read, created_at DESC)`       | B-Tree Composite                            | Notification drawer & unread counter         |

### 8.2 Database Constraints Requiring Custom PostgreSQL Migrations

Prisma cannot express several PostgreSQL-native integrity features in `schema.prisma`. These will be generated via custom SQL migrations in Phase 3:

1. **Partial Unique Indexes for Soft-Deleted Entities**:
   ```sql
   CREATE UNIQUE INDEX uq_branches_org_code_active
   ON branches (organization_id, code)
   WHERE deleted_at IS NULL;

   CREATE UNIQUE INDEX uq_workspaces_org_slug_active
   ON workspaces (organization_id, slug)
   WHERE deleted_at IS NULL;
   ```
2. **Check Constraints**:
   ```sql
   ALTER TABLE import_jobs ADD CONSTRAINT chk_import_rows
   CHECK (processed_rows <= total_rows AND successful_rows + failed_rows <= processed_rows);

   ALTER TABLE subscription_plans ADD CONSTRAINT chk_plan_pricing
   CHECK (monthly_price_cents >= 0 AND annual_price_cents >= 0);
   ```
3. **Audit Log Immutability Triggers**:
   To guarantee compliance and prevent tampering, normal application roles cannot update or delete audit logs:
   ```sql
   CREATE OR REPLACE FUNCTION prevent_audit_log_tampering()
   RETURNS TRIGGER AS $$
   BEGIN
     RAISE EXCEPTION 'Audit log records are immutable and cannot be updated or deleted.';
   END;
   $$ LANGUAGE plpgsql;

   CREATE TRIGGER trg_audit_logs_immutable
   BEFORE UPDATE OR DELETE ON audit_logs
   FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_tampering();
   ```

---

## 9. Model Responsibility Matrix

|   #    | Model Name           | Primary Responsibility                                 | Isolation Boundary  | Deletion Policy                  |
| :----: | :------------------- | :----------------------------------------------------- | :------------------ | :------------------------------- |
| **1**  | `Organization`       | Legal commercial entity, tax data, corporate umbrella  | Organization        | `RESTRICT` (Soft Delete)         |
| **2**  | `Workspace`          | Operational runtime tenant; owns subscription & vaults | Org / Workspace     | `RESTRICT` (Soft Delete)         |
| **3**  | `Branch`             | Physical store, warehouse, fulfillment hub             | Organization        | `RESTRICT` (Soft Delete)         |
| **4**  | `User`               | Global human identity, authentication credentials      | Global Platform     | `RESTRICT` (Soft Delete)         |
| **5**  | `OrganizationMember` | Employment / corporate affiliation junction            | Organization        | `RESTRICT` (Soft Delete)         |
| **6**  | `WorkspaceMember`    | Authorizes an org member to operate in a workspace     | Workspace           | `CASCADE` on Member delete       |
| **7**  | `Role`               | RBAC role definitions (system & custom tenant roles)   | Org / Global System | `RESTRICT`                       |
| **8**  | `Permission`         | Atomic functional authorization capabilities           | Global Platform     | `RESTRICT`                       |
| **9**  | `RolePermission`     | Role-to-permission mapping junction                    | Role                | `CASCADE` on Role delete         |
| **10** | `MemberRole`         | Member role assignment, optionally scoped to branch    | Org / Member        | `CASCADE` on Member delete       |
| **11** | `SubscriptionPlan`   | Catalog tiers (`STARTER`, `PRO`, `ENTERPRISE`)         | Global Platform     | `RESTRICT`                       |
| **12** | `Subscription`       | Active workspace subscription contract & status        | Workspace           | `RESTRICT`                       |
| **13** | `UsageRecord`        | Monthly quota consumption metrics                      | Workspace           | `RESTRICT`                       |
| **14** | `FileRecord`         | S3/Silo storage metadata, SHA-256 checksums            | Workspace           | `RESTRICT` (Soft Delete)         |
| **15** | `ImportJob`          | Ingestion pipeline state machine & row progress        | Workspace           | `CASCADE` (Hard Delete allowed)  |
| **16** | `ImportJobRowError`  | Granular spreadsheet row validation error details      | Workspace / Job     | `CASCADE` on Job delete          |
| **17** | `AuditLog`           | Append-only immutable compliance & activity trail      | Org / Workspace     | **IMMUTABLE** (No update/delete) |
| **18** | `Notification`       | User and workspace operational alert messages          | User / Workspace    | Soft Delete / Read Flag          |
| **19** | `IdempotencyKey`     | API retry deduplication and import locks               | Workspace           | TTL Expiry (Hard Delete)         |

---

## 10. Tenant Isolation Matrix

| Model                | Table Name              | Tenant Discriminator    | Database RLS Enabled | Force RLS | RLS Policy Condition                                                         |
| :------------------- | :---------------------- | :---------------------- | :------------------: | :-------: | :--------------------------------------------------------------------------- |
| `User`               | `users`                 | N/A (Global Identity)   |          No          |    No     | Application session filter                                                   |
| `SubscriptionPlan`   | `subscription_plans`    | N/A (Global Catalog)    |          No          |    No     | Public read-only                                                             |
| `Permission`         | `permissions`           | N/A (Global Registry)   |          No          |    No     | Public read-only                                                             |
| `Organization`       | `organizations`         | `id`                    |       **Yes**        |  **Yes**  | `id = current_app_org_id()`                                                  |
| `OrganizationMember` | `organization_members`  | `organization_id`       |       **Yes**        |  **Yes**  | `organization_id = current_app_org_id()`                                     |
| `Role`               | `roles`                 | `organization_id`       |       **Yes**        |  **Yes**  | `organization_id IS NULL OR organization_id = current_app_org_id()`          |
| `RolePermission`     | `role_permissions`      | Via `role_id`           |       **Yes**        |  **Yes**  | Via join on `roles.organization_id`                                          |
| `Branch`             | `branches`              | `organization_id`       |       **Yes**        |  **Yes**  | `organization_id = current_app_org_id()`                                     |
| `MemberRole`         | `member_roles`          | Via `member_id`         |       **Yes**        |  **Yes**  | Via join on `organization_members`                                           |
| `Workspace`          | `workspaces`            | `organization_id`, `id` |       **Yes**        |  **Yes**  | `organization_id = current_app_org_id() AND id = current_app_workspace_id()` |
| `WorkspaceMember`    | `workspace_members`     | `workspace_id`          |       **Yes**        |  **Yes**  | `workspace_id = current_app_workspace_id()`                                  |
| `Subscription`       | `subscriptions`         | `workspace_id`          |       **Yes**        |  **Yes**  | `workspace_id = current_app_workspace_id()`                                  |
| `UsageRecord`        | `usage_records`         | `workspace_id`          |       **Yes**        |  **Yes**  | `workspace_id = current_app_workspace_id()`                                  |
| `FileRecord`         | `file_records`          | `workspace_id`          |       **Yes**        |  **Yes**  | `workspace_id = current_app_workspace_id()`                                  |
| `ImportJob`          | `import_jobs`           | `workspace_id`          |       **Yes**        |  **Yes**  | `workspace_id = current_app_workspace_id()`                                  |
| `ImportJobRowError`  | `import_job_row_errors` | Via `import_job_id`     |       **Yes**        |  **Yes**  | Via join on `import_jobs.workspace_id`                                       |
| `AuditLog`           | `audit_logs`            | `organization_id`       |       **Yes**        |  **Yes**  | `organization_id = current_app_org_id()`                                     |
| `Notification`       | `notifications`         | `user_id`               |       **Yes**        |  **Yes**  | `user_id = current_app_user_id()`                                            |
| `IdempotencyKey`     | `idempotency_keys`      | `workspace_id`          |       **Yes**        |  **Yes**  | `workspace_id = current_app_workspace_id()`                                  |

---

## 11. MVP Scope Control & Future Modules

### 11.1 Features Included in MVP Scope

- Secure multi-factor authentication & password recovery.
- Organization, Workspace, and physical Branch management.
- Multi-tenant RBAC (System & Custom Roles, granular permissions).
- Data Vault with S3/Silo storage, SHA-256 integrity checks, and MIME validation.
- Excel/CSV tabular import pipeline with row-level validation reporting.
- Basic PDF document metadata storage.
- Import reconciliation and summary statistics.
- Executive analytics dashboard & KPI aggregates.
- AI Business Assistant context grounding.
- Workspace subscription state management & usage quota metering.
- Real-time in-app operational notifications.
- Immutable compliance audit logging with `X-Request-Id` tracing.
- Dual-locale support: Arabic (RTL) and English (LTR).

### 11.2 Features Strictly Excluded from MVP Scope (Future Expansion)

- Native Point of Sale (POS) cart/register operations.
- Warehouse stock replenishment, physical transfers, and lot/serial tracking.
- Automated supplier purchasing workflows and vendor bills.
- Multi-currency double-entry general ledger, journal entries, and tax returns.
- Predictive AI machine learning forecasts.

---

## 12. Architecture Decisions and Unresolved Questions

### 12.1 Approved Decisions

1. **Multi-Tenancy Engine**: PostgreSQL 16 shared-schema backed by kernel Row-Level Security (RLS) and Prisma Interactive Transactions (`SET LOCAL`).
2. **Subscription Ownership**: **Subscriptions belong to Workspaces (`workspace_id`)**, allowing organizations to operate multiple workspaces with independent billing tiers.
3. **Data Preservation**: Customer business data is **never purged** when subscriptions expire. Expired workspaces transition to a read-only grace period.
4. **Tenant Scoping**: All tenant-facing API requests and background worker jobs must carry an explicit, immutable tenant context (`organization_id`, `workspace_id`, `user_id`).
5. **Audit Immutability**: Normal application roles cannot update or delete records in `audit_logs`. Immutability is enforced at the database kernel level via triggers.
6. **Data Vault Checksums**: All file uploads mandate SHA-256 checksums for payload verification and duplicate detection.

### 12.2 Proposed Decisions (Awaiting Final User Confirmation)

1. **Branch Assignment**: Proposed that a physical `Branch` belongs to an `Organization` and can be optionally linked to `MemberRole` to restrict user operational access to specific physical stores.
2. **Workspace-Branch Mapping**: For MVP retail operations, branches belong directly to the Organization, with all branches visible across workspaces of that organization unless explicitly restricted by role.
3. **Partial Unique Indexes**: Enforce unique constraints on active records only (`WHERE deleted_at IS NULL`) via custom SQL migration.
4. **Worker Resiliency**: BullMQ workers process imports in transactional batches of 500 rows, logging granular failures to `import_job_row_errors` without aborting valid rows.

### 12.3 Unresolved Decisions Blocking Physical Schema Implementation

The following decisions must be explicitly confirmed before authoring `apps/api/prisma/schema.prisma` in Phase 2:

1. **Workspace-to-Branch Association**:
   - _Option A (Direct Org Ownership)_: Branches belong directly to `Organization`. Workspaces inherit all branches under the organization.
   - _Option B (Explicit Workspace-Branch Junction)_: Introduce a `workspace_branches` junction table allowing specific branches to be partitioned into specific workspaces.
   - _Architect Recommendation_: **Option A for MVP** (simplest for retail SMEs), while preserving the foreign key pattern for Option B in enterprise expansion.
2. **Superadmin Cross-Tenant Access Mechanism**:
   - _Option A (Database Bypass Role)_: Dedicated PostgreSQL superadmin role that bypasses RLS for platform support.
   - _Option B (Audit-Logged Session Elevation)_: Standard application connection setting `SET LOCAL app.is_superadmin = 'true'`, strictly guarded by support audit logging.
   - _Architect Recommendation_: **Option B** (prevents maintaining multiple Prisma connection pools and guarantees full audit trails).
3. **Default Currency & Language Settings**:
   - _Question_: Should currency (`USD`, `SAR`, `AED`) and default locale (`ar-SA`, `en-US`) live on the `Organization` or the `Workspace`?
   - _Architect Recommendation_: `Organization` defines the corporate currency/locale; `Branch` defines physical local store currency; `Workspace` inherits from Organization.

---

## 13. Recommended Implementation Sequence

1. **Phase 1 (Complete)**: Architecture alignment review and structural planning deliverable _(This Document)_.
2. **Phase 2 (Pending Approval of Unresolved Decisions)**:
   - Author the 19 models in `apps/api/prisma/schema.prisma`.
   - Validate with `npm run prisma:validate`.
3. **Phase 3**:
   - Generate baseline migration `init_platform_kernel` via `prisma migrate dev --create-only`.
   - Add custom PostgreSQL RLS policies, partial unique indexes, and audit immutability triggers to the generated migration SQL.
   - Apply migration to PostgreSQL 16 container.
4. **Phase 4**:
   - Author seed script `apps/api/prisma/seed.js` with deterministic system roles, permissions, baseline subscription plans, and development admin fixtures.
5. **Phase 5**:
   - Implement unit and integration tests verifying tenant isolation, RLS enforcement, and model relationships.
   - Execute test suites (`npm test`), verify formatting, and run linters.

---

_This document is ready for executive approval. No database modifications, migrations, or application code changes have been executed._

-- ==============================================================================
-- NORTHACTIVE — Normalized Analytics: ingested_records Table & RLS Policies
-- Stores normalized, queryable records extracted by northactive_worker from
-- Data Vault files, isolated per workspace via PostgreSQL RLS.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS "public"."ingested_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "import_job_id" UUID NOT NULL,
  "file_record_id" UUID NOT NULL,
  "domain" "public"."import_domain" NOT NULL,
  "row_index" INTEGER NOT NULL,
  "record_date" DATE,
  "category" VARCHAR(255),
  "metric_quantity" NUMERIC(18, 4),
  "metric_amount" NUMERIC(18, 4),
  "payload" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ingested_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ingested_records_workspace_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "ingested_records_job_workspace_composite_fkey"
    FOREIGN KEY ("import_job_id", "workspace_id")
    REFERENCES "public"."import_jobs"("id", "workspace_id")
    ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_ingested_records_ws_domain_date"
  ON "public"."ingested_records" ("workspace_id", "domain", "record_date");

CREATE INDEX IF NOT EXISTS "idx_ingested_records_ws_job"
  ON "public"."ingested_records" ("workspace_id", "import_job_id");

-- Privileges: worker writes normalized rows; app reads them under RLS
REVOKE ALL ON TABLE "public"."ingested_records" FROM PUBLIC;
GRANT SELECT ON TABLE "public"."ingested_records" TO northactive_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."ingested_records" TO northactive_worker;
GRANT ALL PRIVILEGES ON TABLE "public"."ingested_records" TO northactive_admin;

-- Row-Level Security
ALTER TABLE "public"."ingested_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ingested_records" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ingested_record_app_policy" ON "public"."ingested_records";
CREATE POLICY "ingested_record_app_policy" ON "public"."ingested_records"
  FOR SELECT
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id());

DROP POLICY IF EXISTS "ingested_record_worker_policy" ON "public"."ingested_records";
CREATE POLICY "ingested_record_worker_policy" ON "public"."ingested_records"
  FOR ALL
  TO northactive_worker
  USING ("workspace_id" = "public".effective_worker_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_worker_workspace_id());

-- ==============================================================================
-- NORTHACTIVE — Branch Biometric / Fingerprint Attendance Logs
-- ==============================================================================

CREATE TABLE IF NOT EXISTS "public"."branch_attendance_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL REFERENCES "public"."organizations"("id") ON DELETE CASCADE,
  "branch_id" UUID REFERENCES "public"."branches"("id") ON DELETE SET NULL,
  "member_id" UUID REFERENCES "public"."organization_members"("id") ON DELETE SET NULL,
  "employee_name" VARCHAR(160) NOT NULL,
  "device_user_id" VARCHAR(60),
  "event_type" VARCHAR(20) NOT NULL CHECK ("event_type" IN ('CHECK_IN', 'CHECK_OUT')),
  "source_connection_id" UUID REFERENCES "public"."webhook_connections"("id") ON DELETE SET NULL,
  "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "branch_attendance_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_branch_attendance_org_branch"
  ON "public"."branch_attendance_logs" ("organization_id", "branch_id", "recorded_at" DESC);

REVOKE ALL ON TABLE "public"."branch_attendance_logs" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."branch_attendance_logs" TO northactive_app, northactive_admin;
ALTER TABLE "public"."branch_attendance_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."branch_attendance_logs" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "branch_attendance_org_isolation_policy" ON "public"."branch_attendance_logs";
CREATE POLICY "branch_attendance_org_isolation_policy" ON "public"."branch_attendance_logs"
  FOR ALL
  TO northactive_app
  USING ("organization_id" = "public".effective_org_id())
  WITH CHECK ("organization_id" = "public".effective_org_id());

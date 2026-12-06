-- ==============================================================================
-- NORTHACTIVE — Branch Profiles (Manager, Phone, Address) & Member Permission Overrides
-- ==============================================================================

ALTER TABLE "public"."branches"
  ADD COLUMN IF NOT EXISTS "manager_member_id" UUID REFERENCES "public"."organization_members"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "phone" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "address" TEXT;

CREATE INDEX IF NOT EXISTS "idx_branches_manager_member"
  ON "public"."branches" ("manager_member_id");

CREATE TABLE IF NOT EXISTS "public"."member_permission_overrides" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL REFERENCES "public"."organizations"("id") ON DELETE CASCADE,
  "member_id" UUID NOT NULL REFERENCES "public"."organization_members"("id") ON DELETE CASCADE,
  "permission_code" VARCHAR(100) NOT NULL,
  "effect" VARCHAR(10) NOT NULL CHECK ("effect" IN ('ALLOW', 'DENY')),
  "updated_by" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "member_permission_overrides_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_permission_overrides_member_perm_key" UNIQUE ("member_id", "permission_code")
);

CREATE INDEX IF NOT EXISTS "idx_member_perm_overrides_org"
  ON "public"."member_permission_overrides" ("organization_id", "member_id");

REVOKE ALL ON TABLE "public"."member_permission_overrides" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."member_permission_overrides" TO northactive_app, northactive_admin;
ALTER TABLE "public"."member_permission_overrides" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."member_permission_overrides" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "member_perm_overrides_org_isolation_policy" ON "public"."member_permission_overrides";
CREATE POLICY "member_perm_overrides_org_isolation_policy" ON "public"."member_permission_overrides"
  FOR ALL
  TO northactive_app
  USING ("organization_id" = "public".effective_org_id())
  WITH CHECK ("organization_id" = "public".effective_org_id());

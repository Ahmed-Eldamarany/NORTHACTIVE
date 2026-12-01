-- ==============================================================================
-- NORTHACTIVE — Stage 3: Tenant Authorization & Workspace RLS Policies
-- Deliverable ID: TASK-003-STAGE3-WORKSPACE-AUTHORIZATION
-- ==============================================================================

-- 1. GRANT EXECUTE ON CONTEXT FUNCTIONS TO northactive_admin
-- Allows admin/support queries using effective_* context helpers without errors.
GRANT EXECUTE ON FUNCTION "public".effective_org_id() TO northactive_admin;
GRANT EXECUTE ON FUNCTION "public".effective_user_id() TO northactive_admin;
GRANT EXECUTE ON FUNCTION "public".effective_workspace_id() TO northactive_admin;

-- 2. SECURITY DEFINER AUTHORIZATION HELPER FUNCTIONS
-- Owned by northactive_auth_definer (BYPASSRLS) so RLS policies can evaluate
-- org-admin roles and workspace membership without recursive RLS evaluation.

CREATE OR REPLACE FUNCTION "public".is_org_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "public"."organization_members" om
    JOIN "public"."member_roles" mr
      ON mr."member_id" = om."id"
     AND mr."organization_id" = om."organization_id"
    JOIN "public"."roles" r
      ON r."id" = mr."role_id"
    WHERE om."organization_id" = "public".effective_org_id()
      AND om."user_id" = "public".effective_user_id()
      AND om."status" = 'ACTIVE'
      AND om."deleted_at" IS NULL
      AND mr."branch_id" IS NULL
      AND r."is_system" = true
      AND r."slug" IN ('owner', 'admin')
  );
$$;

ALTER FUNCTION "public".is_org_admin() OWNER TO northactive_auth_definer;
REVOKE ALL ON FUNCTION "public".is_org_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public".is_org_admin() TO northactive_app, northactive_admin;

CREATE OR REPLACE FUNCTION "public".is_workspace_member(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "public"."workspace_members" wm
    JOIN "public"."organization_members" om
      ON om."id" = wm."member_id"
     AND om."organization_id" = wm."organization_id"
    JOIN "public"."workspaces" w
      ON w."id" = wm."workspace_id"
     AND w."organization_id" = wm."organization_id"
    WHERE wm."workspace_id" = p_workspace_id
      AND wm."organization_id" = "public".effective_org_id()
      AND om."user_id" = "public".effective_user_id()
      AND om."status" = 'ACTIVE'
      AND om."deleted_at" IS NULL
      AND w."deleted_at" IS NULL
  );
$$;

ALTER FUNCTION "public".is_workspace_member(UUID) OWNER TO northactive_auth_definer;
REVOKE ALL ON FUNCTION "public".is_workspace_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public".is_workspace_member(UUID) TO northactive_app, northactive_admin;

-- 3. SPLIT RLS POLICIES FOR workspaces (SELECT / INSERT / UPDATE / DELETE)
-- Enforces:
-- - Org isolation via effective_org_id()
-- - Role/membership authorization via is_org_admin() or is_workspace_member(id)
-- - Pinned workspace isolation when app.requested_workspace_id is set

DROP POLICY IF EXISTS "workspace_isolation_policy" ON "workspaces";
DROP POLICY IF EXISTS "workspace_select_policy" ON "workspaces";
DROP POLICY IF EXISTS "workspace_insert_policy" ON "workspaces";
DROP POLICY IF EXISTS "workspace_update_policy" ON "workspaces";
DROP POLICY IF EXISTS "workspace_delete_policy" ON "workspaces";

CREATE POLICY "workspace_select_policy" ON "workspaces"
  FOR SELECT
  USING (
    "organization_id" = "public".effective_org_id()
    AND (
      "public".is_org_admin()
      OR "public".is_workspace_member("id")
    )
    AND (
      NULLIF(current_setting('app.requested_workspace_id', true), '') IS NULL
      OR "id" = "public".effective_workspace_id()
    )
  );

CREATE POLICY "workspace_insert_policy" ON "workspaces"
  FOR INSERT
  WITH CHECK (
    "organization_id" = "public".effective_org_id()
    AND "public".is_org_admin()
  );

CREATE POLICY "workspace_update_policy" ON "workspaces"
  FOR UPDATE
  USING (
    "organization_id" = "public".effective_org_id()
    AND "public".is_org_admin()
    AND (
      NULLIF(current_setting('app.requested_workspace_id', true), '') IS NULL
      OR "id" = "public".effective_workspace_id()
    )
  )
  WITH CHECK (
    "organization_id" = "public".effective_org_id()
    AND "public".is_org_admin()
    AND (
      NULLIF(current_setting('app.requested_workspace_id', true), '') IS NULL
      OR "id" = "public".effective_workspace_id()
    )
  );

CREATE POLICY "workspace_delete_policy" ON "workspaces"
  FOR DELETE
  USING (
    "organization_id" = "public".effective_org_id()
    AND "public".is_org_admin()
    AND (
      NULLIF(current_setting('app.requested_workspace_id', true), '') IS NULL
      OR "id" = "public".effective_workspace_id()
    )
  );

-- 4. SPLIT RLS POLICIES FOR workspace_members (SELECT / INSERT / DELETE)
-- Enforces:
-- - Org isolation via effective_org_id()
-- - SELECT: org admin or member of that workspace
-- - INSERT / DELETE: org admin only
-- - Pinned workspace isolation when app.requested_workspace_id is set

DROP POLICY IF EXISTS "workspace_member_isolation_policy" ON "workspace_members";
DROP POLICY IF EXISTS "workspace_member_select_policy" ON "workspace_members";
DROP POLICY IF EXISTS "workspace_member_insert_policy" ON "workspace_members";
DROP POLICY IF EXISTS "workspace_member_delete_policy" ON "workspace_members";

CREATE POLICY "workspace_member_select_policy" ON "workspace_members"
  FOR SELECT
  USING (
    "organization_id" = "public".effective_org_id()
    AND (
      "public".is_org_admin()
      OR "public".is_workspace_member("workspace_id")
    )
    AND (
      NULLIF(current_setting('app.requested_workspace_id', true), '') IS NULL
      OR "workspace_id" = "public".effective_workspace_id()
    )
  );

CREATE POLICY "workspace_member_insert_policy" ON "workspace_members"
  FOR INSERT
  WITH CHECK (
    "organization_id" = "public".effective_org_id()
    AND "public".is_org_admin()
    AND (
      NULLIF(current_setting('app.requested_workspace_id', true), '') IS NULL
      OR "workspace_id" = "public".effective_workspace_id()
    )
  );

CREATE POLICY "workspace_member_delete_policy" ON "workspace_members"
  FOR DELETE
  USING (
    "organization_id" = "public".effective_org_id()
    AND "public".is_org_admin()
    AND (
      NULLIF(current_setting('app.requested_workspace_id', true), '') IS NULL
      OR "workspace_id" = "public".effective_workspace_id()
    )
  );

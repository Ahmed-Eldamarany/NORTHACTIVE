-- ==============================================================================
-- NORTHACTIVE — Auth: Resolve User's Active Organizations on Login
-- Eliminates manual Organization ID entry during sign-in.
-- ==============================================================================

GRANT SELECT ON TABLE "public"."organizations" TO northactive_auth_definer;

CREATE OR REPLACE FUNCTION "public".auth_get_user_organizations(p_user_id UUID)
RETURNS TABLE(out_organization_id UUID, out_name VARCHAR, out_slug VARCHAR)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT o."id", o."name", o."slug"
  FROM "public"."organization_members" om
  JOIN "public"."organizations" o ON o."id" = om."organization_id"
  WHERE om."user_id" = p_user_id
    AND om."status" = 'ACTIVE'
    AND om."deleted_at" IS NULL
    AND o."deleted_at" IS NULL
  ORDER BY om."created_at" ASC;
$$;

ALTER FUNCTION "public".auth_get_user_organizations(UUID) OWNER TO northactive_auth_definer;
REVOKE ALL ON FUNCTION "public".auth_get_user_organizations(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public".auth_get_user_organizations(UUID) TO northactive_app, northactive_admin;

-- ==============================================================================
-- NORTHACTIVE — Data Vault: Safe Column SELECT Grants on import_jobs
-- Grants northactive_app SELECT on non-secret import_jobs columns needed by
-- Data Vault APIs while keeping job_secret_hash, active_claim_token, and
-- lease_expires_at restricted from northactive_app.
-- ==============================================================================

GRANT SELECT (domain, total_rows, created_at, updated_at) ON "public"."import_jobs" TO northactive_app;

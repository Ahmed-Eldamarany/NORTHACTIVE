-- ==============================================================================
-- NORTHACTIVE — Worker: Grant UPDATE (total_rows) on import_jobs
-- Allows northactive_worker to set total_rows during file ingestion while
-- preserving strict column-level isolation on lease/secret columns.
-- ==============================================================================

GRANT UPDATE (total_rows) ON "public"."import_jobs" TO northactive_worker;

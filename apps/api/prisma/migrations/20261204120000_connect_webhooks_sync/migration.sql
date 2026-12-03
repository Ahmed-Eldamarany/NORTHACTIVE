-- ==============================================================================
-- NORTHACTIVE — Connect Webhooks & Sync
-- Workspace-isolated webhook connections and inbound event logs with RLS.
-- ==============================================================================

-- 1. Webhook Connections
CREATE TABLE IF NOT EXISTS "public"."webhook_connections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "provider" VARCHAR(40) NOT NULL DEFAULT 'custom',
  "webhook_token" VARCHAR(64) NOT NULL,
  "signing_secret" VARCHAR(128) NOT NULL,
  "target_branch_id" UUID,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "last_event_at" TIMESTAMPTZ(6),
  "created_by" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "webhook_connections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "webhook_connections_webhook_token_key" UNIQUE ("webhook_token"),
  CONSTRAINT "webhook_connections_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id")
    ON DELETE CASCADE,
  CONSTRAINT "webhook_connections_target_branch_id_fkey"
    FOREIGN KEY ("target_branch_id") REFERENCES "public"."branches"("id")
    ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "idx_webhook_connections_ws_created_at"
  ON "public"."webhook_connections" ("workspace_id", "created_at" DESC);

-- 2. Webhook Events
CREATE TABLE IF NOT EXISTS "public"."webhook_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "connection_id" UUID NOT NULL,
  "provider" VARCHAR(40) NOT NULL,
  "event_type" VARCHAR(100) NOT NULL,
  "external_event_id" VARCHAR(160),
  "status" VARCHAR(32) NOT NULL DEFAULT 'received',
  "signature_valid" BOOLEAN NOT NULL DEFAULT false,
  "payload" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "result_summary" JSONB,
  "error_message" TEXT,
  "processed_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "webhook_events_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id")
    ON DELETE CASCADE,
  CONSTRAINT "webhook_events_connection_id_fkey"
    FOREIGN KEY ("connection_id") REFERENCES "public"."webhook_connections"("id")
    ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_webhook_events_idempotency"
  ON "public"."webhook_events" ("connection_id", "external_event_id")
  WHERE "external_event_id" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_webhook_events_ws_created_at"
  ON "public"."webhook_events" ("workspace_id", "created_at" DESC);

-- ==============================================================================
-- Privileges & Row-Level Security
-- ==============================================================================

REVOKE ALL ON TABLE "public"."webhook_connections" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."webhook_connections" TO northactive_app, northactive_admin;
ALTER TABLE "public"."webhook_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."webhook_connections" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "webhook_connections_workspace_isolation_policy" ON "public"."webhook_connections";
CREATE POLICY "webhook_connections_workspace_isolation_policy" ON "public"."webhook_connections"
  FOR ALL
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_workspace_id());

REVOKE ALL ON TABLE "public"."webhook_events" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."webhook_events" TO northactive_app, northactive_admin;
ALTER TABLE "public"."webhook_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."webhook_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "webhook_events_workspace_isolation_policy" ON "public"."webhook_events";
CREATE POLICY "webhook_events_workspace_isolation_policy" ON "public"."webhook_events"
  FOR ALL
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_workspace_id());

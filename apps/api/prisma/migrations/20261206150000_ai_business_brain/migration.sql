-- ==============================================================================
-- NORTHACTIVE — AI Business Brain Profile & Persistent Chat Memory
-- ==============================================================================

CREATE TABLE IF NOT EXISTS "public"."workspace_ai_profiles" (
  "workspace_id" UUID NOT NULL REFERENCES "public"."workspaces"("id") ON DELETE CASCADE,
  "organization_id" UUID NOT NULL REFERENCES "public"."organizations"("id") ON DELETE CASCADE,
  "business_type" VARCHAR(200),
  "products_services" TEXT,
  "target_customers" TEXT,
  "business_goals" TEXT,
  "learned_notes" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "workspace_ai_profiles_pkey" PRIMARY KEY ("workspace_id")
);

REVOKE ALL ON TABLE "public"."workspace_ai_profiles" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."workspace_ai_profiles" TO northactive_app, northactive_admin;
ALTER TABLE "public"."workspace_ai_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."workspace_ai_profiles" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workspace_ai_profiles_ws_isolation" ON "public"."workspace_ai_profiles";
CREATE POLICY "workspace_ai_profiles_ws_isolation" ON "public"."workspace_ai_profiles"
  FOR ALL
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_workspace_id());

CREATE TABLE IF NOT EXISTS "public"."ai_chat_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL REFERENCES "public"."workspaces"("id") ON DELETE CASCADE,
  "organization_id" UUID NOT NULL REFERENCES "public"."organizations"("id") ON DELETE CASCADE,
  "user_id" UUID REFERENCES "public"."users"("id") ON DELETE SET NULL,
  "role" VARCHAR(20) NOT NULL CHECK ("role" IN ('user', 'assistant')),
  "content" TEXT NOT NULL,
  "mode" VARCHAR(40),
  "citations" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ai_chat_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_ai_chat_messages_ws_created"
  ON "public"."ai_chat_messages" ("workspace_id", "created_at" ASC);

REVOKE ALL ON TABLE "public"."ai_chat_messages" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."ai_chat_messages" TO northactive_app, northactive_admin;
ALTER TABLE "public"."ai_chat_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ai_chat_messages" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_chat_messages_ws_isolation" ON "public"."ai_chat_messages";
CREATE POLICY "ai_chat_messages_ws_isolation" ON "public"."ai_chat_messages"
  FOR ALL
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_workspace_id());

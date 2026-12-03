-- ==============================================================================
-- NORTHACTIVE — Inventory, Sales Orders & Branch Transfers
-- Workspace-isolated operational tables with PostgreSQL RLS for northactive_app.
-- ==============================================================================

-- 1. Products
CREATE TABLE IF NOT EXISTS "public"."products" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "sku" VARCHAR(100) NOT NULL,
  "name" VARCHAR(255) NOT NULL,
  "unit_price" NUMERIC(18, 4) NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),

  CONSTRAINT "products_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "products_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id")
    ON DELETE CASCADE,
  CONSTRAINT "products_workspace_id_sku_key" UNIQUE ("workspace_id", "sku")
);

CREATE INDEX IF NOT EXISTS "idx_products_ws_active"
  ON "public"."products" ("workspace_id", "deleted_at");

-- 2. Branch Inventory
CREATE TABLE IF NOT EXISTS "public"."branch_inventory" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "quantity" NUMERIC(18, 4) NOT NULL DEFAULT 0,
  "reorder_level" NUMERIC(18, 4) NOT NULL DEFAULT 5,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "branch_inventory_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "branch_inventory_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id")
    ON DELETE CASCADE,
  CONSTRAINT "branch_inventory_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id")
    ON DELETE CASCADE,
  CONSTRAINT "branch_inventory_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
    ON DELETE CASCADE,
  CONSTRAINT "branch_inventory_quantity_check" CHECK ("quantity" >= 0),
  CONSTRAINT "branch_inventory_ws_branch_product_key" UNIQUE ("workspace_id", "branch_id", "product_id")
);

CREATE INDEX IF NOT EXISTS "idx_branch_inventory_ws_branch"
  ON "public"."branch_inventory" ("workspace_id", "branch_id");

-- 3. Sales Orders
CREATE TABLE IF NOT EXISTS "public"."sales_orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "quantity" NUMERIC(18, 4) NOT NULL,
  "unit_price" NUMERIC(18, 4) NOT NULL,
  "total_amount" NUMERIC(18, 4) NOT NULL,
  "sold_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by_user_id" UUID,

  CONSTRAINT "sales_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sales_orders_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id")
    ON DELETE CASCADE,
  CONSTRAINT "sales_orders_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id")
    ON DELETE RESTRICT,
  CONSTRAINT "sales_orders_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
    ON DELETE RESTRICT,
  CONSTRAINT "sales_orders_quantity_check" CHECK ("quantity" > 0)
);

CREATE INDEX IF NOT EXISTS "idx_sales_orders_ws_sold_at"
  ON "public"."sales_orders" ("workspace_id", "sold_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_sales_orders_ws_branch"
  ON "public"."sales_orders" ("workspace_id", "branch_id");

-- 4. Branch Transfers
CREATE TABLE IF NOT EXISTS "public"."branch_transfers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "from_branch_id" UUID NOT NULL,
  "to_branch_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "quantity" NUMERIC(18, 4) NOT NULL,
  "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(6),

  CONSTRAINT "branch_transfers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "branch_transfers_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id")
    ON DELETE CASCADE,
  CONSTRAINT "branch_transfers_from_branch_id_fkey"
    FOREIGN KEY ("from_branch_id") REFERENCES "public"."branches"("id")
    ON DELETE RESTRICT,
  CONSTRAINT "branch_transfers_to_branch_id_fkey"
    FOREIGN KEY ("to_branch_id") REFERENCES "public"."branches"("id")
    ON DELETE RESTRICT,
  CONSTRAINT "branch_transfers_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
    ON DELETE RESTRICT,
  CONSTRAINT "branch_transfers_quantity_check" CHECK ("quantity" > 0),
  CONSTRAINT "branch_transfers_different_branches_check" CHECK ("from_branch_id" <> "to_branch_id")
);

CREATE INDEX IF NOT EXISTS "idx_branch_transfers_ws_created_at"
  ON "public"."branch_transfers" ("workspace_id", "created_at" DESC);

-- ==============================================================================
-- Privileges & Row-Level Security
-- ==============================================================================

REVOKE ALL ON TABLE "public"."products" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."products" TO northactive_app, northactive_admin;
ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."products" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "products_workspace_isolation_policy" ON "public"."products";
CREATE POLICY "products_workspace_isolation_policy" ON "public"."products"
  FOR ALL
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_workspace_id());

REVOKE ALL ON TABLE "public"."branch_inventory" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."branch_inventory" TO northactive_app, northactive_admin;
ALTER TABLE "public"."branch_inventory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."branch_inventory" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "branch_inventory_workspace_isolation_policy" ON "public"."branch_inventory";
CREATE POLICY "branch_inventory_workspace_isolation_policy" ON "public"."branch_inventory"
  FOR ALL
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_workspace_id());

REVOKE ALL ON TABLE "public"."sales_orders" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."sales_orders" TO northactive_app, northactive_admin;
ALTER TABLE "public"."sales_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."sales_orders" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sales_orders_workspace_isolation_policy" ON "public"."sales_orders";
CREATE POLICY "sales_orders_workspace_isolation_policy" ON "public"."sales_orders"
  FOR ALL
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_workspace_id());

REVOKE ALL ON TABLE "public"."branch_transfers" FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."branch_transfers" TO northactive_app, northactive_admin;
ALTER TABLE "public"."branch_transfers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."branch_transfers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "branch_transfers_workspace_isolation_policy" ON "public"."branch_transfers";
CREATE POLICY "branch_transfers_workspace_isolation_policy" ON "public"."branch_transfers"
  FOR ALL
  TO northactive_app
  USING ("workspace_id" = "public".effective_workspace_id())
  WITH CHECK ("workspace_id" = "public".effective_workspace_id());

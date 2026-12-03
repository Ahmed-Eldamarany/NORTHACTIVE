import { AppError, BadRequestError, HTTP_STATUS, NotFoundError } from '@northactive/shared';
import { runInTenantContext } from '../../config/database.js';

function mapProduct(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id ?? row.workspaceId,
    sku: row.sku,
    name: row.name,
    unitPrice: Number(row.unit_price ?? row.unitPrice),
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt
  };
}

function mapInventory(row) {
  const quantity = Number(row.quantity);
  const reorderLevel = Number(row.reorder_level ?? row.reorderLevel);
  return {
    id: row.id,
    workspaceId: row.workspace_id ?? row.workspaceId,
    branchId: row.branch_id ?? row.branchId,
    branchName: row.branchName,
    branchCode: row.branchCode,
    productId: row.product_id ?? row.productId,
    sku: row.sku,
    productName: row.productName,
    unitPrice: Number(row.unit_price ?? row.unitPrice),
    quantity,
    reorderLevel,
    lowStock: quantity <= reorderLevel,
    updatedAt: row.updated_at ?? row.updatedAt
  };
}

function mapSale(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id ?? row.workspaceId,
    branchId: row.branch_id ?? row.branchId,
    branchName: row.branchName ?? null,
    branchCode: row.branchCode ?? null,
    productId: row.product_id ?? row.productId,
    sku: row.sku ?? null,
    productName: row.productName ?? null,
    quantity: Number(row.quantity),
    unitPrice: Number(row.unit_price ?? row.unitPrice),
    totalAmount: Number(row.total_amount ?? row.totalAmount),
    soldAt: row.sold_at ?? row.soldAt,
    createdByUserId: row.created_by_user_id ?? row.createdByUserId ?? null
  };
}

function mapTransfer(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id ?? row.workspaceId,
    fromBranchId: row.from_branch_id ?? row.fromBranchId,
    fromBranchName: row.fromBranchName ?? null,
    fromBranchCode: row.fromBranchCode ?? null,
    toBranchId: row.to_branch_id ?? row.toBranchId,
    toBranchName: row.toBranchName ?? null,
    toBranchCode: row.toBranchCode ?? null,
    productId: row.product_id ?? row.productId,
    sku: row.sku ?? null,
    productName: row.productName ?? null,
    quantity: Number(row.quantity),
    status: row.status,
    createdAt: row.created_at ?? row.createdAt,
    completedAt: row.completed_at ?? row.completedAt ?? null
  };
}

async function assertBranchExists(tx, branchId, label = 'Branch') {
  const rows = await tx.$queryRaw`
    SELECT "id"
    FROM "public"."branches"
    WHERE "id" = ${branchId}::uuid
      AND "deleted_at" IS NULL
  `;
  if (!rows[0]) {
    throw new NotFoundError(`${label} not found`);
  }
  return rows[0];
}

async function assertProductExists(tx, productId) {
  const rows = await tx.$queryRaw`
    SELECT "id", "unit_price"
    FROM "public"."products"
    WHERE "id" = ${productId}::uuid
      AND "deleted_at" IS NULL
  `;
  if (!rows[0]) {
    throw new NotFoundError('Product not found');
  }
  return rows[0];
}

export class CommerceService {
  static async listProducts(ctx) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          "id",
          "workspace_id",
          "sku",
          "name",
          "unit_price",
          "created_at",
          "updated_at"
        FROM "public"."products"
        WHERE "deleted_at" IS NULL
        ORDER BY "created_at" DESC
      `;
      return rows.map(mapProduct);
    });
  }

  static async createProduct(ctx, data) {
    try {
      return await runInTenantContext(ctx, async (tx) => {
        const rows = await tx.$queryRaw`
          INSERT INTO "public"."products" ("workspace_id", "sku", "name", "unit_price")
          VALUES (${ctx.workspaceId}::uuid, ${data.sku}, ${data.name}, ${data.unitPrice})
          RETURNING "id", "workspace_id", "sku", "name", "unit_price", "created_at", "updated_at"
        `;
        return mapProduct(rows[0]);
      });
    } catch (err) {
      if (err?.code === 'P2002' || err?.meta?.code === '23505') {
        throw new AppError('Product SKU already exists in this workspace', HTTP_STATUS.CONFLICT, 'CONFLICT');
      }
      throw err;
    }
  }

  static async listInventory(ctx) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          bi."id",
          bi."workspace_id",
          bi."branch_id",
          b."name" AS "branchName",
          b."code" AS "branchCode",
          bi."product_id",
          p."sku",
          p."name" AS "productName",
          p."unit_price",
          bi."quantity",
          bi."reorder_level",
          bi."updated_at"
        FROM "public"."branch_inventory" bi
        JOIN "public"."branches" b ON b."id" = bi."branch_id"
        JOIN "public"."products" p ON p."id" = bi."product_id"
        WHERE b."deleted_at" IS NULL
          AND p."deleted_at" IS NULL
        ORDER BY b."name" ASC, p."name" ASC
      `;
      return rows.map(mapInventory);
    });
  }

  static async upsertInventory(ctx, data) {
    return runInTenantContext(ctx, async (tx) => {
      await assertBranchExists(tx, data.branchId);
      await assertProductExists(tx, data.productId);

      if (data.reorderLevel !== undefined) {
        await tx.$executeRaw`
          INSERT INTO "public"."branch_inventory" (
            "workspace_id", "branch_id", "product_id", "quantity", "reorder_level", "updated_at"
          )
          VALUES (
            ${ctx.workspaceId}::uuid,
            ${data.branchId}::uuid,
            ${data.productId}::uuid,
            ${data.quantity},
            ${data.reorderLevel},
            CURRENT_TIMESTAMP
          )
          ON CONFLICT ("workspace_id", "branch_id", "product_id")
          DO UPDATE SET
            "quantity" = EXCLUDED."quantity",
            "reorder_level" = EXCLUDED."reorder_level",
            "updated_at" = CURRENT_TIMESTAMP
        `;
      } else {
        await tx.$executeRaw`
          INSERT INTO "public"."branch_inventory" (
            "workspace_id", "branch_id", "product_id", "quantity", "updated_at"
          )
          VALUES (
            ${ctx.workspaceId}::uuid,
            ${data.branchId}::uuid,
            ${data.productId}::uuid,
            ${data.quantity},
            CURRENT_TIMESTAMP
          )
          ON CONFLICT ("workspace_id", "branch_id", "product_id")
          DO UPDATE SET
            "quantity" = EXCLUDED."quantity",
            "updated_at" = CURRENT_TIMESTAMP
        `;
      }

      const rows = await tx.$queryRaw`
        SELECT
          bi."id",
          bi."workspace_id",
          bi."branch_id",
          b."name" AS "branchName",
          b."code" AS "branchCode",
          bi."product_id",
          p."sku",
          p."name" AS "productName",
          p."unit_price",
          bi."quantity",
          bi."reorder_level",
          bi."updated_at"
        FROM "public"."branch_inventory" bi
        JOIN "public"."branches" b ON b."id" = bi."branch_id"
        JOIN "public"."products" p ON p."id" = bi."product_id"
        WHERE bi."workspace_id" = ${ctx.workspaceId}::uuid
          AND bi."branch_id" = ${data.branchId}::uuid
          AND bi."product_id" = ${data.productId}::uuid
      `;
      return mapInventory(rows[0]);
    });
  }

  static async listSales(ctx) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          so."id",
          so."workspace_id",
          so."branch_id",
          b."name" AS "branchName",
          b."code" AS "branchCode",
          so."product_id",
          p."sku",
          p."name" AS "productName",
          so."quantity",
          so."unit_price",
          so."total_amount",
          so."sold_at",
          so."created_by_user_id"
        FROM "public"."sales_orders" so
        JOIN "public"."branches" b ON b."id" = so."branch_id"
        JOIN "public"."products" p ON p."id" = so."product_id"
        ORDER BY so."sold_at" DESC
      `;
      return rows.map(mapSale);
    });
  }

  static async createSale(ctx, data) {
    return runInTenantContext(ctx, async (tx) => {
      await assertBranchExists(tx, data.branchId);
      const product = await assertProductExists(tx, data.productId);

      const deducted = await tx.$queryRaw`
        UPDATE "public"."branch_inventory"
        SET
          "quantity" = "quantity" - ${data.quantity},
          "updated_at" = CURRENT_TIMESTAMP
        WHERE "workspace_id" = ${ctx.workspaceId}::uuid
          AND "branch_id" = ${data.branchId}::uuid
          AND "product_id" = ${data.productId}::uuid
          AND "quantity" >= ${data.quantity}
        RETURNING "id"
      `;

      if (deducted.length === 0) {
        throw new BadRequestError('Insufficient stock at branch for this product');
      }

      const unitPrice = Number(product.unit_price);
      const totalAmount = Number((unitPrice * data.quantity).toFixed(4));

      const inserted = await tx.$queryRaw`
        INSERT INTO "public"."sales_orders" (
          "workspace_id",
          "branch_id",
          "product_id",
          "quantity",
          "unit_price",
          "total_amount",
          "created_by_user_id"
        )
        VALUES (
          ${ctx.workspaceId}::uuid,
          ${data.branchId}::uuid,
          ${data.productId}::uuid,
          ${data.quantity},
          ${unitPrice},
          ${totalAmount},
          ${ctx.userId}::uuid
        )
        RETURNING "id"
      `;

      const rows = await tx.$queryRaw`
        SELECT
          so."id",
          so."workspace_id",
          so."branch_id",
          b."name" AS "branchName",
          b."code" AS "branchCode",
          so."product_id",
          p."sku",
          p."name" AS "productName",
          so."quantity",
          so."unit_price",
          so."total_amount",
          so."sold_at",
          so."created_by_user_id"
        FROM "public"."sales_orders" so
        JOIN "public"."branches" b ON b."id" = so."branch_id"
        JOIN "public"."products" p ON p."id" = so."product_id"
        WHERE so."id" = ${inserted[0].id}::uuid
      `;
      return mapSale(rows[0]);
    });
  }

  static async listTransfers(ctx) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          bt."id",
          bt."workspace_id",
          bt."from_branch_id",
          fb."name" AS "fromBranchName",
          fb."code" AS "fromBranchCode",
          bt."to_branch_id",
          tb."name" AS "toBranchName",
          tb."code" AS "toBranchCode",
          bt."product_id",
          p."sku",
          p."name" AS "productName",
          bt."quantity",
          bt."status",
          bt."created_at",
          bt."completed_at"
        FROM "public"."branch_transfers" bt
        JOIN "public"."branches" fb ON fb."id" = bt."from_branch_id"
        JOIN "public"."branches" tb ON tb."id" = bt."to_branch_id"
        JOIN "public"."products" p ON p."id" = bt."product_id"
        ORDER BY bt."created_at" DESC
      `;
      return rows.map(mapTransfer);
    });
  }

  static async createTransfer(ctx, data) {
    return runInTenantContext(ctx, async (tx) => {
      await assertBranchExists(tx, data.fromBranchId, 'Source branch');
      await assertBranchExists(tx, data.toBranchId, 'Destination branch');
      await assertProductExists(tx, data.productId);

      const inserted = await tx.$queryRaw`
        INSERT INTO "public"."branch_transfers" (
          "workspace_id",
          "from_branch_id",
          "to_branch_id",
          "product_id",
          "quantity",
          "status"
        )
        VALUES (
          ${ctx.workspaceId}::uuid,
          ${data.fromBranchId}::uuid,
          ${data.toBranchId}::uuid,
          ${data.productId}::uuid,
          ${data.quantity},
          'PENDING'
        )
        RETURNING "id"
      `;

      const rows = await tx.$queryRaw`
        SELECT
          bt."id",
          bt."workspace_id",
          bt."from_branch_id",
          fb."name" AS "fromBranchName",
          fb."code" AS "fromBranchCode",
          bt."to_branch_id",
          tb."name" AS "toBranchName",
          tb."code" AS "toBranchCode",
          bt."product_id",
          p."sku",
          p."name" AS "productName",
          bt."quantity",
          bt."status",
          bt."created_at",
          bt."completed_at"
        FROM "public"."branch_transfers" bt
        JOIN "public"."branches" fb ON fb."id" = bt."from_branch_id"
        JOIN "public"."branches" tb ON tb."id" = bt."to_branch_id"
        JOIN "public"."products" p ON p."id" = bt."product_id"
        WHERE bt."id" = ${inserted[0].id}::uuid
      `;
      return mapTransfer(rows[0]);
    });
  }

  static async completeTransfer(ctx, transferId) {
    return runInTenantContext(ctx, async (tx) => {
      const existingRows = await tx.$queryRaw`
        SELECT "id", "from_branch_id", "to_branch_id", "product_id", "quantity", "status"
        FROM "public"."branch_transfers"
        WHERE "id" = ${transferId}::uuid
        FOR UPDATE
      `;
      const transfer = existingRows[0];
      if (!transfer) {
        throw new NotFoundError('Branch transfer not found');
      }
      if (transfer.status !== 'PENDING') {
        throw new BadRequestError('Transfer has already been completed');
      }

      const transferQty = Number(transfer.quantity);

      const deducted = await tx.$queryRaw`
        UPDATE "public"."branch_inventory"
        SET
          "quantity" = "quantity" - ${transferQty},
          "updated_at" = CURRENT_TIMESTAMP
        WHERE "workspace_id" = ${ctx.workspaceId}::uuid
          AND "branch_id" = ${transfer.from_branch_id}::uuid
          AND "product_id" = ${transfer.product_id}::uuid
          AND "quantity" >= ${transferQty}
        RETURNING "id"
      `;

      if (deducted.length === 0) {
        throw new BadRequestError('Insufficient stock at source branch to complete transfer');
      }

      await tx.$executeRaw`
        INSERT INTO "public"."branch_inventory" (
          "workspace_id", "branch_id", "product_id", "quantity", "updated_at"
        )
        VALUES (
          ${ctx.workspaceId}::uuid,
          ${transfer.to_branch_id}::uuid,
          ${transfer.product_id}::uuid,
          ${transferQty},
          CURRENT_TIMESTAMP
        )
        ON CONFLICT ("workspace_id", "branch_id", "product_id")
        DO UPDATE SET
          "quantity" = "public"."branch_inventory"."quantity" + EXCLUDED."quantity",
          "updated_at" = CURRENT_TIMESTAMP
      `;

      await tx.$executeRaw`
        UPDATE "public"."branch_transfers"
        SET
          "status" = 'COMPLETED',
          "completed_at" = CURRENT_TIMESTAMP
        WHERE "id" = ${transferId}::uuid
      `;

      const rows = await tx.$queryRaw`
        SELECT
          bt."id",
          bt."workspace_id",
          bt."from_branch_id",
          fb."name" AS "fromBranchName",
          fb."code" AS "fromBranchCode",
          bt."to_branch_id",
          tb."name" AS "toBranchName",
          tb."code" AS "toBranchCode",
          bt."product_id",
          p."sku",
          p."name" AS "productName",
          bt."quantity",
          bt."status",
          bt."created_at",
          bt."completed_at"
        FROM "public"."branch_transfers" bt
        JOIN "public"."branches" fb ON fb."id" = bt."from_branch_id"
        JOIN "public"."branches" tb ON tb."id" = bt."to_branch_id"
        JOIN "public"."products" p ON p."id" = bt."product_id"
        WHERE bt."id" = ${transferId}::uuid
      `;
      return mapTransfer(rows[0]);
    });
  }
}

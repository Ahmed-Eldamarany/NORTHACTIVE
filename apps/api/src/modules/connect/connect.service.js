import crypto from 'node:crypto';
import { AppError, HTTP_STATUS, NotFoundError } from '@northactive/shared';
import { getPrismaClient, runInTenantContext } from '../../config/database.js';

function maskSigningSecret(secret) {
  if (!secret) return null;
  if (secret.length <= 4) return '****';
  return `****${secret.slice(-4)}`;
}

function generateWebhookToken() {
  return `na_wh_${crypto.randomBytes(20).toString('hex')}`;
}

function generateSigningSecret() {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyWebhookSignature(req, signingSecret) {
  const headerVal =
    req.get('x-northactive-signature') ||
    req.get('x-shopify-hmac-sha256') ||
    req.get('x-wc-webhook-signature') ||
    '';

  const sig = headerVal.trim();
  if (!sig) return false;

  const rawBuf = Buffer.isBuffer(req.rawBody)
    ? req.rawBody
    : Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');

  const expectedDigest = crypto.createHmac('sha256', signingSecret).update(rawBuf).digest();
  const expectedHex = expectedDigest.toString('hex');
  const expectedBase64 = expectedDigest.toString('base64');

  if (sig.toLowerCase().startsWith('sha256=')) {
    const providedHex = sig.slice(7).trim().toLowerCase();
    return safeEqualStrings(providedHex, expectedHex);
  }

  return safeEqualStrings(sig.toLowerCase(), expectedHex) || safeEqualStrings(sig, expectedBase64);
}

function mapConnection(row, { maskSecret = true } = {}) {
  return {
    id: row.id,
    workspaceId: row.workspace_id ?? row.workspaceId,
    name: row.name,
    provider: row.provider,
    webhook_token: row.webhook_token,
    ingest_path: `/api/v1/connect/ingest/${row.webhook_token}`,
    signing_secret: maskSecret ? maskSigningSecret(row.signing_secret) : row.signing_secret,
    targetBranchId: row.target_branch_id ?? null,
    targetBranchName: row.targetBranchName ?? null,
    isActive: Boolean(row.is_active),
    lastEventAt: row.last_event_at ?? null,
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    connectionId: row.connection_id,
    connectionName: row.connectionName ?? null,
    provider: row.provider,
    eventType: row.event_type,
    externalEventId: row.external_event_id ?? null,
    status: row.status,
    signatureValid: Boolean(row.signature_valid),
    payload: row.payload ?? {},
    resultSummary: row.result_summary ?? null,
    errorMessage: row.error_message ?? null,
    processedAt: row.processed_at ?? null,
    createdAt: row.created_at
  };
}

async function assertBranchExists(tx, branchId) {
  const rows = await tx.$queryRaw`
    SELECT "id", "name"
    FROM "public"."branches"
    WHERE "id" = ${branchId}::uuid
      AND "deleted_at" IS NULL
  `;
  if (!rows[0]) {
    throw new NotFoundError('Target branch not found');
  }
  return rows[0];
}

async function processOrderCreated(tx, { workspaceId, connection, payload, userId }) {
  const sku = payload?.sku || payload?.items?.[0]?.sku || payload?.line_items?.[0]?.sku || null;
  const rawQty = payload?.quantity ?? payload?.items?.[0]?.quantity ?? payload?.line_items?.[0]?.quantity ?? 1;
  const quantity = Number(rawQty);
  const branchId = payload?.branchId || connection.target_branch_id || null;

  if (!sku) {
    return {
      status: 'ignored',
      resultSummary: { action: 'order.created', reason: 'No SKU found in payload' },
      errorMessage: null
    };
  }
  if (!branchId) {
    return {
      status: 'ignored',
      resultSummary: { action: 'order.created', reason: 'No branchId in payload or default targetBranchId on connection' },
      errorMessage: null
    };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return {
      status: 'failed',
      resultSummary: null,
      errorMessage: 'Order quantity must be greater than zero'
    };
  }

  const productRows = await tx.$queryRaw`
    SELECT "id", "sku", "unit_price"
    FROM "public"."products"
    WHERE "workspace_id" = ${workspaceId}::uuid
      AND "sku" = ${String(sku)}
      AND "deleted_at" IS NULL
    LIMIT 1
  `;
  const product = productRows[0];
  if (!product) {
    return {
      status: 'ignored',
      resultSummary: { action: 'order.created', reason: `Product SKU "${sku}" not found in workspace` },
      errorMessage: null
    };
  }

  const branchRows = await tx.$queryRaw`
    SELECT "id"
    FROM "public"."branches"
    WHERE "id" = ${branchId}::uuid
      AND "deleted_at" IS NULL
    LIMIT 1
  `;
  if (!branchRows[0]) {
    return {
      status: 'failed',
      resultSummary: null,
      errorMessage: 'Target branch not found'
    };
  }

  const deducted = await tx.$queryRaw`
    UPDATE "public"."branch_inventory"
    SET "quantity" = "quantity" - ${quantity}, "updated_at" = CURRENT_TIMESTAMP
    WHERE "workspace_id" = ${workspaceId}::uuid
      AND "branch_id" = ${branchId}::uuid
      AND "product_id" = ${product.id}::uuid
      AND "quantity" >= ${quantity}
    RETURNING "quantity"
  `;

  const unitPrice =
    payload?.unitPrice != null && Number.isFinite(Number(payload.unitPrice))
      ? Number(payload.unitPrice)
      : Number(product.unit_price);
  const totalAmount = Number((unitPrice * quantity).toFixed(4));

  const saleRows = await tx.$queryRaw`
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
      ${workspaceId}::uuid,
      ${branchId}::uuid,
      ${product.id}::uuid,
      ${quantity},
      ${unitPrice},
      ${totalAmount},
      ${userId ?? null}::uuid
    )
    RETURNING "id"
  `;

  return {
    status: 'processed',
    resultSummary: {
      action: 'sales_order.created',
      salesOrderId: saleRows[0].id,
      sku: product.sku,
      productId: product.id,
      branchId,
      quantity,
      totalAmount,
      inventoryDeducted: deducted.length > 0
    },
    errorMessage: null
  };
}

async function processInventoryUpdated(tx, { workspaceId, connection, payload }) {
  const sku = payload?.sku || null;
  const branchId = payload?.branchId || connection.target_branch_id || null;
  const quantity = Number(payload?.quantity);

  if (!sku || !branchId || !Number.isFinite(quantity) || quantity < 0) {
    return {
      status: 'ignored',
      resultSummary: { action: 'inventory.updated', reason: 'Missing sku, branchId, or valid quantity' },
      errorMessage: null
    };
  }

  const productRows = await tx.$queryRaw`
    SELECT "id", "sku"
    FROM "public"."products"
    WHERE "workspace_id" = ${workspaceId}::uuid
      AND "sku" = ${String(sku)}
      AND "deleted_at" IS NULL
    LIMIT 1
  `;
  const product = productRows[0];
  if (!product) {
    return {
      status: 'ignored',
      resultSummary: { action: 'inventory.updated', reason: `Product SKU "${sku}" not found in workspace` },
      errorMessage: null
    };
  }

  const branchRows = await tx.$queryRaw`
    SELECT "id"
    FROM "public"."branches"
    WHERE "id" = ${branchId}::uuid
      AND "deleted_at" IS NULL
    LIMIT 1
  `;
  if (!branchRows[0]) {
    return {
      status: 'failed',
      resultSummary: null,
      errorMessage: 'Target branch not found'
    };
  }

  await tx.$executeRaw`
    INSERT INTO "public"."branch_inventory" (
      "workspace_id", "branch_id", "product_id", "quantity", "updated_at"
    )
    VALUES (
      ${workspaceId}::uuid,
      ${branchId}::uuid,
      ${product.id}::uuid,
      ${quantity},
      CURRENT_TIMESTAMP
    )
    ON CONFLICT ("workspace_id", "branch_id", "product_id")
    DO UPDATE SET
      "quantity" = EXCLUDED."quantity",
      "updated_at" = CURRENT_TIMESTAMP
  `;

  return {
    status: 'processed',
    resultSummary: {
      action: 'inventory.updated',
      sku: product.sku,
      productId: product.id,
      branchId,
      quantity
    },
    errorMessage: null
  };
}

async function processAttendanceEvent(tx, { workspaceId, connection, eventType, payload }) {
  const wsRows = await tx.$queryRaw`
    SELECT "organization_id" AS "organizationId"
    FROM "public"."workspaces"
    WHERE "id" = ${workspaceId}::uuid
    LIMIT 1
  `;
  const orgId = wsRows[0]?.organizationId;
  if (!orgId) {
    return { status: 'failed', resultSummary: null, errorMessage: 'Workspace organization not found' };
  }

  const branchId = payload?.branchId || connection.target_branch_id || null;
  const employeeName = String(payload?.employeeName || payload?.employee_name || 'Branch Employee').trim();
  const deviceUserId = payload?.deviceUserId || payload?.device_user_id || 'FP-101';
  const normalizedType = String(eventType || '').toLowerCase();
  const rawPunch = String(payload?.punchType || payload?.eventType || '').toUpperCase();
  const attendanceEvent =
    normalizedType === 'attendance.check_out' || rawPunch === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN';

  let memberId = payload?.memberId || null;
  if (!memberId && payload?.employeeEmail) {
    const memberRows = await tx.$queryRaw`
      SELECT om."id"
      FROM "public"."organization_members" om
      JOIN "public"."users" u ON u."id" = om."user_id"
      WHERE om."organization_id" = ${orgId}::uuid
        AND LOWER(u."email") = LOWER(${String(payload.employeeEmail)})
        AND om."deleted_at" IS NULL
      LIMIT 1
    `;
    memberId = memberRows[0]?.id ?? null;
  }

  const inserted = await tx.$queryRaw`
    INSERT INTO "public"."branch_attendance_logs" (
      "organization_id", "branch_id", "member_id", "employee_name", "device_user_id", "event_type", "source_connection_id", "recorded_at"
    )
    VALUES (
      ${orgId}::uuid,
      NULLIF(${branchId ?? ''}, '')::uuid,
      NULLIF(${memberId ?? ''}, '')::uuid,
      ${employeeName},
      ${String(deviceUserId)},
      ${attendanceEvent},
      ${connection.id}::uuid,
      CURRENT_TIMESTAMP
    )
    RETURNING "id", "event_type" AS "eventType", "recorded_at" AS "recordedAt"
  `;

  return {
    status: 'processed',
    resultSummary: {
      action: normalizedType || 'biometric.punch',
      attendanceId: inserted[0]?.id,
      employeeName,
      deviceUserId: String(deviceUserId),
      attendanceEvent,
      branchId
    },
    errorMessage: null
  };
}

async function processWebhookPayload(tx, { workspaceId, connection, eventType, payload, userId = null }) {
  const normalizedType = String(eventType || '').toLowerCase();
  if (normalizedType === 'order.created' || normalizedType === 'orders/create') {
    return processOrderCreated(tx, { workspaceId, connection, payload, userId });
  }
  if (normalizedType === 'inventory.updated') {
    return processInventoryUpdated(tx, { workspaceId, connection, payload });
  }
  if (
    normalizedType === 'attendance.check_in' ||
    normalizedType === 'attendance.check_out' ||
    normalizedType === 'biometric.punch'
  ) {
    return processAttendanceEvent(tx, { workspaceId, connection, eventType, payload });
  }
  return {
    status: 'processed',
    resultSummary: { action: 'acknowledged', eventType },
    errorMessage: null
  };
}

export class ConnectService {
  static async listConnections(ctx) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          wc.*,
          b."name" AS "targetBranchName"
        FROM "public"."webhook_connections" wc
        LEFT JOIN "public"."branches" b
          ON b."id" = wc."target_branch_id" AND b."deleted_at" IS NULL
        ORDER BY wc."created_at" DESC
      `;
      return rows.map((row) => mapConnection(row, { maskSecret: true }));
    });
  }

  static async createConnection(ctx, data) {
    return runInTenantContext(ctx, async (tx) => {
      let targetBranchName = null;
      if (data.targetBranchId) {
        const branch = await assertBranchExists(tx, data.targetBranchId);
        targetBranchName = branch.name;
      }

      const webhookToken = generateWebhookToken();
      const signingSecret = generateSigningSecret();

      const rows = await tx.$queryRaw`
        INSERT INTO "public"."webhook_connections" (
          "workspace_id",
          "name",
          "provider",
          "webhook_token",
          "signing_secret",
          "target_branch_id",
          "created_by"
        )
        VALUES (
          ${ctx.workspaceId}::uuid,
          ${data.name},
          ${data.provider},
          ${webhookToken},
          ${signingSecret},
          ${data.targetBranchId ?? null}::uuid,
          ${ctx.userId}::uuid
        )
        RETURNING *
      `;

      return mapConnection({ ...rows[0], targetBranchName }, { maskSecret: false });
    });
  }

  static async updateConnection(ctx, id, data) {
    return runInTenantContext(ctx, async (tx) => {
      const existingRows = await tx.$queryRaw`
        SELECT * FROM "public"."webhook_connections"
        WHERE "id" = ${id}::uuid
        LIMIT 1
      `;
      const existing = existingRows[0];
      if (!existing) {
        throw new NotFoundError('Webhook connection not found');
      }

      if (data.targetBranchId) {
        await assertBranchExists(tx, data.targetBranchId);
      }

      const nextName = data.name !== undefined ? data.name : existing.name;
      const nextIsActive = data.isActive !== undefined ? data.isActive : existing.is_active;
      const nextTargetBranchId =
        data.targetBranchId !== undefined ? data.targetBranchId : existing.target_branch_id;

      await tx.$executeRaw`
        UPDATE "public"."webhook_connections"
        SET
          "name" = ${nextName},
          "is_active" = ${nextIsActive},
          "target_branch_id" = ${nextTargetBranchId ?? null}::uuid,
          "updated_at" = CURRENT_TIMESTAMP
        WHERE "id" = ${id}::uuid
      `;

      const updatedRows = await tx.$queryRaw`
        SELECT
          wc.*,
          b."name" AS "targetBranchName"
        FROM "public"."webhook_connections" wc
        LEFT JOIN "public"."branches" b
          ON b."id" = wc."target_branch_id" AND b."deleted_at" IS NULL
        WHERE wc."id" = ${id}::uuid
        LIMIT 1
      `;

      return mapConnection(updatedRows[0], { maskSecret: true });
    });
  }

  static async deleteConnection(ctx, id) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        DELETE FROM "public"."webhook_connections"
        WHERE "id" = ${id}::uuid
        RETURNING "id"
      `;
      if (!rows[0]) {
        throw new NotFoundError('Webhook connection not found');
      }
      return { deleted: true, id: rows[0].id };
    });
  }

  static async listEvents(ctx, query = {}) {
    const limit = query.limit ?? 50;
    const connectionId = query.connectionId ?? null;
    const status = query.status ?? null;

    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          we.*,
          wc."name" AS "connectionName"
        FROM "public"."webhook_events" we
        LEFT JOIN "public"."webhook_connections" wc
          ON wc."id" = we."connection_id"
        WHERE (${connectionId}::uuid IS NULL OR we."connection_id" = ${connectionId}::uuid)
          AND (${status}::text IS NULL OR we."status" = ${status}::text)
        ORDER BY we."created_at" DESC
        LIMIT ${limit}
      `;
      return rows.map(mapEvent);
    });
  }

  static async replayEvent(ctx, eventId) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          we.*,
          wc."name" AS "connectionName",
          wc."target_branch_id" AS "connTargetBranchId",
          wc."provider" AS "connProvider"
        FROM "public"."webhook_events" we
        JOIN "public"."webhook_connections" wc
          ON wc."id" = we."connection_id"
        WHERE we."id" = ${eventId}::uuid
        LIMIT 1
      `;
      const event = rows[0];
      if (!event) {
        throw new NotFoundError('Webhook event not found');
      }

      const result = await processWebhookPayload(tx, {
        workspaceId: ctx.workspaceId,
        connection: {
          id: event.connection_id,
          target_branch_id: event.connTargetBranchId,
          provider: event.connProvider
        },
        eventType: event.event_type,
        payload: event.payload || {},
        userId: ctx.userId
      });

      const updatedRows = await tx.$queryRaw`
        UPDATE "public"."webhook_events"
        SET
          "status" = ${result.status},
          "result_summary" = ${result.resultSummary ? JSON.stringify(result.resultSummary) : null}::jsonb,
          "error_message" = ${result.errorMessage ?? null},
          "processed_at" = CURRENT_TIMESTAMP
        WHERE "id" = ${eventId}::uuid
        RETURNING *
      `;

      return mapEvent({ ...updatedRows[0], connectionName: event.connectionName });
    });
  }

  static async ingestWebhook(token, req) {
    const prisma = getPrismaClient();

    const connRows = await prisma.$queryRaw`
      SELECT
        "id",
        "workspace_id",
        "name",
        "provider",
        "webhook_token",
        "signing_secret",
        "target_branch_id",
        "is_active"
      FROM "public"."webhook_connections"
      WHERE "webhook_token" = ${token}
      LIMIT 1
    `;
    const connection = connRows[0];
    if (!connection) {
      throw new NotFoundError('Webhook connection not found');
    }
    if (!connection.is_active) {
      throw new AppError('Webhook connection is paused', HTTP_STATUS.FORBIDDEN, 'FORBIDDEN');
    }

    const isValidSig = verifyWebhookSignature(req, connection.signing_secret);
    if (!isValidSig) {
      throw new AppError('Invalid webhook signature', HTTP_STATUS.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    const rawEventType =
      req.get('x-event-type') ||
      req.get('x-shopify-topic') ||
      req.get('x-wc-webhook-topic') ||
      payload.eventType ||
      payload.event ||
      payload.type ||
      'ping';
    const eventType = String(rawEventType).trim().slice(0, 100) || 'ping';

    const rawExternalId =
      req.get('x-event-id') ||
      req.get('x-shopify-webhook-id') ||
      payload.externalEventId ||
      payload.id;
    const externalEventId =
      rawExternalId != null && String(rawExternalId).trim() !== ''
        ? String(rawExternalId).trim().slice(0, 160)
        : null;

    if (externalEventId) {
      const existing = await prisma.$queryRaw`
        SELECT * FROM "public"."webhook_events"
        WHERE "connection_id" = ${connection.id}::uuid
          AND "external_event_id" = ${externalEventId}
        LIMIT 1
      `;
      if (existing[0]) {
        return {
          duplicate: true,
          event: mapEvent({ ...existing[0], connectionName: connection.name })
        };
      }
    }

    return prisma.$transaction(async (tx) => {
      let insertedEvent;
      try {
        const insertedRows = await tx.$queryRaw`
          INSERT INTO "public"."webhook_events" (
            "workspace_id",
            "connection_id",
            "provider",
            "event_type",
            "external_event_id",
            "status",
            "signature_valid",
            "payload"
          )
          VALUES (
            ${connection.workspace_id}::uuid,
            ${connection.id}::uuid,
            ${connection.provider},
            ${eventType},
            ${externalEventId},
            'received',
            true,
            ${JSON.stringify(payload)}::jsonb
          )
          RETURNING *
        `;
        insertedEvent = insertedRows[0];
      } catch (err) {
        if ((err?.code === 'P2002' || err?.meta?.code === '23505') && externalEventId) {
          const dupRows = await tx.$queryRaw`
            SELECT * FROM "public"."webhook_events"
            WHERE "connection_id" = ${connection.id}::uuid
              AND "external_event_id" = ${externalEventId}
            LIMIT 1
          `;
          if (dupRows[0]) {
            return {
              duplicate: true,
              event: mapEvent({ ...dupRows[0], connectionName: connection.name })
            };
          }
        }
        throw err;
      }

      let outcome;
      try {
        outcome = await processWebhookPayload(tx, {
          workspaceId: connection.workspace_id,
          connection,
          eventType,
          payload
        });
      } catch (procErr) {
        outcome = {
          status: 'failed',
          resultSummary: null,
          errorMessage: procErr.message || 'Webhook processing error'
        };
      }

      const updatedRows = await tx.$queryRaw`
        UPDATE "public"."webhook_events"
        SET
          "status" = ${outcome.status},
          "result_summary" = ${outcome.resultSummary ? JSON.stringify(outcome.resultSummary) : null}::jsonb,
          "error_message" = ${outcome.errorMessage ?? null},
          "processed_at" = CURRENT_TIMESTAMP
        WHERE "id" = ${insertedEvent.id}::uuid
        RETURNING *
      `;

      await tx.$executeRaw`
        UPDATE "public"."webhook_connections"
        SET "last_event_at" = CURRENT_TIMESTAMP, "updated_at" = CURRENT_TIMESTAMP
        WHERE "id" = ${connection.id}::uuid
      `;

      return {
        duplicate: false,
        event: mapEvent({ ...updatedRows[0], connectionName: connection.name })
      };
    });
  }

  static async listAttendance(ctx, { branchId, limit = 30 } = {}) {
    return runInTenantContext(ctx, async (tx) => {
      const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 200);
      if (branchId) {
        return tx.$queryRaw`
          SELECT
            l."id",
            l."branch_id" AS "branchId",
            b."name" AS "branchName",
            b."code" AS "branchCode",
            l."member_id" AS "memberId",
            l."employee_name" AS "employeeName",
            l."device_user_id" AS "deviceUserId",
            l."event_type" AS "eventType",
            l."recorded_at" AS "recordedAt"
          FROM "public"."branch_attendance_logs" l
          LEFT JOIN "public"."branches" b ON b."id" = l."branch_id" AND b."deleted_at" IS NULL
          WHERE l."branch_id" = ${branchId}::uuid
          ORDER BY l."recorded_at" DESC
          LIMIT ${safeLimit}
        `;
      }
      return tx.$queryRaw`
        SELECT
          l."id",
          l."branch_id" AS "branchId",
          b."name" AS "branchName",
          b."code" AS "branchCode",
          l."member_id" AS "memberId",
          l."employee_name" AS "employeeName",
          l."device_user_id" AS "deviceUserId",
          l."event_type" AS "eventType",
          l."recorded_at" AS "recordedAt"
        FROM "public"."branch_attendance_logs" l
        LEFT JOIN "public"."branches" b ON b."id" = l."branch_id" AND b."deleted_at" IS NULL
        ORDER BY l."recorded_at" DESC
        LIMIT ${safeLimit}
      `;
    });
  }
}

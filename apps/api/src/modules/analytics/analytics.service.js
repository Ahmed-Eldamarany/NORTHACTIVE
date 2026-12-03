import { runInTenantContext } from '../../config/database.js';

function toNumber(val) {
  if (val === null || val === undefined) return 0;
  return Number(val);
}

export class AnalyticsService {
  /**
   * Returns workspace KPIs, import job counts, domain metrics, and top categories
   * strictly scoped by PostgreSQL RLS (effective_workspace_id()).
   */
  static async getSummary(ctx, { domain = null } = {}) {
    return runInTenantContext(ctx, async (tx) => {
      const [fileStats] = await tx.$queryRaw`
        SELECT COUNT(*)::int AS "totalFiles"
        FROM "public"."file_records"
        WHERE "deleted_at" IS NULL
      `;

      const [jobStats] = await tx.$queryRaw`
        SELECT
          COUNT(*)::int AS "totalImportJobs",
          COUNT(*) FILTER (WHERE "status" = 'COMPLETED')::int AS "completedJobs",
          COUNT(*) FILTER (WHERE "status" = 'FAILED')::int AS "failedJobs"
        FROM "public"."import_jobs"
      `;

      const domainRows = await tx.$queryRaw`
        SELECT
          "domain"::text AS "domain",
          COUNT(*)::int AS "recordCount",
          COALESCE(SUM("metric_quantity"), 0) AS "totalQuantity",
          COALESCE(SUM("metric_amount"), 0) AS "totalAmount",
          COALESCE(AVG("metric_amount"), 0) AS "avgAmount"
        FROM "public"."ingested_records"
        WHERE (${domain}::text IS NULL OR "domain"::text = ${domain}::text)
        GROUP BY "domain"
        ORDER BY "recordCount" DESC
      `;

      const topCategories = await tx.$queryRaw`
        SELECT
          "category",
          COUNT(*)::int AS "recordCount",
          COALESCE(SUM("metric_quantity"), 0) AS "totalQuantity",
          COALESCE(SUM("metric_amount"), 0) AS "totalAmount"
        FROM "public"."ingested_records"
        WHERE "category" IS NOT NULL
          AND (${domain}::text IS NULL OR "domain"::text = ${domain}::text)
        GROUP BY "category"
        ORDER BY "totalAmount" DESC, "recordCount" DESC
        LIMIT 10
      `;

      const salesByBranchRows = await tx.$queryRaw`
        SELECT
          b."id" AS "branchId",
          b."name" AS "branchName",
          b."code" AS "branchCode",
          COUNT(so."id")::int AS "orderCount",
          COALESCE(SUM(so."quantity"), 0) AS "totalQuantity",
          COALESCE(SUM(so."total_amount"), 0) AS "totalAmount"
        FROM "public"."sales_orders" so
        JOIN "public"."branches" b ON b."id" = so."branch_id"
        GROUP BY b."id", b."name", b."code"
        ORDER BY "totalAmount" DESC
      `;

      const lowStockRows = await tx.$queryRaw`
        SELECT
          b."id" AS "branchId",
          b."name" AS "branchName",
          p."id" AS "productId",
          p."sku" AS "sku",
          p."name" AS "productName",
          bi."quantity" AS "quantity",
          bi."reorder_level" AS "reorderLevel"
        FROM "public"."branch_inventory" bi
        JOIN "public"."branches" b ON b."id" = bi."branch_id"
        JOIN "public"."products" p ON p."id" = bi."product_id"
        WHERE bi."quantity" <= bi."reorder_level"
          AND p."deleted_at" IS NULL
        ORDER BY bi."quantity" ASC
        LIMIT 10
      `;

      const byDomain = domainRows.map((row) => ({
        domain: row.domain,
        recordCount: row.recordCount,
        totalQuantity: toNumber(row.totalQuantity),
        totalAmount: toNumber(row.totalAmount),
        avgAmount: toNumber(row.avgAmount)
      }));

      const totalRecords = byDomain.reduce((acc, r) => acc + r.recordCount, 0);

      const salesByBranch = salesByBranchRows.map((row) => ({
        branchId: row.branchId,
        branchName: row.branchName,
        branchCode: row.branchCode,
        orderCount: row.orderCount,
        totalQuantity: toNumber(row.totalQuantity),
        totalAmount: toNumber(row.totalAmount)
      }));

      const lowStockItems = lowStockRows.map((row) => ({
        branchId: row.branchId,
        branchName: row.branchName,
        productId: row.productId,
        sku: row.sku,
        productName: row.productName,
        quantity: toNumber(row.quantity),
        reorderLevel: toNumber(row.reorderLevel)
      }));

      const salesOrdersCount = salesByBranch.reduce((acc, b) => acc + b.orderCount, 0);
      const liveSalesAmount = salesByBranch.reduce((acc, b) => acc + b.totalAmount, 0);
      const liveSalesQuantity = salesByBranch.reduce((acc, b) => acc + b.totalQuantity, 0);

      return {
        overview: {
          totalFiles: fileStats?.totalFiles ?? 0,
          totalImportJobs: jobStats?.totalImportJobs ?? 0,
          completedJobs: jobStats?.completedJobs ?? 0,
          failedJobs: jobStats?.failedJobs ?? 0,
          totalRecords
        },
        byDomain,
        topCategories: topCategories.map((c) => ({
          category: c.category,
          recordCount: c.recordCount,
          totalQuantity: toNumber(c.totalQuantity),
          totalAmount: toNumber(c.totalAmount)
        })),
        commerce: {
          salesOrdersCount,
          liveSalesAmount,
          liveSalesQuantity,
          salesByBranch,
          lowStockItems
        }
      };
    });
  }

  /**
   * Lists normalized ingested records with pagination under RLS.
   */
  static async getRecords(ctx, { domain = null, limit = 25, offset = 0 } = {}) {
    return runInTenantContext(ctx, async (tx) => {
      const [countRow] = await tx.$queryRaw`
        SELECT COUNT(*)::int AS "total"
        FROM "public"."ingested_records"
        WHERE (${domain}::text IS NULL OR "domain"::text = ${domain}::text)
      `;

      const rows = await tx.$queryRaw`
        SELECT
          "id",
          "import_job_id" AS "importJobId",
          "file_record_id" AS "fileRecordId",
          "domain"::text AS "domain",
          "row_index" AS "rowIndex",
          "record_date" AS "recordDate",
          "category",
          "metric_quantity" AS "metricQuantity",
          "metric_amount" AS "metricAmount",
          "payload",
          "created_at" AS "createdAt"
        FROM "public"."ingested_records"
        WHERE (${domain}::text IS NULL OR "domain"::text = ${domain}::text)
        ORDER BY "created_at" DESC, "row_index" ASC
        LIMIT ${limit}::integer
        OFFSET ${offset}::integer
      `;

      return {
        total: countRow?.total ?? 0,
        limit,
        offset,
        items: rows.map((r) => ({
          ...r,
          metricQuantity: r.metricQuantity !== null ? Number(r.metricQuantity) : null,
          metricAmount: r.metricAmount !== null ? Number(r.metricAmount) : null
        }))
      };
    });
  }

  /**
   * Returns daily aggregated metrics for dashboard charts.
   */
  static async getTimeseries(ctx, { domain = null } = {}) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          "record_date" AS "date",
          COUNT(*)::int AS "recordCount",
          COALESCE(SUM("metric_quantity"), 0) AS "totalQuantity",
          COALESCE(SUM("metric_amount"), 0) AS "totalAmount"
        FROM "public"."ingested_records"
        WHERE "record_date" IS NOT NULL
          AND (${domain}::text IS NULL OR "domain"::text = ${domain}::text)
        GROUP BY "record_date"
        ORDER BY "record_date" ASC
      `;

      return rows.map((r) => ({
        date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : r.date,
        recordCount: r.recordCount,
        totalQuantity: toNumber(r.totalQuantity),
        totalAmount: toNumber(r.totalAmount)
      }));
    });
  }
}

import { runInTenantContext } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AiService } from '../ai/ai.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { CommerceService } from '../commerce/commerce.service.js';
import { solveLinearProgram } from './or-solver.js';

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

  /**
   * Operations Research (Two-Phase Simplex LP) Optimizer.
   * Unifies Sales, Warehouse, Finance, and Operations constraints into a single
   * mathematical model and solves for the exact global optimum x*.
   */
  static async optimizeOperations(ctx, params = {}) {
    const [products, inventory, sales, branches, businessProfile] = await Promise.all([
      CommerceService.listProducts(ctx).catch(() => []),
      CommerceService.listInventory(ctx).catch(() => []),
      CommerceService.listSales(ctx).catch(() => []),
      BranchesService.listBranches(ctx).catch(() => []),
      AiService.getBusinessProfile(ctx).catch(() => null)
    ]);

    const costRatio = Number(params.costRatio ?? 0.62);
    const holdingRate = Number(params.holdingRate ?? 0.04);
    const scenario = params.scenario || 'balanced';
    const minSlaPct = Number(params.minSlaPct ?? (scenario === 'zero_stockout' ? 60 : scenario === 'cash_first' ? 15 : 30));

    // Build decision variables x_j from live Inventory + Products + Branches
    const salesByPair = new Map();
    for (const s of sales) {
      const key = `${s.productId}:${s.branchId}`;
      salesByPair.set(key, (salesByPair.get(key) || 0) + Number(s.quantity || 0));
    }

    const invByPair = new Map();
    for (const inv of inventory) {
      invByPair.set(`${inv.productId}:${inv.branchId}`, inv);
    }

    let items = [];
    const activeBranches = branches.filter((b) => b.status === 'ACTIVE').slice(0, 4);

    if (products.length > 0 && activeBranches.length > 0) {
      for (const prod of products.slice(0, 6)) {
        for (const br of activeBranches) {
          const inv = invByPair.get(`${prod.id}:${br.id}`);
          const soldQty = salesByPair.get(`${prod.id}:${br.id}`) || 0;
          const currentStock = Number(inv?.quantity ?? 0);
          const reorderLevel = Number(inv?.reorderLevel ?? 5);
          const unitPrice = Math.max(1, Number(prod.unitPrice || 100));
          const unitCost = Math.round(unitPrice * costRatio * 100) / 100;
          const holdingCost = Math.round(unitPrice * holdingRate * 100) / 100;
          const netUnitProfit = Math.round((unitPrice - unitCost - holdingCost) * 100) / 100;

          // Estimate market demand cap and minimum fulfillment need
          const baseDemand = Math.max(12, Math.round(soldQty * 2 + reorderLevel * 2));
          const demandCap = scenario === 'growth_first' ? Math.round(baseDemand * 1.35) : baseDemand;
          const shortageGap = Math.max(0, reorderLevel - currentStock);
          const minSla = Math.min(demandCap, Math.max(shortageGap, Math.round((demandCap * minSlaPct) / 100)));

          if (inv || soldQty > 0 || items.length < 6) {
            items.push({
              id: `${prod.id}:${br.id}`,
              sku: prod.sku,
              name: prod.name,
              branchId: br.id,
              branchName: br.name,
              branchCode: br.code,
              currentStock,
              reorderLevel,
              unitPrice,
              unitCost,
              holdingCost,
              netUnitProfit,
              demandCap,
              minSla
            });
          }
        }
      }
    }

    // Fallback if catalog is empty: build from ingested analytics categories
    if (items.length === 0) {
      const summary = await this.getSummary(ctx);
      const cats = (summary.topCategories || []).slice(0, 5);
      items = cats.map((cat, idx) => {
        const qty = Math.max(10, Number(cat.totalQuantity || 20));
        const unitPrice = Math.max(50, Math.round((Number(cat.totalAmount || 1000) / qty) * 100) / 100);
        const unitCost = Math.round(unitPrice * costRatio * 100) / 100;
        const holdingCost = Math.round(unitPrice * holdingRate * 100) / 100;
        return {
          id: `cat-${idx}`,
          sku: `CAT-${idx + 1}`,
          name: cat.category || `Category ${idx + 1}`,
          branchId: null,
          branchName: 'Main Workspace',
          branchCode: 'HQ',
          currentStock: Math.round(qty * 0.4),
          reorderLevel: Math.round(qty * 0.3),
          unitPrice,
          unitCost,
          holdingCost,
          netUnitProfit: Math.round((unitPrice - unitCost - holdingCost) * 100) / 100,
          demandCap: Math.round(qty * 1.5),
          minSla: Math.round((qty * minSlaPct) / 100)
        };
      });
    }

    items = items.slice(0, 8);
    if (items.length === 0) {
      return {
        status: 'EMPTY',
        feasible: false,
        objectiveValue: 0,
        allocations: [],
        departments: null,
        aiBrief: {
          en: 'Add products/branches in Commerce or upload sheets in Data Vault to run Operations Research optimization.',
          ar: 'أضف منتجات وفروع في صفحة Commerce أو ارفع شيتات في Data Vault لتشغيل محرك بحوث العمليات.'
        }
      };
    }

    const totalMaxCost = items.reduce((sum, it) => sum + it.unitCost * it.demandCap, 0);
    const totalMaxUnits = items.reduce((sum, it) => sum + it.demandCap, 0);

    const defaultBudgetFactor = scenario === 'cash_first' ? 0.55 : scenario === 'growth_first' ? 0.85 : 0.7;
    const defaultCapFactor = scenario === 'cash_first' ? 0.7 : 0.78;

    const cashBudget = Math.round(Number(params.cashBudget ?? totalMaxCost * defaultBudgetFactor));
    const warehouseCapacity = Math.round(Number(params.warehouseCapacity ?? totalMaxUnits * defaultCapFactor));

    const n = items.length;
    const c = items.map((it) => it.netUnitProfit);

    const buildLP = (useSla) => {
      const A = [];
      const b = [];
      const ops = [];

      // Row 0: Finance Cash Budget constraint: sum(unitCost_j * x_j) <= cashBudget
      A.push(items.map((it) => it.unitCost));
      b.push(cashBudget);
      ops.push('<=');

      // Row 1: Warehouse Capacity constraint: sum(x_j) <= warehouseCapacity
      A.push(items.map(() => 1));
      b.push(warehouseCapacity);
      ops.push('<=');

      // Rows 2..n+1: Sales Demand Upper Bounds: x_j <= demandCap_j
      for (let j = 0; j < n; j++) {
        const row = new Array(n).fill(0);
        row[j] = 1;
        A.push(row);
        b.push(items[j].demandCap);
        ops.push('<=');
      }

      // Optional Operations Minimum SLA Bounds: x_j >= minSla_j
      if (useSla && minSlaPct > 0) {
        for (let j = 0; j < n; j++) {
          if (items[j].minSla > 0) {
            const row = new Array(n).fill(0);
            row[j] = 1;
            A.push(row);
            b.push(items[j].minSla);
            ops.push('>=');
          }
        }
      }

      return { c, A, b, ops };
    };

    let relaxed = false;
    let lpResult = solveLinearProgram(buildLP(true));
    if (lpResult.status !== 'OPTIMAL') {
      relaxed = true;
      lpResult = solveLinearProgram(buildLP(false));
    }

    const allocations = items.map((it, j) => {
      const optimalUnits = Math.round((lpResult.solution[j] || 0) * 100) / 100;
      const projectedRevenue = Math.round(optimalUnits * it.unitPrice * 100) / 100;
      const procurementCost = Math.round(optimalUnits * it.unitCost * 100) / 100;
      const projectedNetProfit = Math.round(optimalUnits * it.netUnitProfit * 100) / 100;
      const deltaUnits = Math.round((optimalUnits - it.currentStock) * 100) / 100;

      const actionEn =
        deltaUnits > 0.5
          ? `Restock / Allocate +${Math.round(deltaUnits)} units`
          : deltaUnits < -0.5
            ? `Reduce / Transfer out ${Math.round(Math.abs(deltaUnits))} units`
            : 'Hold current stock';
      const actionAr =
        deltaUnits > 0.5
          ? `توريد / تخصيص +${Math.round(deltaUnits)} وحدة`
          : deltaUnits < -0.5
            ? `تقليل / تحويل ${Math.round(Math.abs(deltaUnits))} وحدة`
            : 'تثبيت الرصيد الحالي';

      return {
        ...it,
        optimalUnits,
        projectedRevenue,
        procurementCost,
        projectedNetProfit,
        deltaUnits,
        actionEn,
        actionAr
      };
    });

    const budgetUsed = Math.round(allocations.reduce((s, a) => s + a.procurementCost, 0) * 100) / 100;
    const unitsAllocated = Math.round(allocations.reduce((s, a) => s + a.optimalUnits, 0) * 100) / 100;
    const projectedRevenue = Math.round(allocations.reduce((s, a) => s + a.projectedRevenue, 0) * 100) / 100;

    const financeBinding = lpResult.slacks[0] < 1;
    const warehouseBinding = lpResult.slacks[1] < 1;
    const financeShadow = Math.abs(lpResult.shadowPrices[0] || 0);
    const warehouseShadow = Math.abs(lpResult.shadowPrices[1] || 0);

    const bottleneckEn = financeBinding
      ? `Finance Cash Budget is the binding bottleneck (+${financeShadow} net profit per extra 1 unit of budget).`
      : warehouseBinding
        ? `Warehouse Capacity is the binding bottleneck (+${warehouseShadow} net profit per extra unit of capacity).`
        : 'Market Demand Caps are binding — Finance & Warehouse both have slack.';

    const bottleneckAr = financeBinding
      ? `ميزانية السيولة (المالية) هي القيد الحاكم — كل زيادة بـ 1000 في الميزانية تضيف +${Math.round(financeShadow * 1000)} صافي ربح.`
      : warehouseBinding
        ? `سعة المخازن هي القيد الحاكم — كل وحدة سعة إضافية تضيف +${warehouseShadow} صافي ربح.`
        : 'الحد الأقصى للطلب بالسوق هو القيد الحاكم — المالية والمخازن لديهما فائض مريح.';

    const deterministicBrief = {
      en: `Exact Simplex LP Optimum (Z* = ${lpResult.objectiveValue.toLocaleString()} net profit, ${projectedRevenue.toLocaleString()} revenue): Allocated ${unitsAllocated} units using ${budgetUsed.toLocaleString()} / ${cashBudget.toLocaleString()} budget (${Math.round((budgetUsed / Math.max(1, cashBudget)) * 100)}%). ${bottleneckEn}${relaxed ? ' (Note: Min SLA was relaxed so budget/warehouse constraints remain feasible.)' : ''}`,
      ar: `الحل الرياضي الأمثل (Simplex LP): أقصى صافي ربح ممكن Z* = ${lpResult.objectiveValue.toLocaleString()} بإجمالي إيرادات ${projectedRevenue.toLocaleString()} عبر تخصيص ${unitsAllocated} وحدة بتكلفة ${budgetUsed.toLocaleString()} من أصل ميزانية ${cashBudget.toLocaleString()}. ${bottleneckAr}${relaxed ? ' (ملاحظة: تم تخفيف الحد الأدنى للتسليم تلقائياً لعدم تعارضه مع الميزانية/المخازن).' : ''}`
    };

    let aiBrief = deterministicBrief;
    if (env.GEMINI_API_KEY && !params.skipAiBrief) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
        const prompt = `Translate this exact Simplex LP Operations Research result into a crisp 2-sentence executive decision brief in JSON {"en":"...","ar":"..."} using exact numbers:\n${JSON.stringify({ objectiveValue: lpResult.objectiveValue, projectedRevenue, budgetUsed, cashBudget, unitsAllocated, warehouseCapacity, financeBinding, financeShadow, warehouseBinding, warehouseShadow, relaxed })}`;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 300 }
          })
        });
        if (resp.ok) {
          const j = await resp.json();
          const raw = j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const match = raw.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            if (parsed.en && parsed.ar) aiBrief = parsed;
          }
        }
      } catch {
        // Keep deterministic OR brief
      }
    }

    const sensitivityAnalysis = [
      {
        id: 'capital',
        nameEn: 'Procurement Capital Budget',
        nameAr: 'رأس المال وميزانية التوريد',
        limit: cashBudget,
        used: budgetUsed,
        slack: Math.max(0, Math.round((cashBudget - budgetUsed) * 100) / 100),
        binding: financeBinding,
        shadowPrice: financeShadow,
        impactEn: financeBinding
          ? `+${financeShadow} net profit per +1 unit of capital`
          : 'Surplus capital available — not a bottleneck',
        impactAr: financeBinding
          ? `+${financeShadow} صافي ربح لكل وحدة زيادة في رأس المال`
          : 'يوجد فائض سيولة — ليس عنق زجاجة'
      },
      {
        id: 'warehouse',
        nameEn: 'Warehouse & Branch Storage Capacity',
        nameAr: 'السعة التخزينية للفروع والمخازن',
        limit: warehouseCapacity,
        used: unitsAllocated,
        slack: Math.max(0, Math.round((warehouseCapacity - unitsAllocated) * 100) / 100),
        binding: warehouseBinding,
        shadowPrice: warehouseShadow,
        impactEn: warehouseBinding
          ? `+${warehouseShadow} net profit per +1 unit of storage capacity`
          : 'Storage capacity has slack — room to expand',
        impactAr: warehouseBinding
          ? `+${warehouseShadow} صافي ربح لكل وحدة سعة تخزين إضافية`
          : 'السعة التخزينية كافية وبها فائض'
      },
      {
        id: 'demand',
        nameEn: 'Market Demand Absorption',
        nameAr: 'طاقة استيعاب الطلب بالسوق',
        limit: Math.round(totalMaxUnits),
        used: unitsAllocated,
        slack: Math.max(0, Math.round((totalMaxUnits - unitsAllocated) * 100) / 100),
        binding: !financeBinding && !warehouseBinding,
        shadowPrice: !financeBinding && !warehouseBinding ? Math.round((lpResult.objectiveValue / Math.max(1, unitsAllocated)) * 100) / 100 : 0,
        impactEn: !financeBinding && !warehouseBinding
          ? 'Demand caps are binding — marketing/sales expansion unlocks more profit'
          : 'Demand exceeds current capacity/budget allocation',
        impactAr: !financeBinding && !warehouseBinding
          ? 'حدود الطلب هي القيد الحاكم — التوسع البيعي يرفع الأرباح مباشرة'
          : 'الطلب بالسوق أعلى من المخصص حالياً'
      },
      {
        id: 'sla',
        nameEn: 'Minimum Service Level (SLA)',
        nameAr: 'الحد الأدنى لتلبية الطلب (SLA)',
        limit: relaxed ? 0 : minSlaPct,
        used: Math.round((unitsAllocated / Math.max(1, totalMaxUnits)) * 100),
        slack: Math.max(0, Math.round((unitsAllocated / Math.max(1, totalMaxUnits)) * 100) - (relaxed ? 0 : minSlaPct)),
        binding: false,
        shadowPrice: 0,
        impactEn: relaxed
          ? 'Auto-relaxed to keep budget & storage feasible'
          : `${allocations.filter((a) => a.currentStock <= a.reorderLevel && a.optimalUnits > 0).length} low-stock SKUs protected`,
        impactAr: relaxed
          ? 'تم تخفيفه تلقائياً للحفاظ على جدوى الميزانية والسعة'
          : `تمت تغطية ${allocations.filter((a) => a.currentStock <= a.reorderLevel && a.optimalUnits > 0).length} أصناف منخفضة المخزون`
      }
    ];

    return {
      status: lpResult.status,
      feasible: !relaxed,
      relaxed,
      objectiveValue: lpResult.objectiveValue,
      businessContext: {
        businessType: businessProfile?.businessType || 'Multi-Branch Operations',
        targetCustomers: businessProfile?.targetCustomers || ''
      },
      inputs: {
        cashBudget,
        warehouseCapacity,
        minSlaPct,
        costRatio,
        holdingRate,
        scenario,
        maxPossibleCost: Math.round(totalMaxCost),
        maxPossibleUnits: Math.round(totalMaxUnits)
      },
      equationSummary: `Max Z = Σ (Price_j - Cost_j - Holding_j) · x_j  |  s.t.  Σ Cost_j·x_j ≤ ${cashBudget},  Σ x_j ≤ ${warehouseCapacity},  ${relaxed ? '0' : `${minSlaPct}% SLA`} ≤ x_j ≤ Demand_j`,
      sensitivityAnalysis,
      departments: {
        sales: {
          nameEn: 'Sales & Growth',
          nameAr: 'المبيعات والنمو',
          goalEn: 'Maximize Revenue & Demand Coverage',
          goalAr: 'تعظيم المبيعات وتلبية الطلب',
          projectedRevenue,
          demandFulfillmentPct: Math.round((unitsAllocated / Math.max(1, totalMaxUnits)) * 100)
        },
        warehouse: {
          nameEn: 'Warehouse & Inventory',
          nameAr: 'المخازن والتخزين',
          goalEn: 'Minimize Holding Cost & Stay Within Capacity',
          goalAr: 'تقليل تكلفة التخزين والالتزام بالسعة',
          unitsAllocated,
          capacityLimit: warehouseCapacity,
          utilizationPct: Math.round((unitsAllocated / Math.max(1, warehouseCapacity)) * 100),
          binding: warehouseBinding,
          shadowPrice: warehouseShadow
        },
        finance: {
          nameEn: 'Finance & Cash',
          nameAr: 'المالية والسيولة',
          goalEn: 'Protect Cash & Enforce Procurement Budget',
          goalAr: 'الحفاظ على السيولة والالتزام بالميزانية',
          budgetUsed,
          budgetLimit: cashBudget,
          cashSaved: Math.max(0, Math.round((cashBudget - budgetUsed) * 100) / 100),
          binding: financeBinding,
          shadowPrice: financeShadow
        },
        operations: {
          nameEn: 'Operations & Delivery',
          nameAr: 'التشغيل والتسليم',
          goalEn: 'Eliminate Stockouts & Meet Branch SLA',
          goalAr: 'منع النواقص والالتزام بمواعيد التسليم',
          minSlaPct: relaxed ? 0 : minSlaPct,
          stockoutsAddressed: allocations.filter((a) => a.currentStock <= a.reorderLevel && a.optimalUnits > 0).length,
          totalVariables: allocations.length
        }
      },
      allocations,
      aiBrief
    };
  }

  /**
   * Solves the four executive scenarios in one request so the analytics page
   * can compare them and let the user adopt one plan.
   * Skips the language-model brief; the deterministic brief is enough for comparison.
   */
  static async compareScenarios(ctx, params = {}) {
    const specs = [
      { scenario: 'balanced', minSlaPct: 30 },
      { scenario: 'cash_first', minSlaPct: 15 },
      { scenario: 'growth_first', minSlaPct: 30 },
      { scenario: 'zero_stockout', minSlaPct: 60 }
    ];
    const shared = {};
    if (params.cashBudget != null) shared.cashBudget = params.cashBudget;
    if (params.warehouseCapacity != null) shared.warehouseCapacity = params.warehouseCapacity;

    const scenarios = [];
    for (const spec of specs) {
      const result = await this.optimizeOperations(ctx, {
        ...shared,
        scenario: spec.scenario,
        minSlaPct: params.minSlaPct != null ? Number(params.minSlaPct) : spec.minSlaPct,
        skipAiBrief: true
      });
      scenarios.push(result);
    }

    return {
      scenarios,
      sharedConstraints: Object.keys(shared).length > 0
    };
  }
}

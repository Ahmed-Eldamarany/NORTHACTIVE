import { env } from '../../config/env.js';
import { AnalyticsService } from '../analytics/analytics.service.js';

function isArabicText(text) {
  return /[\u0600-\u06FF]/.test(text);
}

/**
 * Generates a grounded, deterministic BI answer strictly from the workspace's
 * RLS-scoped summary and timeseries data.
 */
function buildDeterministicAnswer(question, { summary, timeseries }) {
  const ar = isArabicText(question);
  const q = question.toLowerCase();
  const { overview, byDomain, topCategories } = summary;
  const commerce = summary.commerce || {};
  const salesByBranch = commerce.salesByBranch || [];
  const lowStockItems = commerce.lowStockItems || [];
  const salesOrdersCount = commerce.salesOrdersCount ?? 0;
  const liveSalesAmount = commerce.liveSalesAmount ?? 0;

  if (overview.totalRecords === 0 && salesOrdersCount === 0 && lowStockItems.length === 0) {
    return {
      answer: ar
        ? 'لا توجد بيانات محللة متاحة حالياً في مساحة العمل هذه. قم برفع ملفات CSV أو JSON عبر Data Vault أولاً.'
        : 'No analyzed records are available in this workspace yet. Upload CSV or JSON files via Data Vault first.',
      citations: ['overview.totalRecords = 0', 'commerce.salesOrdersCount = 0', 'commerce.lowStockItems = 0']
    };
  }

  // 1. Low-stock / inventory question (including Egyptian Arabic & business synonyms)
  if (
    q.includes('مخزون') ||
    q.includes('ناقص') ||
    q.includes('نواقص') ||
    q.includes('بضاعة') ||
    q.includes('بضاعه') ||
    q.includes('جرد') ||
    q.includes('شورتدج') ||
    q.includes('قربت تخلص') ||
    q.includes('خلص') ||
    q.includes('low stock') ||
    q.includes('shortage') ||
    q.includes('inventory') ||
    q.includes('reorder')
  ) {
    if (lowStockItems.length > 0) {
      const itemsText = ar
        ? lowStockItems
            .map(
              (item) =>
                `${item.productName} في فرع "${item.branchName}" (الكمية: ${item.quantity}، حد إعادة الطلب: ${item.reorderLevel})`
            )
            .join('، ')
        : lowStockItems
            .map(
              (item) =>
                `${item.productName} at "${item.branchName}" (qty: ${item.quantity}, reorder level: ${item.reorderLevel})`
            )
            .join(', ');
      return {
        answer: ar
          ? `الأصناف منخفضة المخزون (${lowStockItems.length}): ${itemsText}.`
          : `Low-stock items (${lowStockItems.length}): ${itemsText}.`,
        citations: lowStockItems.map(
          (item) => `lowStock:${item.branchName}:${item.sku}=${item.quantity}/${item.reorderLevel}`
        )
      };
    }

    return {
      answer: ar
        ? 'لا توجد أصناف منخفضة المخزون حالياً في الفروع.'
        : 'There are currently no low-stock items across branches.',
      citations: ['commerce.lowStockItems = 0']
    };
  }

  // 2. Branch sales / revenue / cash question (including Arabic & slang synonyms)
  if (
    q.includes('فرع') ||
    q.includes('فروع') ||
    q.includes('مبيعات') ||
    q.includes('ايراد') ||
    q.includes('إيراد') ||
    q.includes('دخل') ||
    q.includes('كاش') ||
    q.includes('فلوس') ||
    q.includes('branch') ||
    q.includes('branches') ||
    q.includes('sales') ||
    q.includes('revenue') ||
    q.includes('cash')
  ) {
    if (salesByBranch.length > 0) {
      const topBranch = salesByBranch[0];
      return {
        answer: ar
          ? `أعلى فرع مبيعاً هو "${topBranch.branchName}" (${topBranch.branchCode}) بإجمالي مبيعات ${topBranch.totalAmount} (${topBranch.orderCount} طلب، كمية ${topBranch.totalQuantity}). إجمالي المبيعات الحية عبر الفروع: ${liveSalesAmount} من ${salesOrdersCount} طلب.`
          : `Top branch by sales is "${topBranch.branchName}" (${topBranch.branchCode}) with ${topBranch.totalAmount} (${topBranch.orderCount} orders, qty ${topBranch.totalQuantity}). Total live sales across branches: ${liveSalesAmount} from ${salesOrdersCount} orders.`,
        citations: [
          `salesByBranch[0]: ${topBranch.branchName} (amount=${topBranch.totalAmount}, orders=${topBranch.orderCount})`,
          `commerce: salesOrdersCount=${salesOrdersCount}, liveSalesAmount=${liveSalesAmount}`
        ]
      };
    }

    if (q.includes('فرع') || q.includes('فروع') || q.includes('branch') || q.includes('branches')) {
      return {
        answer: ar
          ? 'لا توجد طلبات مبيعات حية مسجلة للفروع حالياً.'
          : 'No live branch sales orders have been recorded yet.',
        citations: ['commerce.salesOrdersCount = 0']
      };
    }
  }

  const totalAmount = byDomain.reduce((s, d) => s + d.totalAmount, 0);
  const totalQty = byDomain.reduce((s, d) => s + d.totalQuantity, 0);
  const topCat = topCategories[0] || null;

  // 1. Top category / product / branch question
  if (
    q.includes('أفضل') ||
    q.includes('اعلى') ||
    q.includes('أعلى') ||
    q.includes('top') ||
    q.includes('best') ||
    q.includes('highest')
  ) {
    if (topCat) {
      return {
        answer: ar
          ? `أعلى تصنيف في مساحة العمل هو "${topCat.category}" بإجمالي قيمة ${topCat.totalAmount} وكمية ${topCat.totalQuantity} (عدد السجلات: ${topCat.recordCount}).`
          : `The top category in this workspace is "${topCat.category}" with total amount ${topCat.totalAmount} and quantity ${topCat.totalQuantity} (${topCat.recordCount} records).`,
        citations: [
          `topCategories[0]: ${topCat.category} (amount=${topCat.totalAmount}, qty=${topCat.totalQuantity})`
        ]
      };
    }
  }

  // 2. Trend / anomaly / daily comparison question
  if (
    q.includes('انخفاض') ||
    q.includes('يوم') ||
    q.includes('تغير') ||
    q.includes('trend') ||
    q.includes('daily') ||
    q.includes('drop')
  ) {
    if (timeseries.length > 0) {
      const sorted = [...timeseries].sort((a, b) => b.totalAmount - a.totalAmount);
      const peak = sorted[0];
      const low = sorted[sorted.length - 1];
      return {
        answer: ar
          ? `عبر ${timeseries.length} أيام مسجلة: أعلى يوم كان ${peak.date} بإجمالي ${peak.totalAmount}، وأقل يوم كان ${low.date} بإجمالي ${low.totalAmount}.`
          : `Across ${timeseries.length} recorded days: peak day was ${peak.date} (${peak.totalAmount}), and lowest day was ${low.date} (${low.totalAmount}).`,
        citations: [`timeseries.peak=${peak.date}:${peak.totalAmount}`, `timeseries.low=${low.date}:${low.totalAmount}`]
      };
    }
  }

  // 3. Default grounded executive summary
  const domainSummary = byDomain
    .map((d) => `${d.domain}: ${d.recordCount} (${d.totalAmount})`)
    .join(', ');

  return {
    answer: ar
      ? `ملخص أداء مساحة العمل: إجمالي الملفات ${overview.totalFiles}، السجلات المحللة ${overview.totalRecords}، إجمالي الكميات ${totalQty}، وإجمالي القيمة ${totalAmount}.${topCat ? ` أعلى تصنيف: "${topCat.category}" (${topCat.totalAmount}).` : ''}`
      : `Workspace summary: ${overview.totalFiles} files, ${overview.totalRecords} analyzed records, total quantity ${totalQty}, total amount ${totalAmount}.${topCat ? ` Top category: "${topCat.category}" (${topCat.totalAmount}).` : ''}`,
    citations: [
      `overview: files=${overview.totalFiles}, records=${overview.totalRecords}`,
      `byDomain: ${domainSummary}`
    ]
  };
}

async function queryGemini(question, contextPayload) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
  const systemPrompt = [
    'You are NORTHACTIVE AI Business Intelligence Assistant.',
    'Answer the user question strictly using ONLY the JSON workspace metrics provided below.',
    'Reply in the same language as the user question (Arabic or English).',
    'Cite exact numbers from the data. If data is empty or missing, state that clearly without guessing.',
    `WORKSPACE_METRICS_JSON:\n${JSON.stringify(contextPayload)}`
  ].join('\n\n');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nQuestion: ${question}` }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 600 }
    })
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const json = await response.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error('Empty response from Gemini API');
  }
  return text;
}

export class AiService {
  /**
   * Answers a natural-language business question strictly grounded in the
   * user's RLS-isolated workspace metrics.
   */
  static async queryWorkspace(ctx, { question, domain = null }) {
    const summary = await AnalyticsService.getSummary(ctx, { domain });
    const timeseries = await AnalyticsService.getTimeseries(ctx, { domain });

    const contextPayload = { summary, timeseries };

    if (env.GEMINI_API_KEY) {
      try {
        const answer = await queryGemini(question, contextPayload);
        return {
          mode: 'gemini',
          question,
          answer,
          citations: [`records=${summary.overview.totalRecords}`],
          data: contextPayload
        };
      } catch {
        // Fall back to deterministic BI engine if external LLM call fails
      }
    }

    const deterministic = buildDeterministicAnswer(question, contextPayload);
    return {
      mode: 'deterministic-bi',
      question,
      answer: deterministic.answer,
      citations: deterministic.citations,
      data: contextPayload
    };
  }
}

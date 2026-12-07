import { runInTenantContext } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AnalyticsService } from '../analytics/analytics.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { CommerceService } from '../commerce/commerce.service.js';
import { ConnectService } from '../connect/connect.service.js';
import { DataVaultService } from '../data-vault/data-vault.service.js';
import { TeamService } from '../team/team.service.js';

function isArabicText(text) {
  return /[\u0600-\u06FF]/.test(String(text || ''));
}

const FILE_PREVIEW_TTL_MS = 30_000;
const filePreviewCache = new Map();

async function getCachedFilePreview(ctx, f) {
  const key = `${ctx.workspaceId}:${f.id}:${f.updatedAt || ''}`;
  const now = Date.now();
  const cached = filePreviewCache.get(key);
  if (cached && now - cached.ts < FILE_PREVIEW_TTL_MS) {
    return cached.value;
  }
  let value;
  try {
    const preview = await DataVaultService.previewFile(ctx, f.id);
    value = {
      fileName: f.originalFilename,
      kind: preview.kind,
      numPages: preview.numPages ?? 0,
      text: preview.text ? String(preview.text).slice(0, 8000) : '',
      headers: preview.headers || [],
      totalRows: preview.totalRows ?? 0,
      sampleRows: (preview.rows || []).slice(0, 40)
    };
  } catch {
    value = {
      fileName: f.originalFilename,
      kind: 'file',
      numPages: 0,
      text: '',
      headers: [],
      totalRows: 0,
      sampleRows: []
    };
  }
  if (filePreviewCache.size >= 100) {
    const oldestKey = filePreviewCache.keys().next().value;
    if (oldestKey) filePreviewCache.delete(oldestKey);
  }
  filePreviewCache.set(key, { ts: now, value });
  return value;
}

export function normalizeArabic(text) {
  return String(text || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

export function normalizeText(text) {
  return normalizeArabic(String(text || '').toLowerCase())
    .replace(/[؟?!.,،:;()[\]{}"'`/\\|+*=~<>@#$%^&]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(normText) {
  return normText ? normText.split(' ').filter(Boolean) : [];
}

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function makeQueryCtx(question) {
  const raw = String(question || '').trim();
  const norm = normalizeText(raw);
  const tokens = tokenize(norm);
  return { raw, norm, tokens, ar: isArabicText(raw) };
}

function hasKeyword(qCtx, keyword) {
  const nk = normalizeText(keyword);
  if (!nk) return false;
  if (nk.includes(' ')) {
    return qCtx.norm.includes(nk);
  }
  if (qCtx.tokens.includes(nk)) return true;
  if (nk.length >= 3 && qCtx.norm.includes(nk)) return true;
  if (nk.length >= 4) {
    return qCtx.tokens.some((t) => t.length >= 4 && damerauLevenshtein(t, nk) <= 1);
  }
  return false;
}

function hasWord(qCtx, word) {
  const nw = normalizeText(word);
  if (!nw) return false;
  if (nw.includes(' ')) return qCtx.norm.includes(nw);
  if (qCtx.tokens.includes(nw)) return true;
  if (nw.length >= 4) {
    return qCtx.tokens.some((t) => t.length >= 4 && damerauLevenshtein(t, nw) <= 1);
  }
  return false;
}

function hasAny(qCtx, keywords) {
  return keywords.some((k) => hasKeyword(qCtx, k));
}

const TEACH_PATTERNS = [
  /احنا\s+(?:شغالين|بنبيع|بنقدم|بنتعامل)/i,
  /المكان\s+(?:ده\s+)?(?:شغال|بيبيع|بيقدم)/i,
  /(?:عملاونا|العملاء\s+بتوعنا|العملاء\s+عندنا|زبايننا)/i,
  /(?:هدفنا|التارجت|تارجت|خطتنا)/i,
  /(?:تذكر|احفظ|خلي\s+بالك|اعرف\s+ان)/i,
  /\b(?:we\s+sell|we\s+operate|our\s+business|our\s+customers|our\s+clients|our\s+goal|remember\s+that|note\s+that)\b/i
];

const QUESTION_WORD_AR_RX =
  /(?:^|\s)(ايه|اي|ما هي|ما هو|مين|كم|كام|ليه|لماذا|كيف|ازاي|امتي|متي|فين|اين|هل|شو|وش)(?:\s|$)/;
const QUESTION_WORD_EN_RX =
  /(?:^|\s)(what|who|which|where|when|why|how|can|do|does|did|is|are|was|were|will|would|could|should)(?:\s|$)/;

export function extractLearnedFact(question) {
  const trimmed = String(question || '').trim();
  if (trimmed.length < 8) return null;
  if (trimmed.endsWith('؟') || trimmed.endsWith('?')) return null;

  const norm = normalizeText(trimmed);
  if (QUESTION_WORD_AR_RX.test(norm) || QUESTION_WORD_EN_RX.test(norm)) {
    return null;
  }

  const matched = TEACH_PATTERNS.some((rx) => rx.test(norm));
  return matched ? trimmed : null;
}

function parseJsonField(val, fallback) {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function parseTimeRange(question) {
  const qCtx = makeQueryCtx(question);
  const q = qCtx.norm;
  const yearMatch = q.match(/\b(202[0-9])\b/);
  const now = new Date();
  const year = yearMatch ? Number(yearMatch[1]) : now.getUTCFullYear();

  const makeUtc = (y, m, d = 1) => new Date(Date.UTC(y, m, d, 0, 0, 0));

  if (
    q.includes('النص الاول') ||
    q.includes('النصف الاول') ||
    q.includes('اول 6 شهور') ||
    hasWord(qCtx, 'h1') ||
    q.includes('first half')
  ) {
    return { labelAr: `النصف الأول من ${year}`, labelEn: `H1 ${year}`, start: makeUtc(year, 0), end: makeUtc(year, 6) };
  }
  if (
    q.includes('النص التاني') ||
    q.includes('النص الثاني') ||
    q.includes('النصف التاني') ||
    q.includes('النصف الثاني') ||
    hasWord(qCtx, 'h2') ||
    q.includes('second half')
  ) {
    return { labelAr: `النصف الثاني من ${year}`, labelEn: `H2 ${year}`, start: makeUtc(year, 6), end: makeUtc(year + 1, 0) };
  }
  if (q.includes('الربع الاول') || hasWord(qCtx, 'q1') || q.includes('first quarter')) {
    return { labelAr: `الربع الأول ${year}`, labelEn: `Q1 ${year}`, start: makeUtc(year, 0), end: makeUtc(year, 3) };
  }
  if (q.includes('الربع التاني') || q.includes('الربع الثاني') || hasWord(qCtx, 'q2') || q.includes('second quarter')) {
    return { labelAr: `الربع الثاني ${year}`, labelEn: `Q2 ${year}`, start: makeUtc(year, 3), end: makeUtc(year, 6) };
  }
  if (q.includes('الربع التالت') || q.includes('الربع الثالث') || hasWord(qCtx, 'q3') || q.includes('third quarter')) {
    return { labelAr: `الربع الثالث ${year}`, labelEn: `Q3 ${year}`, start: makeUtc(year, 6), end: makeUtc(year, 9) };
  }
  if (q.includes('الربع الرابع') || hasWord(qCtx, 'q4') || q.includes('fourth quarter')) {
    return { labelAr: `الربع الرابع ${year}`, labelEn: `Q4 ${year}`, start: makeUtc(year, 9), end: makeUtc(year + 1, 0) };
  }
  if (
    q.includes('اخر شهر') ||
    q.includes('الشهر الاخير') ||
    q.includes('اخر 30 يوم') ||
    q.includes('past month') ||
    q.includes('past 30 days') ||
    q.includes('last 30 days')
  ) {
    const end = new Date(now.getTime() + 86400000);
    const start = new Date(now.getTime() - 30 * 86400000);
    return { labelAr: 'آخر 30 يوم (آخر شهر)', labelEn: 'Last 30 Days', start, end };
  }
  if (
    q.includes('اخر اسبوع') ||
    q.includes('الاسبوع اللي فات') ||
    q.includes('الاسبوع الماضي') ||
    q.includes('اخر 7 ايام') ||
    q.includes('last week') ||
    q.includes('past week') ||
    q.includes('past 7 days')
  ) {
    const end = new Date(now.getTime() + 86400000);
    const start = new Date(now.getTime() - 7 * 86400000);
    return { labelAr: 'آخر 7 أيام (الأسبوع الماضي)', labelEn: 'Last 7 Days', start, end };
  }
  if (q.includes('امبارح') || hasWord(qCtx, 'امس') || hasWord(qCtx, 'yesterday')) {
    const start = makeUtc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1);
    const end = makeUtc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    return { labelAr: 'أمس', labelEn: 'Yesterday', start, end };
  }
  if (
    q.includes('السنه اللي فاتت') ||
    q.includes('السنه الماضيه') ||
    q.includes('العام الماضي') ||
    q.includes('last year')
  ) {
    const prevYear = now.getUTCFullYear() - 1;
    return { labelAr: `عام ${prevYear}`, labelEn: `Year ${prevYear}`, start: makeUtc(prevYear, 0), end: makeUtc(prevYear + 1, 0) };
  }
  if (
    q.includes('من اول السنه') ||
    q.includes('من بدايه السنه') ||
    hasWord(qCtx, 'ytd') ||
    q.includes('year to date')
  ) {
    const curYear = now.getUTCFullYear();
    return {
      labelAr: `من بداية ${curYear} حتى الآن`,
      labelEn: `YTD ${curYear}`,
      start: makeUtc(curYear, 0),
      end: new Date(now.getTime() + 86400000)
    };
  }
  const dynMatch =
    q.match(/(?:اخر|خلال)\s+(\d+)\s+(يوم|ايام|اسبوع|اسابيع|شهر|شهور|اشهر)/) ||
    q.match(/(?:last|past)\s+(\d+)\s+(days?|weeks?|months?)/);
  if (dynMatch) {
    const n = Math.max(1, Math.min(3650, Number(dynMatch[1])));
    const unit = dynMatch[2];
    const mult = unit.startsWith('اسبوع') || unit.startsWith('week') ? 7 : unit.startsWith('شهر') || unit.startsWith('اشهر') || unit.startsWith('month') ? 30 : 1;
    const days = n * mult;
    const end = new Date(now.getTime() + 86400000);
    const start = new Date(now.getTime() - days * 86400000);
    return { labelAr: `آخر ${n} ${unit}`, labelEn: `Last ${n} ${unit}`, start, end };
  }
  if (
    (q.includes('النهارده') || q.includes('اليوم') || hasWord(qCtx, 'today')) &&
    /(مبيع|ارباح|ربح|ايراد|طلب|sales|revenue|profit|orders)/.test(q)
  ) {
    const start = makeUtc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const end = makeUtc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    return { labelAr: 'اليوم', labelEn: 'Today', start, end };
  }
  if (q.includes('الشهر الماضي') || q.includes('الشهر اللي فات') || q.includes('last month')) {
    const start = makeUtc(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
    const end = makeUtc(now.getUTCFullYear(), now.getUTCMonth(), 1);
    return { labelAr: 'الشهر الماضي', labelEn: 'Last Month', start, end };
  }
  if (q.includes('هذا الشهر') || q.includes('الشهر ده') || q.includes('الشهر الحالي') || q.includes('this month')) {
    const start = makeUtc(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const end = makeUtc(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
    return { labelAr: 'هذا الشهر', labelEn: 'This Month', start, end };
  }
  if (q.includes('هذه السنه') || q.includes('هذا العام') || q.includes('السنه دي') || q.includes('this year') || yearMatch) {
    return { labelAr: `عام ${year}`, labelEn: `Year ${year}`, start: makeUtc(year, 0), end: makeUtc(year + 1, 0) };
  }
  return null;
}

function buildPerformanceDecisions(knowledge, ar) {
  const { summary, branches, staff, attendance } = knowledge;
  const commerce = summary.commerce || {};
  const salesByBranch = commerce.salesByBranch || [];
  const lowStockItems = commerce.lowStockItems || [];
  const decisions = [];

  if (lowStockItems.length > 0) {
    const items = lowStockItems
      .slice(0, 3)
      .map((i) => `${i.productName} (${i.branchName}: ${i.quantity}/${i.reorderLevel})`)
      .join(ar ? '، ' : ', ');
    decisions.push(
      ar
        ? `• قرار مخزون عاجل: إعادة توريد أو تحويل مخزني فوراً للأصناف المنخفضة: ${items}.`
        : `• Urgent Inventory Decision: Restock or transfer stock immediately for low-stock items: ${items}.`
    );
  }

  const branchSalesMap = new Map(salesByBranch.map((s) => [s.branchId, s]));
  const zeroSaleBranches = branches.filter((b) => b.status === 'ACTIVE' && !branchSalesMap.has(b.id));
  if (salesByBranch.length > 0 && zeroSaleBranches.length > 0) {
    const top = salesByBranch[0];
    const zeroNames = zeroSaleBranches.map((b) => b.name).join(ar ? '، ' : ', ');
    decisions.push(
      ar
        ? `• قرار توسع ومبيعات: "${top.branchName}" يتصدر المبيعات (${top.totalAmount}) بينما (${zeroNames}) بلا مبيعات مسجلة — يُنصح بتخصيص مخزون وحملة تنشيطية للفروع غير النشطة بيعياً.`
        : `• Sales Growth Decision: "${top.branchName}" leads sales (${top.totalAmount}) while (${zeroNames}) have 0 sales — allocate inventory and launch targeted promos there.`
    );
  }

  const unassignedBranches = branches.filter((b) => !b.managerMemberId);
  if (unassignedBranches.length > 0) {
    const names = unassignedBranches.map((b) => b.name).join(ar ? '، ' : ', ');
    decisions.push(
      ar
        ? `• قرار إداري: تعيين مدير فرع وموظفين لـ (${names}) من صفحة العمليات والفريق لضمان المتابعة اليومية.`
        : `• Leadership Decision: Assign a Branch Manager and staff to (${names}) in Operations & Team for daily accountability.`
    );
  }

  if (decisions.length === 0) {
    decisions.push(
      ar
        ? `• الوضع التشغيلي مستقر عبر ${branches.length} فروع و${staff.length} موظفين (${attendance.length} بصمة حضور). استمر في مراقبة النواقص ومعدلات التحويل.`
        : `• Operations are healthy across ${branches.length} branches and ${staff.length} staff (${attendance.length} biometric punches). Continue monitoring stock & conversion.`
    );
  }

  return decisions;
}

const CITY_ALIASES = {
  riyadh: ['الرياض', 'رياض'],
  jeddah: ['جده', 'جدة'],
  dammam: ['الدمام', 'دمام'],
  makkah: ['مكه', 'مكة'],
  khobar: ['الخبر', 'خبر'],
  cairo: ['القاهره', 'القاهرة'],
  alexandria: ['الاسكندريه', 'اسكندريه'],
  giza: ['الجيزه', 'جيزه']
};

function findMentionedBranches(question, branches = []) {
  const qCtx = makeQueryCtx(question);
  const matched = [];
  const seen = new Set();

  for (const br of branches) {
    const code = normalizeText(br.code || '');
    const name = normalizeText(br.name || '');
    const city = normalizeText(br.city || '');
    const aliases = (CITY_ALIASES[city] || []).map(normalizeText);

    const words = name
      .split(' ')
      .filter((w) => w.length >= 4 && !['branch', 'store', 'main', 'central', 'port', 'فرع', 'الفرع'].includes(w));

    const hit =
      (code && qCtx.norm.includes(code)) ||
      (name && qCtx.norm.includes(name)) ||
      (city && hasKeyword(qCtx, city)) ||
      aliases.some((alias) => hasKeyword(qCtx, alias)) ||
      words.some((w) => hasKeyword(qCtx, w));

    if (hit && !seen.has(br.id)) {
      seen.add(br.id);
      matched.push(br);
    }
  }
  return matched;
}

const GENERIC_BRANCH_WORDS = new Set([
  'الفرع', 'فروع', 'النشطه', 'النشط', 'الموجوده', 'المسجله', 'اعلي', 'افضل', 'احسن', 'كل', 'جميع', 'اي', 'كام', 'كم',
  'مبيعات', 'موظفين', 'مخزون', 'مدير', 'حاله', 'بين', 'الي', 'من', 'في', 'عن', 'ده', 'دي', 'اللي',
  'branch', 'branches', 'all', 'active', 'inactive', 'top', 'best', 'highest', 'sales', 'staff', 'stock',
  'inventory', 'manager', 'status', 'the', 'is', 'in', 'at', 'of', 'with', 'and', 'or', 'are', 'our'
]);

function detectUnknownBranchQuery(question, mentionedBranches) {
  if (mentionedBranches.length > 0) return null;
  const norm = normalizeText(question);
  const arMatch = norm.match(/(?:^|\s)فرع\s+(\S+)/);
  if (arMatch && arMatch[1] && !GENERIC_BRANCH_WORDS.has(arMatch[1]) && arMatch[1].length >= 3) {
    return arMatch[1];
  }
  const enMatch = norm.match(/\b(\S+)\s+branch\b/) || norm.match(/\bbranch\s+(\S+)\b/);
  if (enMatch && enMatch[1] && !GENERIC_BRANCH_WORDS.has(enMatch[1]) && enMatch[1].length >= 3) {
    return enMatch[1];
  }
  return null;
}

function resolveBranchFromHistory(question, recentChat = [], branches = []) {
  const qCtx = makeQueryCtx(question);
  if (
    hasAny(qCtx, [
      'كام', 'كم', 'عدد', 'يوم', 'شيت', 'ملف', 'pdf', 'كل الفروع', 'جميع الفروع',
      'مبيعات', 'مبيعاتنا', 'الشهر ده', 'اخر شهر', 'الاسبوع', 'اجمالي', 'بشكل عام',
      'how many', 'all branches', 'best day', 'this month', 'last week', 'total'
    ])
  ) {
    return null;
  }
  const isFollowUp = hasAny(qCtx, [
    'مخزونه', 'موظفينه', 'مبيعاته', 'مديره', 'وضعه', 'اخباره', 'الفرع ده', 'الفرع دا',
    'its stock', 'its staff', 'its sales', 'its manager', 'that branch', 'this branch'
  ]);
  if (!isFollowUp) return null;

  for (let i = recentChat.length - 1; i >= 0; i--) {
    const found = findMentionedBranches(recentChat[i]?.content || '', branches);
    if (found.length > 0) return found[0];
  }
  return null;
}

function findMentionedProduct(question, products = []) {
  const qCtx = makeQueryCtx(question);
  let best = null;
  let bestScore = 0;

  for (const p of products) {
    const sku = normalizeText(p.sku || '');
    const name = normalizeText(p.name || '');
    let score = 0;

    if (sku && qCtx.norm.includes(sku)) score += 100;
    if (name && qCtx.norm.includes(name)) score += 80;

    const words = name.split(' ').filter((w) => w.length >= 3);
    const matchedWords = words.filter((w) => hasKeyword(qCtx, w));
    if (matchedWords.length >= 2) {
      score += matchedWords.length * 20;
    } else if (matchedWords.length === 1 && matchedWords[0].length >= 5) {
      score += 15;
    }

    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore > 0 ? best : null;
}

function isScreenQuestion(question) {
  const qCtx = makeQueryCtx(question);
  return hasAny(qCtx, [
    'الارقام', 'الصفحه', 'الحلول', 'الحل الانسب', 'الحل الامثل', 'سيناريو', 'اعتماد',
    'اي حل', 'انسب حل', 'قارن', 'التصنيف', 'الفتره', 'المحدد', 'اركز', 'اعلي قيمه', 'ليه التصنيف',
    'these numbers', 'on this page', 'this page', 'which plan', 'which solution', 'which scenario',
    'explain this', 'explain these', 'explain the', 'adopt', 'why is this category', 'which period',
    'focus on', 'four plans', 'highest', 'top category'
  ]);
}

function explainScreen(question, pageContext, knowledge = {}) {
  const qCtx = makeQueryCtx(question);
  const ar = qCtx.ar;
  const scenarios = Array.isArray(pageContext?.scenarios) ? pageContext.scenarios : [];
  const ranked = [...scenarios].sort((a, b) => Number(b.profit || 0) - Number(a.profit || 0));
  const best = ranked[0];
  const lightestCash = [...scenarios].sort(
    (a, b) => Number(a.budgetUsed || 0) - Number(b.budgetUsed || 0)
  )[0];
  const chosen = scenarios.find((s) => s.id === pageContext?.chosenScenario);
  const money = (n) => Number(n || 0).toLocaleString();

  // 1) Question-specific: Why is this category the highest?
  if (hasAny(qCtx, ['التصنيف', 'category', 'ليه', 'why']) && !hasAny(qCtx, ['الفتره', 'period', 'سيناريو', 'حلول', 'plans'])) {
    const topCat = pageContext?.topCategory;
    const topAmt = Number(pageContext?.topCategoryAmount || 0);
    const totalVal = Number(pageContext?.totalValue || 0);
    const sharePct = totalVal > 0 ? Math.round((topAmt / totalVal) * 1000) / 10 : null;
    const allCats = (knowledge.summary?.topCategories || []).slice(0, 4);

    if (ar) {
      const lines = [
        topCat
          ? `تصنيف «${topCat}» هو الأعلى قيمة على الشاشة بإجمالي ${money(topAmt)}${sharePct !== null ? ` (يمثل ${sharePct}% من إجمالي قيمة الصفحة البالغة ${money(totalVal)})` : ''}.`
          : `لا يوجد تصنيف متصدر محدد على الشاشة حالياً (إجمالي الصفحة: ${money(totalVal)}).`
      ];
      if (allCats.length > 1) {
        lines.push(`ترتيب التصنيفات للمقارنة: ${allCats.map((c) => `${c.category} (${money(c.totalAmount)})`).join('، ')}.`);
      }
      lines.push('التفسير العملي: هذا التصنيف يقود الإيرادات أو حجم السجلات في القسم الحالي، ويُنصح بمراجعة مخزونه عبر الفروع وتوجيه ميزانية إعادة التوريد له أولاً.');
      return { answer: lines.join('\n'), citations: ['analytics-screen', 'top-category'] };
    }

    const lines = [
      topCat
        ? `"${topCat}" is the highest category on this screen at ${money(topAmt)}${sharePct !== null ? ` (${sharePct}% of the page total ${money(totalVal)})` : ''}.`
        : `No top category is highlighted on this screen yet (page total: ${money(totalVal)}).`
    ];
    if (allCats.length > 1) {
      lines.push(`Category ranking: ${allCats.map((c) => `${c.category} (${money(c.totalAmount)})`).join(', ')}.`);
    }
    lines.push('Practical takeaway: This category drives the largest share of value in the current view — prioritize its stock availability across branches.');
    return { answer: lines.join('\n'), citations: ['analytics-screen', 'top-category'] };
  }

  // 2) Question-specific: Which period should I focus on?
  if (hasAny(qCtx, ['الفتره', 'اركز', 'period', 'focus']) && !hasAny(qCtx, ['سيناريو', 'حلول', 'plans', 'adopt'])) {
    const ts = Array.isArray(knowledge.timeseries) ? knowledge.timeseries : [];
    const sorted = [...ts].sort((a, b) => Number(b.totalAmount || 0) - Number(a.totalAmount || 0));
    const peak = sorted[0];
    const low = sorted[sorted.length - 1];

    if (ar) {
      const lines = [];
      if (pageContext?.focusLabel) {
        lines.push(`الفترة المحددة حالياً على الشاشة: ${pageContext.focusLabel}${pageContext.focusDetail ? ` — ${pageContext.focusDetail}` : ''}.`);
      }
      if (peak) {
        lines.push(`• فترة الذروة للتركيز والتوسع: ${peak.date} بإجمالي ${money(peak.totalAmount)} (${peak.totalQuantity} وحدة).`);
      }
      if (low && low.date !== peak?.date) {
        lines.push(`• الفترة الأقل أداءً للمعالجة: ${low.date} بإجمالي ${money(low.totalAmount)} — راجع أسباب الانخفاض أو نقص المخزون خلالها.`);
      }
      if (lines.length === 0) {
        lines.push(`إجمالي السجلات المعروضة ${pageContext?.totalRecords ?? 0} بقيمة ${money(pageContext?.totalValue)}. اختر نقطة على الرسم البياني لتحديد فترة معينة.`);
      }
      return { answer: lines.join('\n'), citations: ['analytics-screen', 'period-focus'] };
    }

    const lines = [];
    if (pageContext?.focusLabel) {
      lines.push(`Currently focused period on screen: ${pageContext.focusLabel}${pageContext.focusDetail ? ` — ${pageContext.focusDetail}` : ''}.`);
    }
    if (peak) {
      lines.push(`• Peak period to double down on: ${peak.date} at ${money(peak.totalAmount)} (${peak.totalQuantity} units).`);
    }
    if (low && low.date !== peak?.date) {
      lines.push(`• Weakest period to investigate: ${low.date} at ${money(low.totalAmount)} — check stockouts or demand drops.`);
    }
    if (lines.length === 0) {
      lines.push(`Showing ${pageContext?.totalRecords ?? 0} records totaling ${money(pageContext?.totalValue)}. Click a chart point to focus a specific period.`);
    }
    return { answer: lines.join('\n'), citations: ['analytics-screen', 'period-focus'] };
  }

  // 3) General screen reading & OR Optimizer scenario comparison
  if (ar) {
    const lines = ['قراءة الصفحة دي من الأرقام اللي قدامك:'];
    if (pageContext?.totalRecords != null) {
      lines.push(
        `• ${pageContext.totalRecords} سجل محلل بإجمالي قيمة ${money(pageContext.totalValue)}${pageContext.domain ? ` داخل قسم ${pageContext.domain}` : ''}.`
      );
    }
    if (pageContext?.topCategory) {
      lines.push(`• أعلى تصنيف ظاهر: «${pageContext.topCategory}» بقيمة ${money(pageContext.topCategoryAmount)}.`);
    }
    if (pageContext?.focusLabel) {
      lines.push(`• المحدد دلوقتي: ${pageContext.focusLabel}. ${pageContext.focusDetail || ''}`.trim());
    }
    if (scenarios.length) {
      lines.push('مقارنة الحلول المتاحة:');
      for (const s of scenarios) {
        lines.push(
          `• ${s.label}: صافي ربح ${money(s.profit)}${s.fulfillmentPct != null ? `، تغطية طلب ${s.fulfillmentPct}%` : ''}${s.budgetUsed != null ? `، صرف ${money(s.budgetUsed)} من ${money(s.cashBudget)}` : ''}.${s.note ? ` ${s.note}` : ''}`
        );
      }
      if (best) lines.push(`أعلى ربح رياضي على الشاشة: «${best.label}» (${money(best.profit)}).`);
      if (lightestCash && lightestCash.id !== best?.id) {
        lines.push(`أقل ضغط على السيولة: «${lightestCash.label}».`);
      }
      if (chosen) {
        lines.push(`الحل المعتمد حالياً: «${chosen.label}» بصافي ربح ${money(chosen.profit)}.`);
      } else {
        lines.push('لسه مفيش حل معتمد. اختار البطاقة اللي تناسب أولويتك واضغط «اعتماد هذا الحل».');
      }
      lines.push(
        'طريقة الاختيار: لو الهدف ربح أعلى خد أعلى رقم. لو السيولة ضيقة خد الأقل صرفاً. لو النواقص بتأثر على التسليم خد أولوية التسليم حتى لو الربح أقل.'
      );
    } else {
      lines.push('افتح تبويب «بحوث العمليات» عشان تقارن الحلول الأربعة وتعتمد واحد منهم.');
    }
    return { answer: lines.join('\n'), citations: ['analytics-screen'] };
  }

  const lines = ['Reading the numbers currently on this page:'];
  if (pageContext?.totalRecords != null) {
    lines.push(
      `• ${pageContext.totalRecords} analyzed records, total value ${money(pageContext.totalValue)}${pageContext.domain ? ` in ${pageContext.domain}` : ''}.`
    );
  }
  if (pageContext?.topCategory) {
    lines.push(`• Top visible category: "${pageContext.topCategory}" at ${money(pageContext.topCategoryAmount)}.`);
  }
  if (pageContext?.focusLabel) {
    lines.push(`• Current focus: ${pageContext.focusLabel}. ${pageContext.focusDetail || ''}`.trim());
  }
  if (scenarios.length) {
    lines.push('Available plans:');
    for (const s of scenarios) {
      lines.push(
        `• ${s.label}: net profit ${money(s.profit)}${s.fulfillmentPct != null ? `, demand coverage ${s.fulfillmentPct}%` : ''}${s.budgetUsed != null ? `, spend ${money(s.budgetUsed)} of ${money(s.cashBudget)}` : ''}.${s.note ? ` ${s.note}` : ''}`
      );
    }
    if (best) lines.push(`Highest mathematical profit on screen: "${best.label}" (${money(best.profit)}).`);
    if (lightestCash && lightestCash.id !== best?.id) {
      lines.push(`Lightest cash use: "${lightestCash.label}".`);
    }
    if (chosen) {
      lines.push(`Adopted plan: "${chosen.label}" at net profit ${money(chosen.profit)}.`);
    } else {
      lines.push('No plan is adopted yet. Pick the card that matches your priority and press "Adopt this plan".');
    }
    lines.push(
      'How to choose: take the highest profit if growth is the goal, the lowest spend if cash is tight, or the delivery-first plan if stockouts are hurting service.'
    );
  } else {
    lines.push('Open the OR Optimizer view to compare the four plans and adopt one.');
  }
  return { answer: lines.join('\n'), citations: ['analytics-screen'] };
}

const SEARCH_STOP_WORDS = new Set([
  'what', 'which', 'where', 'when', 'how', 'many', 'does', 'this', 'that', 'with', 'from', 'the', 'and', 'for', 'are',
  'search', 'find', 'total', 'sum', 'sales', 'revenue', 'sheet', 'sheets', 'file', 'files', 'pdf', 'excel', 'csv', 'about',
  'ايه', 'اي', 'كام', 'كم', 'عندنا', 'موجود', 'في', 'من', 'علي', 'عن', 'اللي', 'ده', 'دي', 'هل', 'ما', 'هو', 'هي',
  'ابحث', 'دور', 'شيت', 'ملف', 'ملفات', 'اجمالي', 'مجموع', 'مبيعات', 'بي', 'اف'
].map(normalizeText));

function extractSearchTerms(question) {
  const norm = normalizeText(question);
  return tokenize(norm).filter((t) => t.length >= 3 && !SEARCH_STOP_WORDS.has(t));
}

function searchUploadedFiles(question, sheets = []) {
  const terms = extractSearchTerms(question);
  if (terms.length === 0) return [];

  const matches = [];
  for (const file of sheets) {
    const fileHits = [];
    let numericSum = 0;
    let matchedRowCount = 0;

    if (file.text) {
      const lines = file.text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      for (const line of lines) {
        const lower = normalizeText(line);
        if (terms.some((t) => lower.includes(t))) {
          if (fileHits.length < 4) fileHits.push(line.trim().slice(0, 180));
        }
      }
    }
    if (Array.isArray(file.sampleRows)) {
      for (const row of file.sampleRows) {
        const joined = row.join(' | ');
        const lower = normalizeText(joined);
        if (terms.some((t) => lower.includes(t))) {
          matchedRowCount += 1;
          if (fileHits.length < 4) fileHits.push(joined.slice(0, 180));
          // Sum the last numeric-looking cell if available (common amount column)
          const numericCells = row
            .map((cell) => Number(String(cell ?? '').replace(/[^0-9.-]/g, '')))
            .filter((n) => Number.isFinite(n) && n > 0);
          if (numericCells.length > 0) {
            numericSum += numericCells[numericCells.length - 1];
          }
        }
      }
    }
    if (fileHits.length > 0) {
      matches.push({ fileName: file.fileName, excerpts: fileHits, matchedRowCount, numericSum });
    }
  }
  return matches;
}

function buildConversationalTurn(qCtx, knowledge) {
  const ar = qCtx.ar;
  const q = qCtx.norm;
  const { branches, staff, sheets, summary } = knowledge;
  const liveSalesAmount = summary?.commerce?.liveSalesAmount ?? 0;

  const isGreeting =
    /^(اهلا|ازيك|عامل ايه|السلام عليكم|صباح الخير|مساء الخير|هاي|مرحبا|hi|hello|hey|good morning|good evening)$/.test(q) ||
    (q.length <= 24 && /(ازيك|عامل ايه|السلام عليكم|صباح الخير|مساء الخير|how are you)/.test(q));
  if (isGreeting) {
    return {
      answer: ar
        ? `أهلاً بك! أنا مساعد NORTHACTIVE الذكي، متصل الآن ببياناتك الحية (${branches.length} فروع، ${staff.length} أعضاء، و${sheets.length} ملفات/شيتات بإجمالي مبيعات حية ${liveSalesAmount.toLocaleString()}).\nتحب نتكلم عن إيه النهاردة؟ تقدر تسألني عن أداء أي فرع، مقارنة الفروع، أرباح فترة معينة، النواقص، أو حتى محتوى أي شيت أو PDF.`
        : `Hello! I'm your NORTHACTIVE AI Copilot, connected live to your ${branches.length} branches, ${staff.length} staff, and ${sheets.length} uploaded files (${liveSalesAmount.toLocaleString()} live sales).\nWhat would you like to explore today? Ask about any branch, compare performance, check time-range revenue, low stock, or search inside your sheets & PDFs.`,
      citations: ['conversational-greeting']
    };
  }

  if (/^(شكرا|تسلم|ممتاز|تمام|حلو|عاش|thanks|thank you|great|awesome|cool|ok)$/.test(q)) {
    return {
      answer: ar
        ? 'العفو! تحت أمرك في أي وقت. لو حابب نراجع خطوة تانية أو نحلل قرار من بحوث العمليات، قولي فوراً.'
        : "You're welcome! Let me know whenever you want to analyze another branch, sheet, or Operations Research decision.",
      citations: ['conversational-ack']
    };
  }

  if (hasAny(qCtx, ['انت مين', 'مين انت', 'بتعمل ايه', 'تقدر تساعدني', 'تعرف تعمل ايه', 'who are you', 'what can you do', 'help me'])) {
    return {
      answer: ar
        ? `أنا المساعد التنفيذي لنظام NORTHACTIVE. أقدر أساعدك بشكل عملي في:\n• متابعة ومقارنة الفروع (${branches.length} فروع) ومعرفة مدير وطاقم وبصمة كل فرع.\n• تحليل المبيعات والأرباح لأي فترة زمنية (آخر شهر، آخر أسبوع، H1/H2، أو أفضل يوم).\n• قراءة والبحث داخل الشيتات والـ PDFs المرفوعة في Data Vault.\n• تحليل الأداء واقتراح قرارات تنفيذية مبنية على المخزون والسيولة.`
        : `I am the NORTHACTIVE Executive AI Copilot. I can help you:\n• Monitor & compare your ${branches.length} branches (managers, staff, biometric attendance, stock).\n• Analyze sales & revenue for any period (last 30 days, H1/H2, best/worst day).\n• Read and search inside uploaded Excel, CSV, and PDF files.\n• Analyze performance bottlenecks and recommend actionable decisions.`,
      citations: ['copilot-capabilities']
    };
  }

  return null;
}

function formatPeriodLabel(pm, ar) {
  return ar ? pm.labelAr : pm.labelEn;
}

function buildDeterministicAnswer(question, knowledge, learnedNote = null) {
  const qCtx = makeQueryCtx(question);
  const ar = qCtx.ar;
  const {
    summary,
    timeseries = [],
    profile,
    branches = [],
    staff = [],
    attendance = [],
    products = [],
    inventory = [],
    salesOrders = [],
    transfers = [],
    sheets = [],
    recentChat = []
  } = knowledge;

  const { overview, byDomain = [], topCategories = [] } = summary;
  const commerce = summary.commerce || {};
  const salesByBranch = commerce.salesByBranch || [];
  const lowStockItems = commerce.lowStockItems || [];
  const salesOrdersCount = commerce.salesOrdersCount ?? 0;
  const liveSalesAmount = commerce.liveSalesAmount ?? 0;

  if (learnedNote) {
    return {
      answer: ar
        ? `تم فهم وحفظ هذه المعلومة في ذاكرة المساعد الذكي: "${learnedNote}". سأعتمد عليها مع بيانات ${branches.length} فروع و${products.length} منتجات و${sheets.length} ملفات في تحليلاتي القادمة.`
        : `Got it — I saved this to the Business Brain: "${learnedNote}". I will combine it with your ${branches.length} branches, ${products.length} products, and ${sheets.length} files in future answers.`,
      citations: ['workspace_ai_profiles.learned_notes', `branches=${branches.length}`, `products=${products.length}`]
    };
  }

  const chatTurn = buildConversationalTurn(qCtx, knowledge);
  if (chatTurn) return chatTurn;

  // Entity extraction
  const explicitBranches = findMentionedBranches(question, branches);
  const followUpBranch = explicitBranches.length === 0 ? resolveBranchFromHistory(question, recentChat, branches) : null;
  const mentionedBranches = explicitBranches.length > 0 ? explicitBranches : followUpBranch ? [followUpBranch] : [];
  const unknownBranch = detectUnknownBranchQuery(question, mentionedBranches);
  const mentionedProduct = findMentionedProduct(question, products);

  const asksCountOrList = hasAny(qCtx, ['كام', 'كم', 'عدد', 'ايه هي', 'ما هي', 'قايمه', 'قائمه', 'اعرض', 'اذكر', 'how many', 'count', 'list', 'which']);
  const asksActiveOnly = hasAny(qCtx, ['نشط', 'نشطه', 'فعال', 'فعاله', 'active']) && !hasAny(qCtx, ['غير نشط', 'inactive']);
  const asksInactiveOnly = hasAny(qCtx, ['غير نشط', 'معطل', 'متوقف', 'inactive']);
  const asksCompare = hasAny(qCtx, ['قارن', 'مقارنه', 'الفرق بين', 'compare', 'comparison', 'versus', 'vs']);
  const asksBranchWord = hasAny(qCtx, ['فرع', 'فروع', 'branch', 'branches']);
  const asksSalesWord = hasAny(qCtx, ['مبيع', 'مبيعات', 'ايراد', 'ارباح', 'ربح', 'دخل', 'كاش', 'فلوس', 'sales', 'revenue', 'profit', 'cash']);
  const asksStaffWord = hasAny(qCtx, ['موظف', 'موظفين', 'فريق', 'طاقم', 'بصم', 'حضور', 'انصراف', 'مدير', 'مدراء', 'staff', 'employee', 'employees', 'team', 'attendance', 'biometric', 'check in', 'check-in', 'check out', 'check-out', 'manager']);
  const asksStockWord = hasAny(qCtx, ['مخزون', 'ناقص', 'نواقص', 'بضاعه', 'جرد', 'شورتدج', 'قربت تخلص', 'خلص', 'اعاده طلب', 'low stock', 'shortage', 'inventory', 'reorder', 'stock']);
  const asksProductWord = hasAny(qCtx, ['منتج', 'منتجات', 'اسعار', 'سعر', 'كاتالوج', 'كتالوج', 'product', 'products', 'price', 'prices', 'sku', 'catalog']);
  const asksTransferWord = hasAny(qCtx, ['تحويل', 'تحويلات', 'نقل مخزون', 'transfer', 'transfers']);
  const asksOrderWord = hasAny(qCtx, ['طلب', 'طلبات', 'اوردر', 'اوردرات', 'فواتير', 'order', 'orders']) && !hasKeyword(qCtx, 'reorder');
  const asksDayWord = hasAny(qCtx, ['يوم', 'day', 'peak']);
  const asksBestOrWorst = hasAny(qCtx, ['افضل', 'احسن', 'اعلي', 'اكبر', 'اسوا', 'اقل', 'best', 'top', 'peak', 'highest', 'worst', 'lowest']);
  const asksWorstSpecifically = hasAny(qCtx, ['اسوا', 'اقل', 'worst', 'lowest']);
  const asksOrWord = hasAny(qCtx, ['بحوث العمليات', 'سمبلكس', 'سيمبلكس', 'تحليل الحساسيه', 'اسعار الظل', 'تحسين المخزون', 'operations research', 'simplex', 'shadow price', 'sensitivity analysis', 'linear programming']) || hasWord(qCtx, 'lp');
  const asksSheetWord = hasAny(qCtx, ['شيت', 'شيتات', 'ملف', 'ملفات', 'اكسل', 'بي دي اف', 'pdf', 'sheet', 'sheets', 'excel', 'csv', 'file', 'files']);
  const asksSearchWord = hasAny(qCtx, ['ابحث', 'دور', 'اجمالي', 'مجموع', 'search', 'find', 'total', 'sum']);
  const asksCategoryWord = hasAny(qCtx, ['تصنيف', 'فئه', 'فئات', 'category', 'categories']);
  const asksPerfWord = hasAny(qCtx, ['تحليل', 'اداء', 'قرار', 'توصي', 'نصيح', 'نعمل ايه', 'رايك', 'analy', 'decision', 'recommend', 'advice', 'action']);
  const asksSummaryWord = hasAny(qCtx, ['ملخص', 'نظره عامه', 'summary', 'overview']);
  const asksIdentityWord = hasAny(qCtx, ['شغال', 'نشاط', 'بيبيع', 'بنبيع', 'عملاء', 'عملاونا', 'عملا', 'زبون', 'زباين', 'مجال', 'هدف', 'business', 'customer', 'customers', 'client', 'clients', 'what do we', 'who are', 'purpose']);
  const asksProfitWord = hasAny(qCtx, [
    'صافي الربح', 'مكسب', 'بنكسب', 'بنخسر', 'خساره', 'مصاريف', 'مصروفات', 'تكلفه', 'تكاليف', 'هامش', 'ربحيه',
    'net profit', 'margin', 'expenses', 'expense', 'cost', 'cogs', 'profitable', 'profitability', 'break even', 'breakeven'
  ]);
  const asksGrowthWord =
    hasAny(qCtx, ['ازاي ازود', 'ازاي نزيد', 'ازاي نحسن', 'ازاي ارفع', 'ازاي نكبر', 'زياده المبيعات', 'تحسين المبيعات', 'grow sales', 'increase sales', 'increase revenue', 'boost sales', 'improve sales', 'how to grow']) ||
    (hasAny(qCtx, ['ازاي', 'كيف', 'طريقه', 'how to', 'how can']) && hasAny(qCtx, ['ازود', 'زياده', 'نحسن', 'ارفع', 'نكبر', 'grow', 'increase', 'boost', 'improve']));
  const asksDiagWord = hasAny(qCtx, ['ليه', 'لماذا', 'سبب', 'مشكله', 'مشاكل', 'قليله', 'قليل', 'ضعيفه', 'ضعيف', 'واقع', 'مفيش', 'صفر', 'why', 'reason', 'issue', 'problem', 'low', 'weak', 'zero', 'no sales']);

  // Score intents
  const scores = {
    or_simplex: asksOrWord ? 100 : 0,
    branch_compare: asksCompare && (asksBranchWord || mentionedBranches.length >= 2) ? 95 : 0,
    transfers: asksTransferWord ? 90 : 0,
    branch_diagnosis: mentionedBranches.length === 1 && asksDiagWord && !asksStockWord ? 94 : 0,
    branch_staff: asksStaffWord && !asksSalesWord ? (mentionedBranches.length === 1 ? 92 : 78) : 0,
    branch_count: asksBranchWord && asksCountOrList && !asksStaffWord && !asksSalesWord && !asksCompare && mentionedBranches.length === 0 ? 88 : 0,
    unknown_branch: unknownBranch && !asksCountOrList ? 87 : 0,
    product_catalog: (mentionedProduct ? 91 : 0) + (asksProductWord ? 76 : 0) - (asksStockWord ? 15 : 0),
    low_stock: asksStockWord ? 86 : 0,
    orders_count: asksOrderWord && (asksCountOrList || !asksSalesWord) ? 84 : 0,
    timeseries_day: asksDayWord && asksBestOrWorst ? 85 : 0,
    branch_detail: mentionedBranches.length === 1 ? (knowledge.periodMetrics ? 89 : 80) : 0,
    profit_margin_expenses: asksProfitWord ? 87 : 0,
    time_range_sales: knowledge.periodMetrics ? 83 : 0,
    growth_advice: asksGrowthWord ? 86 : 0,
    sheet_search_agg: 0,
    sheet_list: 0,
    top_category: asksCategoryWord && (asksBestOrWorst || asksCountOrList) ? 77 : 0,
    branch_sales: asksSalesWord || (asksBranchWord && !asksCountOrList) ? 70 : 0,
    performance_analysis: asksPerfWord && !(asksSummaryWord && !hasAny(qCtx, ['قرار', 'توصي', 'decision', 'recommend', 'advice'])) ? 72 : 0,
    business_identity: asksIdentityWord ? 74 : 0,
    workspace_summary: asksSummaryWord ? 75 : 10
  };

  // Sheet search vs list scoring
  const searchTerms = extractSearchTerms(question);
  const fileMatches = sheets.length > 0 ? searchUploadedFiles(question, sheets) : [];
  if (asksSheetWord && (asksSearchWord || searchTerms.length > 0) && fileMatches.length > 0) {
    scores.sheet_search_agg = 93;
  } else if (asksSheetWord && asksSearchWord && searchTerms.length > 0) {
    scores.sheet_search_agg = 88;
  } else if (asksSheetWord) {
    scores.sheet_list = 82;
  } else if (fileMatches.length > 0 && !asksSalesWord && !asksProductWord && !asksCategoryWord && !asksSummaryWord) {
    scores.sheet_search_agg = 68;
  }

  // Pick top-scoring intent
  const rankedIntents = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const topIntent = rankedIntents[0][0];

  // 1. OR / Simplex LP / Sensitivity Analysis / Shadow Prices
  if (topIntent === 'or_simplex') {
    const lowCount = lowStockItems.length;
    const activeBranches = branches.filter((b) => b.status === 'ACTIVE').length;
    return {
      answer: ar
        ? `نموذج بحوث العمليات (OR Optimizer / Simplex LP) يحل مسألة تعظيم صافي الربح وتوزيع المخزون رياضياً عبر ${activeBranches} فروع نشطة (${branches.length} إجمالاً) مع مراعاة قيود السيولة والطلب.\n• الحل الأمثل (Simplex LP): يحدد الكميات المثلى لكل صنف وفرع بدلاً من التقدير اليدوي (يوجد حالياً ${lowCount} صنف منخفض المخزون يحتاج تغطية).\n• تحليل الحساسية (Sensitivity Analysis): يقيس مدى استقرار الربح لو تغير سعر البيع أو تكلفة التوريد.\n• أسعار الظل (Shadow Prices): توضح مقدار الزيادة في صافي الربح لو أضفنا وحدة واحدة من المورد المقيد (مثل السيولة أو سعة المخزن).\nافتح تبويب «التحليلات ← بحوث العمليات» لمقارنة الحلول الأربعة واعتماد الأنسب.`
        : `The Operations Research (OR) Optimizer uses Simplex Linear Programming to mathematically maximize net profit and allocate stock across your ${activeBranches} active branches (${branches.length} total) under cash and demand constraints.\n• Simplex LP Solution: Computes exact unit allocations per SKU/branch (currently ${lowCount} low-stock alerts need coverage).\n• Sensitivity Analysis: Shows how much profit/cost parameters can shift before the optimal plan changes.\n• Shadow Prices: Measure the exact marginal profit gained by relaxing a binding constraint (e.g., +1 unit of cash budget or warehouse capacity).\nOpen Analytics → OR Optimizer to compare the four scenarios and adopt one.`,
      citations: [`or-simplex`, `branches=${branches.length}`, `lowStock=${lowCount}`]
    };
  }

  // 1b. Branch Diagnosis (why a specific branch has low/zero sales or issues)
  if (topIntent === 'branch_diagnosis' && mentionedBranches.length === 1) {
    const br = mentionedBranches[0];
    const brStaff = staff.filter((m) => m.branchId === br.id);
    const brSales = salesByBranch.find((s) => s.branchId === br.id);
    const brInventory = inventory.filter((i) => i.branchId === br.id);
    const brLowStock = brInventory.filter((i) => Number(i.quantity || 0) <= Number(i.reorderLevel || 0));
    const totalUnits = brInventory.reduce((acc, i) => acc + Number(i.quantity || 0), 0);
    const causes = [];
    const actions = [];

    if (br.status !== 'ACTIVE') {
      causes.push(ar ? `• حالة الفرع [${br.status}] (غير نشط حالياً).` : `• Branch status is [${br.status}] (currently inactive).`);
      actions.push(ar ? 'تفعيل الفرع من إعدادات الفروع قبل تسجيل المبيعات.' : 'Activate the branch in Branch settings.');
    }
    if (!br.managerName && !br.managerEmail) {
      causes.push(ar ? '• لا يوجد مدير فرع معيّن.' : '• No branch manager assigned.');
      actions.push(ar ? 'تعيين مدير مسؤول للفرع لمتابعة التشغيل.' : 'Assign a Branch Manager.');
    }
    if (brStaff.length === 0) {
      causes.push(ar ? '• عدد الموظفين المعيّنين للفرع = 0.' : '• 0 staff members assigned to this branch.');
      actions.push(ar ? 'إسناد موظفين للفرع من صفحة الفريق.' : 'Assign staff to this branch in Team.');
    }
    if (totalUnits === 0) {
      causes.push(ar ? '• المخزون المتاح في الفرع = 0 قطعة.' : '• Available branch inventory = 0 units.');
      actions.push(ar ? 'تنفيذ تحويل مخزني للفرع لتوفير بضاعة للبيع.' : 'Create a stock transfer to supply this branch.');
    } else if (brLowStock.length > 0) {
      causes.push(ar ? `• يوجد ${brLowStock.length} أصناف منخفضة المخزون.` : `• ${brLowStock.length} low-stock SKUs.`);
      actions.push(ar ? 'إعادة توريد الأصناف الناقصة.' : 'Restock low-inventory SKUs.');
    }
    if (!brSales || Number(brSales.totalAmount || 0) === 0) {
      causes.push(ar ? '• المبيعات الحية المسجلة للفرع = 0.' : '• Recorded live sales = 0.');
    }

    return {
      answer: ar
        ? `تشخيص أداء فرع "${br.name}" (${br.code}):\n${causes.join('\n') || '• الأداء مستقر دون عوائق تشغيلية واضحة.'}${actions.length ? `\n\nالخطوات المقترحة:\n${actions.map((a, i) => `${i + 1}. ${a}`).join('\n')}` : ''}`
        : `Diagnosis for "${br.name}" (${br.code}):\n${causes.join('\n') || '• No obvious operational blockers detected.'}${actions.length ? `\n\nRecommended next steps:\n${actions.map((a, i) => `${i + 1}. ${a}`).join('\n')}` : ''}`,
      citations: [`diagnosis:${br.code}`, `staff=${brStaff.length}`, `units=${totalUnits}`, `sales=${brSales?.totalAmount ?? 0}`]
    };
  }

  // 1c. Profit, Margin & Expenses
  if (topIntent === 'profit_margin_expenses') {
    const pm = knowledge.periodMetrics;
    const sheetSalesRow = byDomain.find((d) => String(d.domain || '').toUpperCase() === 'SALES');
    const sheetRev = pm ? Number(pm.sheetRevenue || 0) : Number(sheetSalesRow?.totalAmount ?? 0);
    const liveRev = pm ? Number(pm.liveRevenue || 0) : Number(liveSalesAmount || 0);
    const ordersCnt = pm ? Number(pm.liveOrders || 0) : Number(salesOrdersCount || 0);
    const totalGrossRev = liveRev + sheetRev;
    const periodLabel = pm ? formatPeriodLabel(pm, ar) : ar ? 'الإجمالي الكلي' : 'All-Time';

    return {
      answer: ar
        ? `ملخص الإيرادات وصافي الربح (${periodLabel}):\n• المبيعات الحية: ${liveRev.toLocaleString()} (${ordersCnt} طلب)\n• مبيعات الشيتات المستوردة: ${sheetRev.toLocaleString()}\n• إجمالي الإيرادات: ${totalGrossRev.toLocaleString()}\n• المصاريف والتكلفة (COGS): غير مسجل جدول مصاريف/تكاليف منفصل في قاعدة البيانات حالياً، لذلك الرقم يعبر عن إجمالي الإيرادات (Gross Revenue) قبل خصم التكاليف.\n• لتحسين الربحية: راقب ${lowStockItems.length} تنبيه نواقص مخزون وراجع «بحوث العمليات» لتعظيم صافي الربح ضمن حدود السيولة.`
        : `Revenue, Profit & Expenses (${periodLabel}):\n• Live Sales: ${liveRev.toLocaleString()} (${ordersCnt} orders)\n• Imported Sheet Sales: ${sheetRev.toLocaleString()}\n• Total Gross Revenue: ${totalGrossRev.toLocaleString()}\n• Expenses / COGS: No separate expense or COGS ledger is tracked in the database yet, so this reflects gross sales revenue before operating costs.\n• Margin lever: address ${lowStockItems.length} low-stock alerts and review Analytics → OR Optimizer for profit-maximizing stock allocation.`,
      citations: [`revenue=${totalGrossRev}`, `live=${liveRev}`, `sheet=${sheetRev}`, `lowStock=${lowStockItems.length}`]
    };
  }

  // 1d. Actionable Growth Advice
  if (topIntent === 'growth_advice') {
    const inactiveBranches = branches.filter((b) => b.status !== 'ACTIVE');
    const branchSalesMap = new Map(salesByBranch.map((s) => [s.branchId, s]));
    const zeroSaleActive = branches.filter((b) => b.status === 'ACTIVE' && !branchSalesMap.has(b.id));
    const topBranch = salesByBranch[0];
    const topCat = topCategories[0];
    const tips = [];

    if (lowStockItems.length > 0) {
      const sample = lowStockItems.slice(0, 2).map((i) => `${i.productName} (${i.branchName})`).join(ar ? '، ' : ', ');
      tips.push(
        ar
          ? `1. أوقف خسارة المبيعات بسبب النواقص: يوجد ${lowStockItems.length} أصناف منخفضة المخزون (مثل: ${sample}) — أعد توريدها أو حوّل مخزوناً لها فوراً.`
          : `1. Stop stockout losses: ${lowStockItems.length} low-stock items (e.g., ${sample}) — restock or transfer inventory immediately.`
      );
    }
    if (zeroSaleActive.length > 0) {
      const names = zeroSaleActive.map((b) => b.name).join(ar ? '، ' : ', ');
      tips.push(
        ar
          ? `2. فعّل الفروع الصفرية: (${names}) نشطة لكن مبيعاتها 0 — خصص لها مخزوناً وطاقماً وحملة تنشيطية.`
          : `2. Activate zero-sale branches: (${names}) are ACTIVE with 0 sales — allocate inventory, staff, and local promos.`
      );
    }
    if (inactiveBranches.length > 0) {
      const names = inactiveBranches.map((b) => b.name).join(ar ? '، ' : ', ');
      tips.push(
        ar
          ? `3. مراجعة الفروع المتوقفة: (${names}) حالتها INACTIVE — تفعيلها يفتح قناة بيع إضافية.`
          : `3. Review inactive branches: (${names}) are INACTIVE — reactivating them unlocks additional sales capacity.`
      );
    }
    if (topCat || topBranch) {
      tips.push(
        ar
          ? `4. ركّز على الفئة والفرع الأعلى أداءً: ${topCat ? `تصنيف "${topCat.category}" (${topCat.totalAmount})` : ''}${topBranch ? ` وفرع "${topBranch.branchName}" (${topBranch.totalAmount})` : ''} — توسّع في المنتجات المكملة لها واستخدم «بحوث العمليات» لتوزيع السيولة.`
          : `4. Double down on winners: ${topCat ? `category "${topCat.category}" (${topCat.totalAmount})` : ''}${topBranch ? ` and branch "${topBranch.branchName}" (${topBranch.totalAmount})` : ''} — expand complementary SKUs and use OR Optimizer for cash allocation.`
      );
    }

    return {
      answer: ar
        ? `خطة عملية لزيادة المبيعات بناءً على بياناتك الحالية:\n${tips.join('\n')}`
        : `Data-backed plan to grow sales:\n${tips.join('\n')}`,
      citations: [`lowStock=${lowStockItems.length}`, `zeroSaleBranches=${zeroSaleActive.length}`, `inactive=${inactiveBranches.length}`]
    };
  }

  // 2. Branch comparison (filtered if >= 2 branches mentioned)
  if (topIntent === 'branch_compare') {
    const targetBranches = mentionedBranches.length >= 2 ? mentionedBranches : branches;
    const pmBranchMap = new Map((knowledge.periodMetrics?.branchSales || []).map((b) => [b.branchId, b]));
    const rows = targetBranches.map((b) => {
      const s = salesByBranch.find((x) => x.branchId === b.id);
      const ps = pmBranchMap.get(b.id);
      const invCount = inventory.filter((i) => i.branchId === b.id).reduce((acc, i) => acc + Number(i.quantity || 0), 0);
      const staffCount = staff.filter((m) => m.branchId === b.id).length;
      const salesText = knowledge.periodMetrics
        ? `${ps ? ps.revenue : 0} (${formatPeriodLabel(knowledge.periodMetrics, ar)}) / إجمالي ${s ? s.totalAmount : 0}`
        : `${s ? `${s.totalAmount} (${s.orderCount} ${ar ? 'طلب' : 'orders'})` : '0'}`;
      return ar
        ? `• ${b.name} (${b.code}) [${b.status}]: مبيعات ${salesText} | مخزون ${invCount} قطعة | طاقم ${staffCount} | المدير: ${b.managerName || 'غير معين'}`
        : `• ${b.name} (${b.code}) [${b.status}]: Sales ${salesText} | Stock ${invCount} units | Staff ${staffCount} | Manager: ${b.managerName || 'Unassigned'}`;
    });
    return {
      answer: ar
        ? `مقارنة الفروع (${targetBranches.length}):\n${rows.join('\n')}`
        : `Branch Comparison (${targetBranches.length} branches):\n${rows.join('\n')}`,
      citations: targetBranches.map((b) => b.code)
    };
  }

  // 3. Branch transfers
  if (topIntent === 'transfers') {
    const pending = transfers.filter((t) => t.status === 'PENDING');
    const completed = transfers.filter((t) => t.status === 'COMPLETED');
    const lines = transfers.slice(0, 5).map((t) =>
      ar
        ? `• ${t.productName} (${t.quantity} وحدة): من ${t.fromBranchName} ← إلى ${t.toBranchName} [${t.status}]`
        : `• ${t.productName} (${t.quantity} units): ${t.fromBranchName} → ${t.toBranchName} [${t.status}]`
    );
    return {
      answer: ar
        ? `تحويلات المخزون بين الفروع: إجمالي ${transfers.length} تحويل (${completed.length} مكتمل، ${pending.length} قيد الانتظار).\n${lines.join('\n') || 'لا توجد تحويلات مسجلة بعد.'}`
        : `Branch Stock Transfers: ${transfers.length} total (${completed.length} completed, ${pending.length} pending).\n${lines.join('\n') || 'No transfers recorded yet.'}`,
      citations: [`transfers=${transfers.length}`, `pending=${pending.length}`]
    };
  }

  // 4. Staff & Biometric Attendance (branch-scoped if a branch is mentioned!)
  if (topIntent === 'branch_staff') {
    const targetBranch = mentionedBranches.length === 1 ? mentionedBranches[0] : null;
    const scopedStaff = targetBranch ? staff.filter((m) => m.branchId === targetBranch.id) : staff;
    const scopedAttendance = targetBranch ? attendance.filter((a) => a.branchId === targetBranch.id) : attendance;
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayPunches = scopedAttendance.filter((a) => String(a.recordedAt || '').slice(0, 10) === todayStr);
    const todayCheckIns = todayPunches.filter((a) => a.eventType === 'CHECK_IN');

    const staffLines = scopedStaff
      .map((m) => {
        const name = [m.firstName, m.lastName].filter(Boolean).join(' ') || m.email;
        return `• ${name} (${m.roleSlug}) — ${m.branchName ? `${m.branchName} (${m.branchCode})` : ar ? 'الإدارة العامة' : 'HQ'}`;
      })
      .join('\n');
    const attLines = (todayPunches.length > 0 ? todayPunches : scopedAttendance.slice(0, 5))
      .map((a) => `• ${a.employeeName} [${a.eventType}] @ ${a.branchName || 'HQ'} (${a.deviceUserId || 'FP'})`)
      .join('\n');

    if (targetBranch) {
      return {
        answer: ar
          ? `طاقم فرع "${targetBranch.name}" (${targetBranch.code}): ${scopedStaff.length} موظف/عضو (المدير: ${targetBranch.managerName || 'غير معين'}):\n${staffLines || 'لا يوجد موظفون معينون لهذا الفرع حالياً'}\n\nحضور البصمة للفرع اليوم (${todayStr}): ${todayCheckIns.length} تسجيل حضور (إجمالي الحركات: ${scopedAttendance.length}):\n${attLines || 'لا توجد بصمات مسجلة لهذا الفرع'}`
          : `Staff at "${targetBranch.name}" (${targetBranch.code}): ${scopedStaff.length} members (Manager: ${targetBranch.managerName || 'Unassigned'}):\n${staffLines || 'No staff assigned to this branch yet'}\n\nBiometric attendance today (${todayStr}): ${todayCheckIns.length} check-ins (total punches: ${scopedAttendance.length}):\n${attLines || 'No punches recorded for this branch'}`,
        citations: [`branch:${targetBranch.code}`, `staff=${scopedStaff.length}`, `attendance=${scopedAttendance.length}`]
      };
    }

    return {
      answer: ar
        ? `إجمالي أعضاء الفريق المسجلين: ${staff.length} موظف/عضو:\n${staffLines || 'لا يوجد'}\n\nحضور البصمة اليوم (${todayStr}): ${todayCheckIns.length} تسجيل حضور (إجمالي الحركات المسجلة: ${attendance.length}):\n${attLines || 'لا توجد بصمات مسجلة اليوم بعد'}`
        : `Total registered team members: ${staff.length}:\n${staffLines || 'None'}\n\nBiometric attendance today (${todayStr}): ${todayCheckIns.length} check-ins (total recorded punches: ${attendance.length}):\n${attLines || 'No punches today yet'}`,
      citations: [`staff=${staff.length}`, `todayCheckIns=${todayCheckIns.length}`, `attendanceTotal=${attendance.length}`]
    };
  }

  // 5. Branch Count & Directory (supports active/inactive filter)
  if (topIntent === 'branch_count') {
    const filtered = asksActiveOnly
      ? branches.filter((b) => b.status === 'ACTIVE')
      : asksInactiveOnly
        ? branches.filter((b) => b.status !== 'ACTIVE')
        : branches;

    const listText = filtered
      .map(
        (b, i) =>
          `${i + 1}. ${b.name} (${b.code}) — ${b.city || (ar ? 'غير محدد' : 'N/A')} [${b.status}] • ${ar ? 'المدير:' : 'Manager:'} ${b.managerName || b.managerEmail || (ar ? 'غير معين' : 'Unassigned')}`
      )
      .join('\n');

    const qualifierAr = asksActiveOnly ? 'النشطة ' : asksInactiveOnly ? 'غير النشطة ' : '';
    const qualifierEn = asksActiveOnly ? 'active ' : asksInactiveOnly ? 'inactive ' : '';

    return {
      answer: ar
        ? `عدد الفروع ${qualifierAr}حالياً هو ${filtered.length}${asksActiveOnly || asksInactiveOnly ? ` (من أصل ${branches.length} إجمالاً)` : ''}:\n${listText || 'لا يوجد'}`
        : `You currently have ${filtered.length} ${qualifierEn}branches${asksActiveOnly || asksInactiveOnly ? ` (out of ${branches.length} total)` : ''}:\n${listText || 'None'}`,
      citations: [`branches=${filtered.length}`, `totalBranches=${branches.length}`, ...filtered.map((b) => b.code)]
    };
  }

  // 6. Unknown branch explicitly named
  if (topIntent === 'unknown_branch') {
    const registeredList = branches.map((b) => `${b.name} (${b.code})`).join(ar ? '، ' : ', ');
    return {
      answer: ar
        ? `لا يوجد فرع مسجل باسم "${unknownBranch}" في مساحة العمل الحالية.\nالفروع المسجلة حالياً (${branches.length}): ${registeredList || 'لا يوجد'}.`
        : `There is no registered branch matching "${unknownBranch}" in this workspace.\nRegistered branches (${branches.length}): ${registeredList || 'None'}.`,
      citations: [`unknownBranch:${unknownBranch}`, `branches=${branches.length}`]
    };
  }

  // 7. Product Catalog & SKU / Price Lookup
  if (topIntent === 'product_catalog') {
    if (mentionedProduct) {
      const pInv = inventory.filter((i) => i.productId === mentionedProduct.id || i.sku === mentionedProduct.sku);
      const totalStock = pInv.reduce((acc, i) => acc + Number(i.quantity || 0), 0);
      const invLines = pInv.map((i) => `${i.branchName}: ${i.quantity} (حد إعادة الطلب: ${i.reorderLevel})`).join(ar ? '، ' : ', ');
      const pSales = salesOrders.filter((s) => s.productId === mentionedProduct.id || s.sku === mentionedProduct.sku);
      const pSalesAmt = pSales.reduce((acc, s) => acc + Number(s.totalAmount || 0), 0);

      return {
        answer: ar
          ? `تفاصيل المنتج "${mentionedProduct.name}" (${mentionedProduct.sku}):\n• سعر الوحدة: ${mentionedProduct.unitPrice}\n• المخزون الإجمالي عبر الفروع: ${totalStock} قطعة${invLines ? ` (${invLines})` : ''}\n• المبيعات المسجلة: ${pSalesAmt} من ${pSales.length} طلب`
          : `Product Details — "${mentionedProduct.name}" (${mentionedProduct.sku}):\n• Unit Price: ${mentionedProduct.unitPrice}\n• Total Stock across branches: ${totalStock} units${invLines ? ` (${invLines})` : ''}\n• Recorded Sales: ${pSalesAmt} across ${pSales.length} orders`,
        citations: [`sku:${mentionedProduct.sku}`, `price=${mentionedProduct.unitPrice}`, `stock=${totalStock}`]
      };
    }

    if (products.length === 0) {
      return {
        answer: ar ? 'لا توجد منتجات مسجلة في الكتالوج حالياً.' : 'There are currently no products in the catalog.',
        citations: ['products=0']
      };
    }

    const lines = products.map((p, i) => {
      const stock = inventory
        .filter((inv) => inv.productId === p.id || inv.sku === p.sku)
        .reduce((acc, inv) => acc + Number(inv.quantity || 0), 0);
      return ar
        ? `${i + 1}. ${p.name} (${p.sku}) — السعر: ${p.unitPrice} | المخزون: ${stock} قطعة`
        : `${i + 1}. ${p.name} (${p.sku}) — Price: ${p.unitPrice} | Stock: ${stock} units`;
    });

    return {
      answer: ar
        ? `كتالوج المنتجات المسجلة (${products.length}):\n${lines.join('\n')}`
        : `Registered Product Catalog (${products.length} products):\n${lines.join('\n')}`,
      citations: [`products=${products.length}`]
    };
  }

  // 8. Low-stock / inventory (branch-scoped if a branch is mentioned)
  if (topIntent === 'low_stock') {
    const targetBranch = mentionedBranches.length === 1 ? mentionedBranches[0] : null;
    const scopedLowStock = targetBranch
      ? lowStockItems.filter((item) => item.branchId === targetBranch.id || item.branchName === targetBranch.name)
      : lowStockItems;
    const scopedInv = targetBranch ? inventory.filter((i) => i.branchId === targetBranch.id) : inventory;

    if (scopedLowStock.length > 0) {
      const itemsText = ar
        ? scopedLowStock
            .map(
              (item) =>
                `${item.productName} في فرع "${item.branchName}" (الكمية: ${item.quantity}، حد إعادة الطلب: ${item.reorderLevel})`
            )
            .join('، ')
        : scopedLowStock
            .map(
              (item) =>
                `${item.productName} at "${item.branchName}" (qty: ${item.quantity}, reorder level: ${item.reorderLevel})`
            )
            .join(', ');
      return {
        answer: ar
          ? `الأصناف منخفضة المخزون${targetBranch ? ` في فرع "${targetBranch.name}"` : ''} (${scopedLowStock.length}): ${itemsText}.`
          : `Low-stock items${targetBranch ? ` at "${targetBranch.name}"` : ''} (${scopedLowStock.length}): ${itemsText}.`,
        citations: scopedLowStock.map(
          (item) => `lowStock:${item.branchName}:${item.sku}=${item.quantity}/${item.reorderLevel}`
        )
      };
    }

    if (scopedInv.length > 0 && hasAny(qCtx, ['مخزون', 'جرد', 'inventory', 'stock'])) {
      const totalUnits = scopedInv.reduce((acc, i) => acc + Number(i.quantity || 0), 0);
      return {
        answer: ar
          ? `لا توجد نواقص مخزون حرجة${targetBranch ? ` في فرع "${targetBranch.name}"` : ''}. إجمالي المخزون الحالي: ${scopedInv.length} سجل مخزون (${totalUnits} قطعة).`
          : `No low-stock alerts${targetBranch ? ` at "${targetBranch.name}"` : ''}. Current inventory: ${scopedInv.length} records (${totalUnits} units).`,
        citations: [`inventory=${scopedInv.length}`, `units=${totalUnits}`]
      };
    }

    return {
      answer: ar
        ? 'لا توجد أصناف منخفضة المخزون حالياً في الفروع.'
        : 'There are currently no low-stock items across branches.',
      citations: ['commerce.lowStockItems = 0']
    };
  }

  // 9. Sales Orders Count
  if (topIntent === 'orders_count') {
    const branchBreakdown = salesByBranch
      .map((b) => `${b.branchName}: ${b.orderCount} (${b.totalAmount})`)
      .join(ar ? '، ' : ', ');
    const recentLines = salesOrders
      .slice(0, 4)
      .map((o) => `• ${o.productName} × ${o.quantity} = ${o.totalAmount} (${o.branchName})`)
      .join('\n');

    return {
      answer: ar
        ? `إجمالي طلبات البيع المسجلة: ${salesOrdersCount} طلب بقيمة إجمالية ${liveSalesAmount}.${branchBreakdown ? `\n• توزيع الفروع: ${branchBreakdown}.` : ''}${recentLines ? `\nأحدث الطلبات:\n${recentLines}` : ''}`
        : `Total recorded sales orders: ${salesOrdersCount} orders totaling ${liveSalesAmount}.${branchBreakdown ? `\n• By branch: ${branchBreakdown}.` : ''}${recentLines ? `\nRecent orders:\n${recentLines}` : ''}`,
      citations: [`orders=${salesOrdersCount}`, `liveSales=${liveSalesAmount}`]
    };
  }

  // 10. Best / Peak / Worst Day from Timeseries
  if (topIntent === 'timeseries_day' && timeseries.length > 0) {
    const sorted = [...timeseries].sort((a, b) => Number(b.totalAmount || 0) - Number(a.totalAmount || 0));
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];

    if (asksWorstSpecifically) {
      return {
        answer: ar
          ? `أسوأ (أقل) يوم من حيث القيمة/المبيعات في البيانات المسجلة هو ${worst.date} بإجمالي ${Number(worst.totalAmount).toLocaleString()} (${worst.totalQuantity} وحدة من ${worst.recordCount} سجل).\n• للمقارنة، أعلى يوم مسجل: ${best.date} بإجمالي ${Number(best.totalAmount).toLocaleString()}.`
          : `Worst (lowest) day by value/sales is ${worst.date} with ${Number(worst.totalAmount).toLocaleString()} (${worst.totalQuantity} units across ${worst.recordCount} records).\n• For comparison, best day: ${best.date} with ${Number(best.totalAmount).toLocaleString()}.`,
        citations: [`worstDay:${worst.date}=${worst.totalAmount}`, `bestDay:${best.date}=${best.totalAmount}`, `days=${timeseries.length}`]
      };
    }

    return {
      answer: ar
        ? `أفضل يوم من حيث القيمة/المبيعات في البيانات المسجلة هو ${best.date} بإجمالي ${Number(best.totalAmount).toLocaleString()} (${best.totalQuantity} وحدة من ${best.recordCount} سجل).\n• أقل يوم مسجل: ${worst.date} بإجمالي ${Number(worst.totalAmount).toLocaleString()}.`
        : `Best day by value/sales is ${best.date} with ${Number(best.totalAmount).toLocaleString()} (${best.totalQuantity} units across ${best.recordCount} records).\n• Lowest day: ${worst.date} with ${Number(worst.totalAmount).toLocaleString()}.`,
      citations: [`bestDay:${best.date}=${best.totalAmount}`, `days=${timeseries.length}`]
    };
  }

  // 11. Specific Branch Query (supports combined branch + timeRange!)
  if (topIntent === 'branch_detail' && mentionedBranches.length === 1) {
    const br = mentionedBranches[0];
    const brStaff = staff.filter((m) => m.branchId === br.id);
    const brAttendance = attendance.filter((a) => a.branchId === br.id);
    const brSales = salesByBranch.find((s) => s.branchId === br.id);
    const brInventory = inventory.filter((i) => i.branchId === br.id);
    const brLowStock = brInventory.filter((i) => Number(i.quantity || 0) <= Number(i.reorderLevel || 0));
    const totalUnits = brInventory.reduce((acc, i) => acc + Number(i.quantity || 0), 0);

    if (knowledge.periodMetrics) {
      const pm = knowledge.periodMetrics;
      const pmBr = (pm.branchSales || []).find((b) => b.branchId === br.id);
      const label = formatPeriodLabel(pm, ar);
      return {
        answer: ar
          ? `مبيعات وأداء فرع "${br.name}" (${br.code}) خلال (${label}):\n• مبيعات الفترة: ${pmBr ? `${pmBr.revenue} (${pmBr.orders} طلب)` : '0 (لا توجد طلبات مسجلة في هذه الفترة)'}\n• إجمالي مبيعات الفرع الكلية: ${brSales ? `${brSales.totalAmount} (${brSales.orderCount} طلب)` : '0'}\n• المخزون الحالي: ${brInventory.length} أصناف (${totalUnits} قطعة) | تنبيهات النواقص: ${brLowStock.length}`
          : `Sales & Performance for "${br.name}" (${br.code}) during (${label}):\n• Period Sales: ${pmBr ? `${pmBr.revenue} (${pmBr.orders} orders)` : '0 (no orders in this period)'}\n• All-time Branch Sales: ${brSales ? `${brSales.totalAmount} (${brSales.orderCount} orders)` : '0'}\n• Current Inventory: ${brInventory.length} SKUs (${totalUnits} units) | Low-stock alerts: ${brLowStock.length}`,
        citations: [`branch:${br.code}`, `period:${pm.labelEn}`, `periodSales=${pmBr?.revenue ?? 0}`]
      };
    }

    return {
      answer: ar
        ? `تقرير فرع "${br.name}" (${br.code}) — ${br.city || ''} [${br.status}]:\n• المدير المسؤول: ${br.managerName || br.managerEmail || 'لم يُعيّن بعد'}${br.phone ? ` (${br.phone})` : ''}\n• طاقم الفرع: ${brStaff.length} موظف | حركات البصمة: ${brAttendance.length}\n• المبيعات: ${brSales ? `${brSales.totalAmount} من ${brSales.orderCount} طلب` : '0 (لا توجد مبيعات مسجلة بعد)'}\n• المخزون: ${brInventory.length} أصناف (${totalUnits} قطعة) | تنبيهات النواقص: ${brLowStock.length}`
        : `Branch Report — "${br.name}" (${br.code}) [${br.status}]:\n• Manager: ${br.managerName || br.managerEmail || 'Unassigned'}${br.phone ? ` (${br.phone})` : ''}\n• Staff: ${brStaff.length} assigned | Biometric punches: ${brAttendance.length}\n• Sales: ${brSales ? `${brSales.totalAmount} across ${brSales.orderCount} orders` : '0 orders recorded'}\n• Inventory: ${brInventory.length} SKUs (${totalUnits} units) | Low-stock alerts: ${brLowStock.length}`,
      citations: [
        `branch:${br.code}`,
        `staff=${brStaff.length}`,
        `sales=${brSales?.totalAmount ?? 0}`,
        `skus=${brInventory.length}`
      ]
    };
  }

  // 12. Time-Range / Profit / Revenue Query
  if (topIntent === 'time_range_sales' && knowledge.periodMetrics) {
    const pm = knowledge.periodMetrics;
    const label = formatPeriodLabel(pm, ar);
    const totalRevenue = Number(pm.liveRevenue || 0) + Number(pm.sheetRevenue || 0);
    const decisions = buildPerformanceDecisions(knowledge, ar).join('\n');

    return {
      answer: ar
        ? `تحليل الإيرادات والمبيعات لفترة (${label}):\n• المبيعات الحية: ${pm.liveRevenue} (${pm.liveOrders} طلب)\n• إيرادات الشيتات المستوردة: ${pm.sheetRevenue} (${pm.sheetRecords} سجل)\n• إجمالي الإيرادات للفترة: ${totalRevenue}${pm.topBranchName ? `\n• أعلى فرع في الفترة: "${pm.topBranchName}" (${pm.topBranchAmount})` : ''}\n(ملاحظة: الأرقام تمثل إجمالي الإيرادات والمبيعات لعدم وجود جدول مصروفات/تكلفة منفصل).\n\nالقرارات والتوصيات المقترحة:\n${decisions}`
        : `Revenue & Sales Analysis for (${label}):\n• Live Sales: ${pm.liveRevenue} (${pm.liveOrders} orders)\n• Imported Sheets Revenue: ${pm.sheetRevenue} (${pm.sheetRecords} records)\n• Total Period Revenue: ${totalRevenue}${pm.topBranchName ? `\n• Top Branch in Period: "${pm.topBranchName}" (${pm.topBranchAmount})` : ''}\n(Note: Figures represent gross sales revenue since COGS/expenses are not tracked separately).\n\nRecommended Decisions:\n${decisions}`,
      citations: [
        `period:${pm.labelEn}`,
        `liveRevenue=${pm.liveRevenue}`,
        `sheetRevenue=${pm.sheetRevenue}`,
        `orders=${pm.liveOrders}`
      ]
    };
  }

  // 13. Sheet/PDF Search & Aggregation
  if (topIntent === 'sheet_search_agg') {
    const matchedCategory = (knowledge.allCategories || topCategories).find((c) =>
      searchTerms.some((t) => normalizeText(c.category || '').includes(t))
    );

    const parts = [];
    if (matchedCategory) {
      parts.push(
        ar
          ? `• إجمالي تصنيف "${matchedCategory.category}" في سجلات الشيتات المستوردة: ${Number(matchedCategory.totalAmount || 0).toLocaleString()} (${matchedCategory.recordCount ?? 0} سجل، كمية ${matchedCategory.totalQuantity ?? 0}).`
          : `• Aggregated total for "${matchedCategory.category}" across imported sheet records: ${Number(matchedCategory.totalAmount || 0).toLocaleString()} (${matchedCategory.recordCount ?? 0} records, qty ${matchedCategory.totalQuantity ?? 0}).`
      );
    }

    if (fileMatches.length > 0) {
      for (const m of fileMatches) {
        const aggNote =
          m.matchedRowCount > 0 && m.numericSum > 0
            ? ar
              ? ` (مجموع الصفوف الظاهرة: ${m.numericSum.toLocaleString()} عبر ${m.matchedRowCount} صف)`
              : ` (sample rows sum: ${m.numericSum.toLocaleString()} across ${m.matchedRowCount} rows)`
            : '';
        parts.push(`• ${m.fileName}${aggNote}:\n  ${m.excerpts.join('\n  ')}`);
      }
    }

    if (parts.length > 0) {
      return {
        answer: ar
          ? `نتائج البحث والتحليل داخل الملفات والشيتات:\n${parts.join('\n')}`
          : `Search & aggregation results from your uploaded files/sheets:\n${parts.join('\n')}`,
        citations: [
          ...(matchedCategory ? [`category:${matchedCategory.category}=${matchedCategory.totalAmount}`] : []),
          ...fileMatches.map((m) => `fileMatch:${m.fileName}`)
        ]
      };
    }

    return {
      answer: ar
        ? `لم أجد نتائج مطابقة لكلمات البحث (${searchTerms.join('، ')}) داخل الملفات المفهرسة حالياً.`
        : `No matching entries were found for (${searchTerms.join(', ')}) inside your parsed files.`,
      citations: [`searchTerms=${searchTerms.join(',')}`]
    };
  }

  // 14. Uploaded PDFs, Sheets & Files List
  if (topIntent === 'sheet_list') {
    if (sheets.length === 0) {
      return {
        answer: ar
          ? 'لا توجد شيتات أو ملفات مرفوعة حالياً في Data Vault.'
          : 'There are currently no uploaded sheets or files in Data Vault.',
        citations: ['dataVault.files = 0']
      };
    }

    const asksPdfSpecifically = hasAny(qCtx, ['pdf', 'بي دي اف']);
    const pdfs = sheets.filter((s) => s.kind === 'pdf' || String(s.fileName || '').toLowerCase().endsWith('.pdf'));

    if (asksPdfSpecifically && pdfs.length === 0) {
      return {
        answer: ar
          ? `لا توجد ملفات PDF مرفوعة حالياً (0 PDF). الملفات المرفوعة المتاحة هي ${sheets.length} ملفات جداول/بيانات: ${sheets.map((s) => s.fileName).join('، ')}.`
          : `There are currently 0 uploaded PDF files. Available files (${sheets.length}): ${sheets.map((s) => s.fileName).join(', ')}.`,
        citations: ['pdfs=0', `files=${sheets.length}`]
      };
    }

    const targetList = asksPdfSpecifically ? pdfs : sheets;
    const details = targetList
      .map((s) => {
        if (s.kind === 'pdf') {
          const snippet = s.text ? s.text.slice(0, 220).replace(/\s+/g, ' ') : ar ? 'PDF بدون نص مستخرج' : 'Scanned/image PDF';
          return ar
            ? `• ${s.fileName} (PDF${s.numPages ? `، ${s.numPages} صفحات` : ''}) — مقتطف: "${snippet}..."`
            : `• ${s.fileName} (PDF${s.numPages ? `, ${s.numPages} pages` : ''}) — Excerpt: "${snippet}..."`;
        }
        const cols = s.headers?.length ? s.headers.join(', ') : ar ? 'غير مفهرس' : 'binary/unparsed';
        return ar
          ? `• ${s.fileName} (${s.totalRows ?? 0} صف) — الأعمدة: [${cols}]`
          : `• ${s.fileName} (${s.totalRows ?? 0} rows) — Columns: [${cols}]`;
      })
      .join('\n');

    return {
      answer: ar
        ? `الملفات والشيتات والـ PDFs المرفوعة والمقروءة (${targetList.length}):\n${details}`
        : `Uploaded & parsed sheets / PDFs (${targetList.length}):\n${details}`,
      citations: targetList.map((s) => `file:${s.fileName}(rows=${s.totalRows ?? 0})`)
    };
  }

  // 15. Top Category by Revenue
  if (topIntent === 'top_category') {
    if (topCategories.length > 0) {
      const top = topCategories[0];
      const others = topCategories
        .slice(1, 5)
        .map((c) => `${c.category} (${c.totalAmount})`)
        .join(ar ? '، ' : ', ');
      return {
        answer: ar
          ? `أعلى تصنيف من حيث الإيرادات هو "${top.category}" بإجمالي ${top.totalAmount} (${top.recordCount ?? 0} سجل).${others ? `\n• باقي التصنيفات: ${others}.` : ''}`
          : `Top category by revenue is "${top.category}" with ${top.totalAmount} (${top.recordCount ?? 0} records).${others ? `\n• Other categories: ${others}.` : ''}`,
        citations: topCategories.slice(0, 4).map((c) => `category:${c.category}=${c.totalAmount}`)
      };
    }
    return {
      answer: ar
        ? 'لا توجد تصنيفات مسجلة في سجلات الشيتات المستوردة حالياً.'
        : 'No categories are currently recorded in imported sheet data.',
      citations: ['topCategories=0']
    };
  }

  // 16. Branch sales / revenue
  if (topIntent === 'branch_sales') {
    if (salesByBranch.length > 0) {
      const topBranch = salesByBranch[0];
      return {
        answer: ar
          ? `أعلى فرع مبيعاً هو "${topBranch.branchName}" (${topBranch.branchCode}) بإجمالي مبيعات ${topBranch.totalAmount} (${topBranch.orderCount} طلب، كمية ${topBranch.totalQuantity}). إجمالي المبيعات الحية عبر الفروع: ${liveSalesAmount} من ${salesOrdersCount} طلب.`
          : `Top branch by sales is "${topBranch.branchName}" (${topBranch.branchCode}) with ${topBranch.totalAmount} (${topBranch.orderCount} orders, qty ${topBranch.totalQuantity}). Total live sales across branches: ${liveSalesAmount} from ${salesOrdersCount} orders.`,
        citations: salesByBranch.map((b) => `${b.branchCode}: ${b.totalAmount} (${b.orderCount} orders)`)
      };
    }
  }

  // 17. Performance Analysis & Decision Making
  const totalSheetAmount = byDomain.reduce((acc, d) => acc + Number(d.totalAmount || 0), 0);
  if (topIntent === 'performance_analysis') {
    const decisions = buildPerformanceDecisions(knowledge, ar).join('\n');
    return {
      answer: ar
        ? `تحليل الأداء التنفيذي والقرارات المقترحة:\n• الفروع: ${branches.length} | الموظفون: ${staff.length} | البصمة: ${attendance.length}\n• المبيعات الحية: ${liveSalesAmount} (${salesOrdersCount} طلب) | سجلات الشيتات: ${overview.totalRecords} (قيمة ${totalSheetAmount})\n\nالقرارات المناسبة الآن:\n${decisions}`
        : `Executive Performance Analysis & Decisions:\n• Branches: ${branches.length} | Staff: ${staff.length} | Attendance punches: ${attendance.length}\n• Live Sales: ${liveSalesAmount} (${salesOrdersCount} orders) | Sheet records: ${overview.totalRecords} (value ${totalSheetAmount})\n\nRecommended Actions:\n${decisions}`,
      citations: [`branches=${branches.length}`, `liveSales=${liveSalesAmount}`, `lowStock=${lowStockItems.length}`]
    };
  }

  // 18. Business Identity, Activity, Purpose & Customers (honest customer reporting!)
  if (topIntent === 'business_identity') {
    const productNames = products.slice(0, 6).map((p) => `${p.name} (${p.sku})`).join(ar ? '، ' : ', ');
    const catNames = (topCategories || []).slice(0, 4).map((c) => c.category).join(ar ? '، ' : ', ');
    const notes = (profile.learnedNotes || []).slice(-3).map((n) => n.note).join(' | ');
    const asksCustomersOnly = hasAny(qCtx, ['عملاء', 'عملاونا', 'عملا', 'زبون', 'زباين', 'customer', 'customers', 'client', 'clients']);

    if (ar) {
      const parts = [];
      if (!asksCustomersOnly || profile.businessType) {
        parts.push(
          `طبيعة نشاط المكان: ${profile.businessType || 'نشاط تجاري متعدد الفروع'}${
            profile.productsServices ? ` — يعمل في: ${profile.productsServices}` : ''
          }.`
        );
      }
      if (profile.targetCustomers) {
        parts.push(`العملاء المستهدفون (من ملف النشاط): ${profile.targetCustomers}.`);
      } else if (asksCustomersOnly) {
        parts.push('لا يوجد جدول عملاء (CRM) منفصل مسجل حالياً في قاعدة البيانات (0 عملاء مسجلين في سجل عملاء مستقل).');
      }
      if (profile.businessGoals) parts.push(`الهدف التشغيلي: ${profile.businessGoals}.`);
      if (productNames) parts.push(`المنتجات المسجلة (${products.length}): ${productNames}.`);
      if (catNames) parts.push(`تصنيفات المنتجات في الشيتات: ${catNames}.`);
      if (notes) parts.push(`ملاحظات محفوظة من الشات: ${notes}.`);
      return {
        answer: parts.join('\n'),
        citations: [`profile:${profile.businessType || 'auto'}`, `products=${products.length}`]
      };
    }

    const parts = [
      `Business Profile: ${profile.businessType || 'Multi-branch retail & operations'}${
        profile.productsServices ? ` — ${profile.productsServices}` : ''
      }.`,
      profile.targetCustomers
        ? `Target Customers (from profile): ${profile.targetCustomers}.`
        : asksCustomersOnly
          ? 'There is currently no separate CRM customers table in the workspace (0 individual customer records).'
          : null,
      profile.businessGoals ? `Goals: ${profile.businessGoals}.` : null,
      productNames ? `Catalog (${products.length} products): ${productNames}.` : null,
      catNames ? `Product categories in sheets: ${catNames}.` : null,
      notes ? `Learned from chat: ${notes}.` : null
    ].filter(Boolean);

    return {
      answer: parts.join('\n'),
      citations: [`profile:${profile.businessType || 'auto'}`, `products=${products.length}`]
    };
  }

  // 19. Default grounded executive copilot summary
  const topCat = topCategories[0];
  const domainSummary = byDomain
    .map((d) => `${d.domain}: ${d.recordCount} (${d.totalAmount})`)
    .join(', ');

  return {
    answer: ar
      ? `ملخص المساعد الذكي لمساحة العمل (${profile.businessType || 'إدارة العمليات'}):\n• الفروع: ${branches.length} | الفريق: ${staff.length} | بصمات الحضور: ${attendance.length}\n• الملفات والشيتات: ${overview.totalFiles} (${overview.totalRecords} سجل محلل بإجمالي قيمة ${totalSheetAmount})\n• المبيعات الحية: ${liveSalesAmount} من ${salesOrdersCount} طلب | تنبيهات النواقص: ${lowStockItems.length}${topCat ? `\n• أعلى تصنيف: "${topCat.category}" (${topCat.totalAmount})` : ''}`
      : `Executive Workspace Summary (${profile.businessType || 'Operations'}):\n• Branches: ${branches.length} | Staff: ${staff.length} | Biometric punches: ${attendance.length}\n• Files & Sheets: ${overview.totalFiles} (${overview.totalRecords} analyzed records, total value ${totalSheetAmount})\n• Live Sales: ${liveSalesAmount} across ${salesOrdersCount} orders | Low-stock alerts: ${lowStockItems.length}${topCat ? `\n• Top category: "${topCat.category}" (${topCat.totalAmount})` : ''}`,
    citations: [
      `branches=${branches.length}`,
      `files=${overview.totalFiles}`,
      `records=${overview.totalRecords}`,
      domainSummary ? `byDomain: ${domainSummary}` : 'live-commerce'
    ]
  };
}

async function queryGemini(question, knowledge, verifiedDraft = null) {
  const apiKey = process.env.GEMINI_API_KEY !== undefined ? process.env.GEMINI_API_KEY : env.GEMINI_API_KEY;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
  const compactContext = {
    businessProfile: knowledge.profile,
    branches: knowledge.branches.map((b) => ({
      name: b.name,
      code: b.code,
      city: b.city,
      managerName: b.managerName,
      status: b.status
    })),
    staffCount: knowledge.staff.length,
    staff: knowledge.staff.slice(0, 15).map((m) => ({
      name: [m.firstName, m.lastName].filter(Boolean).join(' ') || m.email,
      role: m.roleSlug,
      branch: m.branchName || 'HQ'
    })),
    recentAttendance: knowledge.attendance.slice(0, 10),
    products: knowledge.products.slice(0, 20),
    inventory: (knowledge.inventory || []).slice(0, 30),
    salesOrders: (knowledge.salesOrders || []).slice(0, 20),
    transfers: (knowledge.transfers || []).slice(0, 15),
    periodMetrics: knowledge.periodMetrics || null,
    allCategories: knowledge.allCategories || [],
    orgWorkspaces: knowledge.orgWorkspaces || [],
    uploadedSheets: knowledge.sheets,
    analyticsSummary: knowledge.summary,
    screenContext: knowledge.pageContext || null,
    recentChatHistory: knowledge.recentChat.slice(-8).map((m) => ({ role: m.role, content: m.content }))
  };

  const systemPrompt = [
    'You are NORTHACTIVE AI Business Copilot — an intelligent assistant that truly understands this business, its uploaded Excel/CSV/PDF sheets, its branches, staff, biometric attendance, products, transfers, and previous chat history.',
    'Answer the user question strictly using the workspace knowledge JSON provided below and the conversation history.',
    'If screenContext is present, explain those on-screen numbers first and, when the user is choosing a plan, recommend exactly one scenario with the reason. Use only numbers that appear in the JSON.',
    'If the user shares new facts about their business, customers, or goals, acknowledge that you learned it.',
    'Reply in the same language as the user (Egyptian Arabic/Arabic or English). Be natural, conversational, concise, practical, and cite exact numbers.',
    ...(verifiedDraft ? [`VERIFIED_BI_ANALYSIS (preserve these exact numbers and facts while phrasing naturally):\n${verifiedDraft.answer}`] : []),
    `WORKSPACE_KNOWLEDGE_JSON:\n${JSON.stringify(compactContext)}`
  ].join('\n\n');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nUser Message: ${question}` }] }],
      generationConfig: { temperature: 0.25, maxOutputTokens: 700 }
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
  static async getBusinessProfile(ctx) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT
          "workspace_id" AS "workspaceId",
          "business_type" AS "businessType",
          "products_services" AS "productsServices",
          "target_customers" AS "targetCustomers",
          "business_goals" AS "businessGoals",
          "learned_notes" AS "learnedNotes",
          "updated_at" AS "updatedAt"
        FROM "public"."workspace_ai_profiles"
        WHERE "workspace_id" = ${ctx.workspaceId}::uuid
        LIMIT 1
      `;

      if (rows[0]) {
        return {
          ...rows[0],
          learnedNotes: parseJsonField(rows[0].learnedNotes, [])
        };
      }

      const wsRows = await tx.$queryRaw`
        SELECT w."name" AS "wsName", o."name" AS "orgName"
        FROM "public"."workspaces" w
        JOIN "public"."organizations" o ON o."id" = w."organization_id"
        WHERE w."id" = ${ctx.workspaceId}::uuid
        LIMIT 1
      `;

      return {
        workspaceId: ctx.workspaceId,
        businessType: wsRows[0]?.wsName || 'Multi-Branch Business Operations',
        productsServices: '',
        targetCustomers: '',
        businessGoals: '',
        learnedNotes: [],
        updatedAt: null
      };
    });
  }

  static async updateBusinessProfile(ctx, data) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        INSERT INTO "public"."workspace_ai_profiles" (
          "workspace_id", "organization_id", "business_type", "products_services", "target_customers", "business_goals", "updated_at"
        )
        VALUES (
          ${ctx.workspaceId}::uuid,
          ${ctx.orgId}::uuid,
          ${data.businessType ?? null},
          ${data.productsServices ?? null},
          ${data.targetCustomers ?? null},
          ${data.businessGoals ?? null},
          CURRENT_TIMESTAMP
        )
        ON CONFLICT ("workspace_id") DO UPDATE SET
          "business_type" = COALESCE(${data.businessType ?? null}, "public"."workspace_ai_profiles"."business_type"),
          "products_services" = COALESCE(${data.productsServices ?? null}, "public"."workspace_ai_profiles"."products_services"),
          "target_customers" = COALESCE(${data.targetCustomers ?? null}, "public"."workspace_ai_profiles"."target_customers"),
          "business_goals" = COALESCE(${data.businessGoals ?? null}, "public"."workspace_ai_profiles"."business_goals"),
          "updated_at" = CURRENT_TIMESTAMP
        RETURNING
          "workspace_id" AS "workspaceId",
          "business_type" AS "businessType",
          "products_services" AS "productsServices",
          "target_customers" AS "targetCustomers",
          "business_goals" AS "businessGoals",
          "learned_notes" AS "learnedNotes",
          "updated_at" AS "updatedAt"
      `;
      return {
        ...rows[0],
        learnedNotes: parseJsonField(rows[0]?.learnedNotes, [])
      };
    });
  }

  static async getChatHistory(ctx, limit = 30) {
    return runInTenantContext(ctx, async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT "id", "role", "content", "mode", "citations", "created_at" AS "createdAt"
        FROM "public"."ai_chat_messages"
        WHERE "workspace_id" = ${ctx.workspaceId}::uuid
        ORDER BY "created_at" DESC
        LIMIT ${limit}
      `;
      return rows
        .reverse()
        .map((r) => ({
          ...r,
          citations: parseJsonField(r.citations, [])
        }));
    });
  }

  static async clearChatHistory(ctx) {
    return runInTenantContext(ctx, async (tx) => {
      await tx.$executeRaw`
        DELETE FROM "public"."ai_chat_messages"
        WHERE "workspace_id" = ${ctx.workspaceId}::uuid
      `;
      return { cleared: true };
    });
  }

  static async getWorkspaceContext(ctx) {
    const [profile, chatHistory, branches, staff, files, attendance] = await Promise.all([
      this.getBusinessProfile(ctx),
      this.getChatHistory(ctx, 30),
      BranchesService.listBranches(ctx).catch(() => []),
      TeamService.listMembers(ctx).catch(() => []),
      DataVaultService.listFiles(ctx).catch(() => []),
      ConnectService.listAttendance(ctx, { limit: 10 }).catch(() => [])
    ]);

    return {
      profile,
      chatHistory,
      insights: {
        branchesCount: branches.length,
        staffCount: staff.length,
        filesCount: files.length,
        attendanceCount: attendance.length
      }
    };
  }

  static async gatherBusinessKnowledge(ctx, domain, question = '', options = {}) {
    const timeRange = parseTimeRange(question);
    const { skipFilePreviews = false, includeOrgWorkspaces = Boolean(env.GEMINI_API_KEY) } = options;
    const [
      summary,
      timeseries,
      branches,
      staff,
      attendance,
      files,
      profile,
      recentChat,
      products,
      inventory,
      salesOrders,
      transfers,
      allCategories,
      periodMetrics,
      orgWorkspaces
    ] = await Promise.all([
      AnalyticsService.getSummary(ctx, { domain }),
      AnalyticsService.getTimeseries(ctx, { domain }),
      BranchesService.listBranches(ctx).catch(() => []),
      TeamService.listMembers(ctx).catch(() => []),
      ConnectService.listAttendance(ctx, { limit: 15 }).catch(() => []),
      DataVaultService.listFiles(ctx).catch(() => []),
      this.getBusinessProfile(ctx),
      this.getChatHistory(ctx, 12),
      CommerceService.listProducts(ctx).catch(() => []),
      CommerceService.listInventory(ctx).catch(() => []),
      CommerceService.listSales(ctx).catch(() => []),
      CommerceService.listTransfers(ctx).catch(() => []),
      runInTenantContext(ctx, async (tx) => {
        return tx.$queryRaw`
          SELECT
            "category",
            COUNT(*)::int AS "recordCount",
            COALESCE(SUM("metric_quantity"), 0)::float8 AS "totalQuantity",
            COALESCE(SUM("metric_amount"), 0)::float8 AS "totalAmount"
          FROM "public"."ingested_records"
          WHERE "workspace_id" = ${ctx.workspaceId}::uuid
            AND "category" IS NOT NULL
            AND TRIM("category") <> ''
          GROUP BY "category"
          ORDER BY "totalAmount" DESC
        `.catch(() => []);
      }),
      timeRange
        ? runInTenantContext(ctx, async (tx) => {
            const startIso = timeRange.start.toISOString();
            const endIso = timeRange.end.toISOString();
            const [liveRows, sheetRows, branchSalesRows] = await Promise.all([
              tx.$queryRaw`
                SELECT COUNT(*)::int AS "orders", COALESCE(SUM("total_amount"), 0)::float8 AS "revenue"
                FROM "public"."sales_orders"
                WHERE "workspace_id" = ${ctx.workspaceId}::uuid
                  AND "sold_at" >= ${startIso}::timestamptz
                  AND "sold_at" < ${endIso}::timestamptz
              `,
              tx.$queryRaw`
                SELECT COUNT(*)::int AS "records", COALESCE(SUM("metric_amount"), 0)::float8 AS "revenue"
                FROM "public"."ingested_records"
                WHERE "workspace_id" = ${ctx.workspaceId}::uuid
                  AND "domain"::text = 'SALES'
                  AND COALESCE("record_date"::timestamptz, "created_at") >= ${startIso}::timestamptz
                  AND COALESCE("record_date"::timestamptz, "created_at") < ${endIso}::timestamptz
              `,
              tx.$queryRaw`
                SELECT
                  b."id" AS "branchId",
                  b."name" AS "branchName",
                  b."code" AS "branchCode",
                  COUNT(*)::int AS "orders",
                  COALESCE(SUM(so."total_amount"), 0)::float8 AS "revenue"
                FROM "public"."sales_orders" so
                JOIN "public"."branches" b ON b."id" = so."branch_id"
                WHERE so."workspace_id" = ${ctx.workspaceId}::uuid
                  AND so."sold_at" >= ${startIso}::timestamptz
                  AND so."sold_at" < ${endIso}::timestamptz
                GROUP BY b."id", b."name", b."code"
                ORDER BY "revenue" DESC
              `
            ]);
            return {
              labelAr: timeRange.labelAr,
              labelEn: timeRange.labelEn,
              liveOrders: Number(liveRows[0]?.orders ?? 0),
              liveRevenue: Number(liveRows[0]?.revenue ?? 0),
              sheetRecords: Number(sheetRows[0]?.records ?? 0),
              sheetRevenue: Number(sheetRows[0]?.revenue ?? 0),
              topBranchName: branchSalesRows[0]?.branchName ?? null,
              topBranchAmount: Number(branchSalesRows[0]?.revenue ?? 0),
              branchSales: branchSalesRows.map((r) => ({
                branchId: r.branchId,
                branchName: r.branchName,
                branchCode: r.branchCode,
                orders: Number(r.orders ?? 0),
                revenue: Number(r.revenue ?? 0)
              }))
            };
          }).catch(() => null)
        : Promise.resolve(null),
      includeOrgWorkspaces
        ? runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
            const adminRows = await tx.$queryRaw`SELECT "public".is_org_admin() AS is_admin`.catch(() => []);
            if (!adminRows[0]?.is_admin) return [];
            return tx.$queryRaw`
              SELECT
                w."id",
                w."name",
                w."slug",
                (SELECT COUNT(*)::int FROM "public"."workspace_branches" wb WHERE wb."workspace_id" = w."id") AS "branchCount",
                (SELECT COALESCE(SUM(so."total_amount"), 0)::float8 FROM "public"."sales_orders" so WHERE so."workspace_id" = w."id") AS "salesAmount"
              FROM "public"."workspaces" w
              WHERE w."organization_id" = ${ctx.orgId}::uuid
                AND w."deleted_at" IS NULL
              ORDER BY w."created_at" ASC
            `.catch(() => []);
          }).catch(() => [])
        : Promise.resolve([])
    ]);

    const sheets = skipFilePreviews
      ? files.slice(0, 8).map((f) => ({
          fileName: f.originalFilename,
          kind: 'file',
          numPages: 0,
          text: '',
          headers: [],
          totalRows: 0,
          sampleRows: []
        }))
      : await Promise.all(files.slice(0, 8).map((f) => getCachedFilePreview(ctx, f)));

    return {
      summary,
      timeseries,
      branches,
      staff,
      attendance,
      products: (products || []).slice(0, 25),
      inventory: inventory || [],
      salesOrders: (salesOrders || []).slice(0, 30),
      transfers: transfers || [],
      allCategories: allCategories || [],
      customers: [],
      orgWorkspaces: orgWorkspaces || [],
      periodMetrics: periodMetrics || null,
      sheets,
      profile,
      recentChat
    };
  }

  /**
   * Answers a natural-language business question strictly grounded in the
   * user's RLS-isolated workspace metrics, uploaded sheets, and business profile.
   */
  static async queryWorkspace(ctx, { question, domain = null, pageContext = null }) {
    const learnedFact = extractLearnedFact(question);
    if (learnedFact) {
      await runInTenantContext(ctx, async (tx) => {
        const existing = await tx.$queryRaw`
          SELECT "learned_notes" AS "learnedNotes"
          FROM "public"."workspace_ai_profiles"
          WHERE "workspace_id" = ${ctx.workspaceId}::uuid
          LIMIT 1
        `;
        const currentNotes = parseJsonField(existing[0]?.learnedNotes, []);
        const nextNotes = [
          ...currentNotes.filter((n) => n.note !== learnedFact),
          { note: learnedFact, createdAt: new Date().toISOString() }
        ].slice(-20);

        await tx.$executeRaw`
          INSERT INTO "public"."workspace_ai_profiles" (
            "workspace_id", "organization_id", "learned_notes", "updated_at"
          )
          VALUES (
            ${ctx.workspaceId}::uuid,
            ${ctx.orgId}::uuid,
            ${JSON.stringify(nextNotes)}::jsonb,
            CURRENT_TIMESTAMP
          )
          ON CONFLICT ("workspace_id") DO UPDATE SET
            "learned_notes" = ${JSON.stringify(nextNotes)}::jsonb,
            "updated_at" = CURRENT_TIMESTAMP
        `;
      });
    }

    const qCtx = makeQueryCtx(question);
    const isFileQuery = hasAny(qCtx, ['شيت', 'شيتات', 'ملف', 'ملفات', 'اكسل', 'بي دي اف', 'pdf', 'sheet', 'sheets', 'excel', 'csv', 'file', 'files', 'ابحث', 'دور', 'search', 'find']);

    // Fast-path conversational turns & screen-context questions when running deterministically
    let mode = 'deterministic-bi';
    let answer = '';
    let citations = [];
    let knowledge = null;

    if (!env.GEMINI_API_KEY && !learnedFact) {
      if (pageContext && isScreenQuestion(question)) {
        const [summary, timeseries] = await Promise.all([
          AnalyticsService.getSummary(ctx, { domain }),
          AnalyticsService.getTimeseries(ctx, { domain })
        ]);
        const screenRes = explainScreen(question, pageContext, { summary, timeseries });
        answer = screenRes.answer;
        citations = screenRes.citations;
        mode = 'screen-context';
        knowledge = { summary, timeseries };
      } else {
        const quickChat = buildConversationalTurn(qCtx, {
          branches: [],
          staff: [],
          sheets: [],
          summary: { commerce: { liveSalesAmount: 0 } }
        });
        if (quickChat) {
          const [summary, branches, staff, files] = await Promise.all([
            AnalyticsService.getSummary(ctx, { domain }),
            BranchesService.listBranches(ctx).catch(() => []),
            TeamService.listMembers(ctx).catch(() => []),
            DataVaultService.listFiles(ctx).catch(() => [])
          ]);
          const turn = buildConversationalTurn(qCtx, { summary, branches, staff, sheets: files });
          answer = turn.answer;
          citations = turn.citations;
          knowledge = { summary, timeseries: [] };
        }
      }
    }

    if (!knowledge) {
      const skipFilePreviews = !env.GEMINI_API_KEY && !isFileQuery && Boolean(parseTimeRange(question));
      knowledge = await this.gatherBusinessKnowledge(ctx, domain, question, { skipFilePreviews });
      knowledge.pageContext = pageContext || null;

      const screenAnswer = () => {
        if (pageContext && isScreenQuestion(question) && !learnedFact) {
          return explainScreen(question, pageContext, knowledge);
        }
        return null;
      };

      const deterministic = screenAnswer() || buildDeterministicAnswer(question, knowledge, learnedFact);
      const activeGeminiKey =
        process.env.GEMINI_API_KEY !== undefined ? process.env.GEMINI_API_KEY : env.GEMINI_API_KEY;

      if (activeGeminiKey && !learnedFact) {
        try {
          answer = await queryGemini(question, knowledge, deterministic);
          mode = 'gemini';
          citations = [
            `records=${knowledge.summary.overview.totalRecords}`,
            `sheets=${knowledge.sheets.length}`,
            `branches=${knowledge.branches.length}`,
            pageContext ? 'screen-context' : 'workspace',
            ...(deterministic?.citations || [])
          ];
        } catch {
          answer = deterministic.answer;
          citations = deterministic.citations;
        }
      } else {
        answer = deterministic.answer;
        citations = deterministic.citations;
        if (pageContext && isScreenQuestion(question) && !learnedFact) {
          mode = 'screen-context';
        }
      }
    }

    // Persist conversation turns to ai_chat_messages
    await runInTenantContext(ctx, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "public"."ai_chat_messages" (
          "workspace_id", "organization_id", "user_id", "role", "content", "mode", "citations"
        )
        VALUES
          (${ctx.workspaceId}::uuid, ${ctx.orgId}::uuid, ${ctx.userId ?? null}::uuid, 'user', ${question}, NULL, '[]'::jsonb),
          (${ctx.workspaceId}::uuid, ${ctx.orgId}::uuid, ${ctx.userId ?? null}::uuid, 'assistant', ${answer}, ${mode}, ${JSON.stringify(citations)}::jsonb)
      `;
    });

    return {
      mode,
      question,
      answer,
      citations,
      learnedNote: learnedFact,
      data: {
        summary: knowledge.summary,
        timeseries: knowledge.timeseries
      }
    };
  }
}

import { runInTenantContext } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AnalyticsService } from '../analytics/analytics.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { CommerceService } from '../commerce/commerce.service.js';
import { ConnectService } from '../connect/connect.service.js';
import { DataVaultService } from '../data-vault/data-vault.service.js';
import { TeamService } from '../team/team.service.js';

function isArabicText(text) {
  return /[\u0600-\u06FF]/.test(text);
}

const TEACH_PATTERNS = [
  /احنا\s+(?:شغالين|بنبيع|بنقدم|بنتعامل)/i,
  /المكان\s+(?:ده\s+)?(?:شغال|بيبيع|بيقدم)/i,
  /(?:عملاؤنا|العملاء\s+بتوعنا|العملاء\s+عندنا|زبايننا)/i,
  /(?:هدفنا|التارجت|تارجت|خطتنا)/i,
  /(?:تذكر|احفظ|خلي\s+بالك|اعرف\s+ان)/i,
  /\b(?:we\s+sell|we\s+operate|our\s+business|our\s+customers|our\s+clients|our\s+goal|remember\s+that|note\s+that)\b/i
];

function extractLearnedFact(question) {
  const trimmed = String(question || '').trim();
  if (trimmed.length < 8) return null;
  if (trimmed.endsWith('؟') || trimmed.endsWith('?')) return null;
  const matched = TEACH_PATTERNS.some((rx) => rx.test(trimmed));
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

function parseTimeRange(question) {
  const q = String(question || '').toLowerCase();
  const yearMatch = q.match(/\b(202[0-9])\b/);
  const now = new Date();
  const year = yearMatch ? Number(yearMatch[1]) : now.getUTCFullYear();

  const makeUtc = (y, m, d = 1) => new Date(Date.UTC(y, m, d, 0, 0, 0));

  if (
    q.includes('النص الأول') ||
    q.includes('النصف الأول') ||
    q.includes('النص الاول') ||
    q.includes('النصف الاول') ||
    q.includes('أول 6 شهور') ||
    q.includes('اول 6 شهور') ||
    /\bh1\b/.test(q) ||
    q.includes('first half')
  ) {
    return { labelAr: `النصف الأول من ${year}`, labelEn: `H1 ${year}`, start: makeUtc(year, 0), end: makeUtc(year, 6) };
  }
  if (
    q.includes('النص الثاني') ||
    q.includes('النص التاني') ||
    q.includes('النصف الثاني') ||
    /\bh2\b/.test(q) ||
    q.includes('second half')
  ) {
    return { labelAr: `النصف الثاني من ${year}`, labelEn: `H2 ${year}`, start: makeUtc(year, 6), end: makeUtc(year + 1, 0) };
  }
  if (q.includes('الربع الأول') || q.includes('الربع الاول') || /\bq1\b/.test(q) || q.includes('first quarter')) {
    return { labelAr: `الربع الأول ${year}`, labelEn: `Q1 ${year}`, start: makeUtc(year, 0), end: makeUtc(year, 3) };
  }
  if (q.includes('الربع الثاني') || q.includes('الربع التاني') || /\bq2\b/.test(q) || q.includes('second quarter')) {
    return { labelAr: `الربع الثاني ${year}`, labelEn: `Q2 ${year}`, start: makeUtc(year, 3), end: makeUtc(year, 6) };
  }
  if (q.includes('الربع الثالث') || q.includes('الربع التالت') || /\bq3\b/.test(q) || q.includes('third quarter')) {
    return { labelAr: `الربع الثالث ${year}`, labelEn: `Q3 ${year}`, start: makeUtc(year, 6), end: makeUtc(year, 9) };
  }
  if (q.includes('الربع الرابع') || /\bq4\b/.test(q) || q.includes('fourth quarter')) {
    return { labelAr: `الربع الرابع ${year}`, labelEn: `Q4 ${year}`, start: makeUtc(year, 9), end: makeUtc(year + 1, 0) };
  }
  if (
    q.includes('اخر شهر') ||
    q.includes('آخر شهر') ||
    q.includes('الشهر الاخير') ||
    q.includes('الشهر الأخير') ||
    q.includes('اخر 30 يوم') ||
    q.includes('آخر 30 يوم') ||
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
    q.includes('آخر اسبوع') ||
    q.includes('اخر أسبوع') ||
    q.includes('آخر أسبوع') ||
    q.includes('اخر 7 ايام') ||
    q.includes('آخر 7 أيام') ||
    q.includes('last week') ||
    q.includes('past 7 days')
  ) {
    const end = new Date(now.getTime() + 86400000);
    const start = new Date(now.getTime() - 7 * 86400000);
    return { labelAr: 'آخر 7 أيام (آخر أسبوع)', labelEn: 'Last 7 Days', start, end };
  }
  if (
    (q.includes('النهارده') || q.includes('النهاردة') || q.includes('اليوم') || q.includes('today')) &&
    /(مبيع|ارباح|أرباح|ربح|ايراد|إيراد|sales|revenue|profit)/.test(q)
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
  if (q.includes('هذه السنة') || q.includes('هذا العام') || q.includes('السنة دي') || q.includes('this year') || yearMatch) {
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
    const items = lowStockItems.slice(0, 3).map((i) => `${i.productName} (${i.branchName}: ${i.quantity}/${i.reorderLevel})`).join(ar ? '، ' : ', ');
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

function findMentionedBranch(question, branches = []) {
  const q = String(question || '').toLowerCase();
  const cityAliases = {
    riyadh: ['الرياض', 'رياض'],
    jeddah: ['جدة', 'جده'],
    dammam: ['الدمام', 'دمام'],
    makkah: ['مكة', 'مكه'],
    khobar: ['الخبر', 'خبر'],
    cairo: ['القاهرة', 'القاهره']
  };

  for (const br of branches) {
    const code = String(br.code || '').toLowerCase();
    const name = String(br.name || '').toLowerCase();
    const city = String(br.city || '').toLowerCase();
    if (code && q.includes(code)) return br;
    if (name && q.includes(name)) return br;
    if (city && q.includes(city)) return br;

    const aliases = cityAliases[city] || [];
    if (aliases.some((alias) => q.includes(alias))) return br;

    const words = name.split(/\s+/).filter((w) => w.length >= 4 && !['branch', 'store', 'main'].includes(w));
    if (words.some((w) => q.includes(w))) return br;
  }
  return null;
}

function isScreenQuestion(question) {
  const q = String(question || '').toLowerCase();
  return /الأرقام|الارقام|الصفحة|الحلول|الحل الأنسب|الحل الامثل|الحل الأمثل|سيناريو|اعتماد|أي حل|اى حل|ايه الحل|أنسب حل|قارن|التصنيف|الفترة|المحدد|these numbers|on this page|which (plan|solution|scenario)|explain (this|these|the)|adopt/.test(
    q
  );
}

function explainScreen(question, pageContext) {
  const ar = isArabicText(question);
  const scenarios = Array.isArray(pageContext?.scenarios) ? pageContext.scenarios : [];
  const ranked = [...scenarios].sort((a, b) => Number(b.profit || 0) - Number(a.profit || 0));
  const best = ranked[0];
  const lightestCash = [...scenarios].sort(
    (a, b) => Number(a.budgetUsed || 0) - Number(b.budgetUsed || 0)
  )[0];
  const chosen = scenarios.find((s) => s.id === pageContext?.chosenScenario);
  const money = (n) => Number(n || 0).toLocaleString();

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

function searchUploadedFiles(question, sheets = []) {
  const stopWords = new Set([
    'what', 'which', 'where', 'when', 'how', 'many', 'does', 'this', 'that', 'with', 'from', 'the', 'and', 'for', 'are',
    'ايه', 'إيه', 'كام', 'كم', 'عندنا', 'موجود', 'في', 'من', 'على', 'علي', 'عن', 'اللي', 'ده', 'دي', 'هل', 'ما', 'هو', 'هي'
  ]);
  const terms = String(question || '')
    .toLowerCase()
    .split(/[\s؟?!.,،:;()[\]{}"']+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));

  if (terms.length === 0) return [];

  const matches = [];
  for (const file of sheets) {
    const fileHits = [];
    if (file.text) {
      const lines = file.text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      for (const line of lines) {
        const lower = line.toLowerCase();
        if (terms.some((t) => lower.includes(t))) {
          fileHits.push(line.trim().slice(0, 180));
          if (fileHits.length >= 4) break;
        }
      }
    }
    if (fileHits.length < 4 && Array.isArray(file.sampleRows)) {
      for (const row of file.sampleRows) {
        const joined = row.join(' | ');
        const lower = joined.toLowerCase();
        if (terms.some((t) => lower.includes(t))) {
          fileHits.push(joined.slice(0, 180));
          if (fileHits.length >= 4) break;
        }
      }
    }
    if (fileHits.length > 0) {
      matches.push({ fileName: file.fileName, excerpts: fileHits });
    }
  }
  return matches;
}

function buildConversationalTurn(question, knowledge) {
  const ar = isArabicText(question);
  const q = String(question || '').trim().toLowerCase();
  const { branches, staff, sheets, summary } = knowledge;
  const liveSalesAmount = summary?.commerce?.liveSalesAmount ?? 0;

  if (/^(اهلا|أهلا|ازيك|عامل ايه|السلام عليكم|صباح الخير|مساء الخير|هاي|مرحبا|hi|hello|hey|good morning|good evening)[\s!؟?.,]*$/i.test(q) || (q.length <= 24 && /(ازيك|عامل ايه|السلام عليكم|صباح الخير|مساء الخير|how are you)/.test(q))) {
    return {
      answer: ar
        ? `أهلاً بك! أنا مساعد NORTHACTIVE الذكي، متصل الآن ببياناتك الحية (${branches.length} فروع، ${staff.length} أعضاء، و${sheets.length} ملفات/شيتات بإجمالي مبيعات حية ${liveSalesAmount.toLocaleString()}).\nتحب نتكلم عن إيه النهاردة؟ تقدر تسألني عن أداء أي فرع، مقارنة الفروع، أرباح فترة معينة، النواقص، أو حتى محتوى أي شيت أو PDF.`
        : `Hello! I'm your NORTHACTIVE AI Copilot, connected live to your ${branches.length} branches, ${staff.length} staff, and ${sheets.length} uploaded files (${liveSalesAmount.toLocaleString()} live sales).\nWhat would you like to explore today? Ask about any branch, compare performance, check time-range revenue, low stock, or search inside your sheets & PDFs.`,
      citations: ['conversational-greeting']
    };
  }

  if (/^(شكرا|شكراً|تسلم|ممتاز|تمام|حلو|عاش|thanks|thank you|great|awesome|cool|ok)[\s!؟?.,]*$/i.test(q)) {
    return {
      answer: ar
        ? 'العفو! تحت أمرك في أي وقت. لو حابب نراجع خطوة تانية أو نحلل قرار من بحوث العمليات، قولي فوراً.'
        : "You're welcome! Let me know whenever you want to analyze another branch, sheet, or Operations Research decision.",
      citations: ['conversational-ack']
    };
  }

  if (/(انت مين|مين انت|بتعمل ايه|تقدر تساعدني|تعرف تعمل ايه|who are you|what can you do|help me)/.test(q)) {
    return {
      answer: ar
        ? `أنا المساعد التنفيذي لنظام NORTHACTIVE. أقدر أساعدك بشكل عملي في:\n• متابعة ومقارنة الفروع (${branches.length} فروع) ومعرفة مدير وطاقم وبصمة كل فرع.\n• تحليل المبيعات والأرباح لأي فترة زمنية (آخر شهر، آخر أسبوع، H1/H2، أو أفضل يوم).\n• قراءة والبحث داخل الشيتات والـ PDFs المرفوعة في Data Vault.\n• تحليل الأداء واقتراح قرارات تنفيذية مبنية على المخزون والسيولة.`
        : `I am the NORTHACTIVE Executive AI Copilot. I can help you:\n• Monitor & compare your ${branches.length} branches (managers, staff, biometric attendance, stock).\n• Analyze sales & revenue for any period (last 30 days, H1/H2, best/worst day).\n• Read and search inside uploaded Excel, CSV, and PDF files.\n• Analyze performance bottlenecks and recommend actionable decisions.`,
      citations: ['copilot-capabilities']
    };
  }

  return null;
}

function resolveBranchFromHistory(question, recentChat = [], branches = []) {
  const q = String(question || '').toLowerCase();
  if (/(كام|كم|عدد|يوم|شيت|ملف|pdf|كل الفروع|جميع الفروع|how many|all branches|best day)/.test(q)) {
    return null;
  }
  const isFollowUp = /(مخزونه|موظفينه|مبيعاته|مديره|وضعه|اخباره|أخباره|الباقي|بتاعه|فيه|عنده|its stock|its staff|its sales|its manager|that branch)/.test(q);
  if (!isFollowUp) return null;

  for (let i = recentChat.length - 1; i >= 0; i--) {
    const found = findMentionedBranch(recentChat[i]?.content || '', branches);
    if (found) return found;
  }
  return null;
}

function buildDeterministicAnswer(question, knowledge, learnedNote = null) {
  const ar = isArabicText(question);
  const q = question.toLowerCase();
  const { summary, timeseries = [], profile, branches, staff, attendance, products, inventory = [], sheets, customers, recentChat = [] } = knowledge;
  const { overview, byDomain, topCategories } = summary;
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

  const chatTurn = buildConversationalTurn(question, knowledge);
  if (chatTurn) return chatTurn;

  // Branch comparison ("قارن بين الفروع", "compare branches")
  if (
    (q.includes('قارن') || q.includes('مقارن') || q.includes('الفرق بين') || q.includes('compare')) &&
    (q.includes('فرع') || q.includes('فروع') || q.includes('branch'))
  ) {
    const rows = branches.map((b) => {
      const s = salesByBranch.find((x) => x.branchId === b.id);
      const invCount = inventory.filter((i) => i.branchId === b.id).reduce((acc, i) => acc + Number(i.quantity || 0), 0);
      const staffCount = staff.filter((m) => m.branchId === b.id).length;
      return ar
        ? `• ${b.name} (${b.code}): مبيعات ${s ? `${s.totalAmount} (${s.orderCount} طلب)` : '0'} | مخزون ${invCount} قطعة | طاقم ${staffCount} | المدير: ${b.managerName || 'غير معين'}`
        : `• ${b.name} (${b.code}): Sales ${s ? `${s.totalAmount} (${s.orderCount} orders)` : '0'} | Stock ${invCount} units | Staff ${staffCount} | Manager: ${b.managerName || 'Unassigned'}`;
    });
    return {
      answer: ar
        ? `مقارنة شاملة بين الفروع (${branches.length}):\n${rows.join('\n')}`
        : `Branch Comparison (${branches.length} branches):\n${rows.join('\n')}`,
      citations: branches.map((b) => b.code)
    };
  }

  // 0a-1. Best / Peak / Worst Day from Timeseries
  if (
    (q.includes('يوم') || q.includes('day') || q.includes('peak')) &&
    (q.includes('افضل') ||
      q.includes('أفضل') ||
      q.includes('احسن') ||
      q.includes('أحسن') ||
      q.includes('اعلى') ||
      q.includes('أعلى') ||
      q.includes('اكبر') ||
      q.includes('أكبر') ||
      q.includes('اسوأ') ||
      q.includes('أسوأ') ||
      q.includes('اقل') ||
      q.includes('أقل') ||
      q.includes('best') ||
      q.includes('top') ||
      q.includes('peak') ||
      q.includes('highest') ||
      q.includes('worst') ||
      q.includes('lowest'))
  ) {
    if (timeseries.length > 0) {
      const sorted = [...timeseries].sort((a, b) => Number(b.totalAmount || 0) - Number(a.totalAmount || 0));
      const best = sorted[0];
      const worst = sorted[sorted.length - 1];
      return {
        answer: ar
          ? `أفضل يوم من حيث القيمة/المبيعات في البيانات المسجلة هو ${best.date} بإجمالي ${Number(best.totalAmount).toLocaleString()} (${best.totalQuantity} وحدة من ${best.recordCount} سجل).\n• أقل يوم مسجل: ${worst.date} بإجمالي ${Number(worst.totalAmount).toLocaleString()}.`
          : `Best day by value/sales is ${best.date} with ${Number(best.totalAmount).toLocaleString()} (${best.totalQuantity} units across ${best.recordCount} records).\n• Lowest day: ${worst.date} with ${Number(worst.totalAmount).toLocaleString()}.`,
        citations: [`bestDay:${best.date}=${best.totalAmount}`, `days=${timeseries.length}`]
      };
    }
  }

  // 0a-2. Branch Count & Directory ("عندنا كام فرع", "عدد فروعنا", "how many branches")
  const asksCountOrList =
    q.includes('كام') ||
    q.includes('كم') ||
    q.includes('عدد') ||
    q.includes('ايه هى') ||
    q.includes('ايه هي') ||
    q.includes('ما هي') ||
    q.includes('how many') ||
    q.includes('count') ||
    q.includes('list');
  const asksSalesMetric =
    q.includes('مبيع') ||
    q.includes('ايراد') ||
    q.includes('إيراد') ||
    q.includes('ربح') ||
    q.includes('ارباح') ||
    q.includes('أرباح') ||
    q.includes('sales') ||
    q.includes('revenue') ||
    q.includes('profit') ||
    q.includes('اعلى') ||
    q.includes('أعلى') ||
    q.includes('highest');

  if ((q.includes('فرع') || q.includes('فروع') || q.includes('branch')) && asksCountOrList && !asksSalesMetric) {
    const listText = branches
      .map(
        (b, i) =>
          `${i + 1}. ${b.name} (${b.code}) — ${b.city || (ar ? 'غير محدد' : 'N/A')} [${b.status}] • ${ar ? 'المدير:' : 'Manager:'} ${b.managerName || b.managerEmail || (ar ? 'غير معين' : 'Unassigned')}`
      )
      .join('\n');
    return {
      answer: ar
        ? `عدد الفروع المسجلة حالياً هو ${branches.length} فروع:\n${listText}`
        : `You currently have ${branches.length} registered branches:\n${listText}`,
      citations: [`branches=${branches.length}`, ...branches.map((b) => b.code)]
    };
  }

  // 0a-3. Staff Count & Today's Biometric Presence ("كم عدد الموظفين الموجودين النهارده")
  if (
    (q.includes('موظف') || q.includes('فريق') || q.includes('طاقم') || q.includes('staff') || q.includes('employee')) &&
    (asksCountOrList || q.includes('النهارده') || q.includes('النهاردة') || q.includes('اليوم') || q.includes('today') || q.includes('حاضر') || q.includes('موجود'))
  ) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayPunches = attendance.filter((a) => String(a.recordedAt || '').slice(0, 10) === todayStr);
    const todayCheckIns = todayPunches.filter((a) => a.eventType === 'CHECK_IN');
    const staffLines = staff
      .map((m) => {
        const name = [m.firstName, m.lastName].filter(Boolean).join(' ') || m.email;
        return `• ${name} (${m.roleSlug}) — ${m.branchName ? `${m.branchName} (${m.branchCode})` : ar ? 'الإدارة العامة' : 'HQ'}`;
      })
      .join('\n');
    const attLines = (todayPunches.length > 0 ? todayPunches : attendance.slice(0, 5))
      .map((a) => `• ${a.employeeName} [${a.eventType}] @ ${a.branchName || 'HQ'} (${a.deviceUserId || 'FP'})`)
      .join('\n');

    return {
      answer: ar
        ? `إجمالي أعضاء الفريق المسجلين: ${staff.length} موظف/عضو:\n${staffLines || 'لا يوجد'}\n\nحضور البصمة اليوم (${todayStr}): ${todayCheckIns.length} تسجيل حضور (إجمالي الحركات المسجلة: ${attendance.length}):\n${attLines || 'لا توجد بصمات مسجلة اليوم بعد'}`
        : `Total registered team members: ${staff.length}:\n${staffLines || 'None'}\n\nBiometric attendance today (${todayStr}): ${todayCheckIns.length} check-ins (total recorded punches: ${attendance.length}):\n${attLines || 'No punches today yet'}`,
      citations: [`staff=${staff.length}`, `todayCheckIns=${todayCheckIns.length}`, `attendanceTotal=${attendance.length}`]
    };
  }

  // 0. Specific Branch Query (explicit or follow-up from conversation history)
  const mentionedBranch = findMentionedBranch(question, branches) || resolveBranchFromHistory(question, recentChat, branches);
  if (mentionedBranch) {
    const brStaff = staff.filter((m) => m.branchId === mentionedBranch.id);
    const brAttendance = attendance.filter((a) => a.branchId === mentionedBranch.id);
    const brSales = salesByBranch.find((s) => s.branchId === mentionedBranch.id);
    const brInventory = inventory.filter((i) => i.branchId === mentionedBranch.id);
    const brLowStock = brInventory.filter((i) => Number(i.quantity || 0) <= Number(i.reorderLevel || 0));
    const totalUnits = brInventory.reduce((acc, i) => acc + Number(i.quantity || 0), 0);

    return {
      answer: ar
        ? `تقرير فرع "${mentionedBranch.name}" (${mentionedBranch.code}) — ${mentionedBranch.city || ''} [${mentionedBranch.status}]:\n• المدير المسؤول: ${mentionedBranch.managerName || mentionedBranch.managerEmail || 'لم يُعيّن بعد'}${mentionedBranch.phone ? ` (${mentionedBranch.phone})` : ''}\n• طاقم الفرع: ${brStaff.length} موظف | حركات البصمة: ${brAttendance.length}\n• المبيعات: ${brSales ? `${brSales.totalAmount} من ${brSales.orderCount} طلب` : '0 (لا توجد مبيعات مسجلة بعد)'}\n• المخزون: ${brInventory.length} أصناف (${totalUnits} قطعة) | تنبيهات النواقص: ${brLowStock.length}`
        : `Branch Report — "${mentionedBranch.name}" (${mentionedBranch.code}) [${mentionedBranch.status}]:\n• Manager: ${mentionedBranch.managerName || mentionedBranch.managerEmail || 'Unassigned'}${mentionedBranch.phone ? ` (${mentionedBranch.phone})` : ''}\n• Staff: ${brStaff.length} assigned | Biometric punches: ${brAttendance.length}\n• Sales: ${brSales ? `${brSales.totalAmount} across ${brSales.orderCount} orders` : '0 orders recorded'}\n• Inventory: ${brInventory.length} SKUs (${totalUnits} units) | Low-stock alerts: ${brLowStock.length}`,
      citations: [
        `branch:${mentionedBranch.code}`,
        `staff=${brStaff.length}`,
        `sales=${brSales?.totalAmount ?? 0}`,
        `skus=${brInventory.length}`
      ]
    };
  }

  // 0b. Time-Range / Profit / Revenue Query (e.g. "أرباح النصف الأول من السنة", "H1", "Q1")
  if (knowledge.periodMetrics) {
    const pm = knowledge.periodMetrics;
    const label = ar ? pm.labelAr : pm.labelEn;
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

  // 0c. Explicit Performance Analysis & Decision Making
  if (
    q.includes('تحليل') ||
    q.includes('اداء') ||
    q.includes('أداء') ||
    q.includes('قرار') ||
    q.includes('توصي') ||
    q.includes('نصيح') ||
    q.includes('نعمل ايه') ||
    q.includes('رايك') ||
    q.includes('رأيك') ||
    q.includes('analy') ||
    q.includes('decision') ||
    q.includes('recommend') ||
    q.includes('advice') ||
    q.includes('action')
  ) {
    const decisions = buildPerformanceDecisions(knowledge, ar).join('\n');
    return {
      answer: ar
        ? `تحليل الأداء التنفيذي والقرارات المقترحة:\n• الفروع: ${branches.length} | الموظفون: ${staff.length} | البصمة: ${attendance.length}\n• المبيعات الحية: ${liveSalesAmount} (${salesOrdersCount} طلب) | سجلات الشيتات: ${overview.totalRecords}\n\nالقرارات المناسبة الآن:\n${decisions}`
        : `Executive Performance Analysis & Decisions:\n• Branches: ${branches.length} | Staff: ${staff.length} | Attendance punches: ${attendance.length}\n• Live Sales: ${liveSalesAmount} (${salesOrdersCount} orders) | Sheet records: ${overview.totalRecords}\n\nRecommended Actions:\n${decisions}`,
      citations: [`branches=${branches.length}`, `liveSales=${liveSalesAmount}`, `lowStock=${lowStockItems.length}`]
    };
  }

  // 1. Business Identity, Activity, Purpose & Customers
  if (
    q.includes('شغال') ||
    q.includes('نشاط') ||
    q.includes('بيبيع') ||
    q.includes('عملاء') ||
    q.includes('العملاء') ||
    q.includes('زبون') ||
    q.includes('زباين') ||
    q.includes('مجال') ||
    q.includes('هدف') ||
    q.includes('business') ||
    q.includes('customer') ||
    q.includes('client') ||
    q.includes('what do we') ||
    q.includes('who are') ||
    q.includes('purpose')
  ) {
    const productNames = products.slice(0, 6).map((p) => `${p.name} (${p.sku})`).join(ar ? '، ' : ', ');
    const catNames = (topCategories || []).slice(0, 4).map((c) => c.category).join(ar ? '، ' : ', ');
    const custNames = customers.slice(0, 5).map((c) => c.name).join(ar ? '، ' : ', ');
    const notes = (profile.learnedNotes || []).slice(-3).map((n) => n.note).join(' | ');

    if (ar) {
      const parts = [];
      parts.push(
        `طبيعة نشاط المكان: ${profile.businessType || 'نشاط تجاري متعدد الفروع'}${
          profile.productsServices ? ` — يعمل في: ${profile.productsServices}` : ''
        }.`
      );
      if (profile.targetCustomers || custNames) {
        parts.push(
          `العملاء المستهدفون/المسجلون: ${profile.targetCustomers || custNames}${
            profile.targetCustomers && custNames ? ` (ومن الشيتات: ${custNames})` : ''
          }.`
        );
      }
      if (profile.businessGoals) {
        parts.push(`الهدف التشغيلي: ${profile.businessGoals}.`);
      }
      if (productNames) {
        parts.push(`المنتجات المسجلة (${products.length}): ${productNames}.`);
      }
      if (catNames) {
        parts.push(`أبرز التصنيفات من الشيتات: ${catNames}.`);
      }
      if (notes) {
        parts.push(`ملاحظات محفوظة من الشات: ${notes}.`);
      }
      return {
        answer: parts.join('\n'),
        citations: [
          `profile:${profile.businessType || 'auto'}`,
          `products=${products.length}`,
          `customers=${customers.length}`
        ]
      };
    }

    const parts = [
      `Business Profile: ${profile.businessType || 'Multi-branch retail & operations'}${
        profile.productsServices ? ` — ${profile.productsServices}` : ''
      }.`,
      profile.targetCustomers || custNames
        ? `Customers: ${profile.targetCustomers || custNames}${
            profile.targetCustomers && custNames ? ` (from sheets: ${custNames})` : ''
          }.`
        : null,
      profile.businessGoals ? `Goals: ${profile.businessGoals}.` : null,
      productNames ? `Catalog (${products.length} products): ${productNames}.` : null,
      catNames ? `Top sheet categories: ${catNames}.` : null,
      notes ? `Learned from chat: ${notes}.` : null
    ].filter(Boolean);

    return {
      answer: parts.join('\n'),
      citations: [`profile:${profile.businessType || 'auto'}`, `products=${products.length}`]
    };
  }

  // 2. Uploaded PDFs, Sheets & Files (Data Vault)
  if (
    q.includes('شيت') ||
    q.includes('ملف') ||
    q.includes('اكسل') ||
    q.includes('إكسل') ||
    q.includes('pdf') ||
    q.includes('بي دي اف') ||
    q.includes('sheet') ||
    q.includes('excel') ||
    q.includes('csv') ||
    q.includes('file')
  ) {
    if (sheets.length === 0) {
      return {
        answer: ar
          ? 'لا توجد شيتات أو ملفات مرفوعة حالياً في Data Vault.'
          : 'There are currently no uploaded sheets or files in Data Vault.',
        citations: ['dataVault.files = 0']
      };
    }

    const details = sheets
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
        ? `الملفات والشيتات والـ PDFs المرفوعة والمقروءة (${sheets.length}):\n${details}`
        : `Uploaded & parsed sheets / PDFs (${sheets.length}):\n${details}`,
      citations: sheets.map((s) => `file:${s.fileName}(rows=${s.totalRows ?? 0})`)
    };
  }

  // 3. Team, Branches & Biometric Attendance
  if (
    q.includes('بصم') ||
    q.includes('حضور') ||
    q.includes('انصراف') ||
    q.includes('موظف') ||
    q.includes('فريق') ||
    q.includes('مدير') ||
    q.includes('attendance') ||
    q.includes('biometric') ||
    q.includes('check') ||
    q.includes('staff') ||
    q.includes('team') ||
    q.includes('manager')
  ) {
    const branchSummary = branches
      .map(
        (b) =>
          `${b.name} (${b.code}): ${b.managerName || (ar ? 'بدون مدير' : 'Unassigned')}`
      )
      .join(ar ? '، ' : ', ');
    const recentAttendance = attendance
      .slice(0, 5)
      .map((a) => `${a.employeeName} [${a.eventType}] @ ${a.branchName || 'HQ'}`)
      .join(ar ? '، ' : ', ');

    return {
      answer: ar
        ? `ملخص الفروع والطاقم (${branches.length} فروع، ${staff.length} أعضاء):\n• مدراء الفروع: ${branchSummary || 'لا يوجد'}.\n• أحدث حركات البصمة (${attendance.length}): ${recentAttendance || 'لا توجد حركات بصمة مسجلة بعد'}.`
        : `Branches & Staff (${branches.length} branches, ${staff.length} members):\n• Managers: ${branchSummary || 'None'}.\n• Recent biometric punches (${attendance.length}): ${recentAttendance || 'None recorded yet'}.`,
      citations: [`branches=${branches.length}`, `staff=${staff.length}`, `attendance=${attendance.length}`]
    };
  }

  // 4. Low-stock / inventory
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

  // 5. Branch sales / revenue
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
        citations: salesByBranch.map((b) => `${b.branchCode}: ${b.totalAmount} (${b.orderCount} orders)`)
      };
    }
  }

  // 5b. Full-text search inside uploaded PDFs, Excel, CSV, and TXT files
  const fileMatches = searchUploadedFiles(question, sheets);
  if (fileMatches.length > 0) {
    const excerptLines = fileMatches
      .map((m) => `• ${m.fileName}:\n  ${m.excerpts.join('\n  ')}`)
      .join('\n');
    return {
      answer: ar
        ? `وجدت هذه المعلومات داخل الملفات/الشيتات المرفوعة:\n${excerptLines}`
        : `Found matching details inside your uploaded files/sheets:\n${excerptLines}`,
      citations: fileMatches.map((m) => `fileMatch:${m.fileName}`)
    };
  }

  // 6. Default grounded executive copilot summary
  const topCat = topCategories[0];
  const domainSummary = byDomain
    .map((d) => `${d.domain}: ${d.recordCount} (${d.totalAmount})`)
    .join(', ');

  return {
    answer: ar
      ? `ملخص المساعد الذكي لمساحة العمل (${profile.businessType || 'إدارة العمليات'}):\n• الفروع: ${branches.length} | الفريق: ${staff.length} | بصمات الحضور: ${attendance.length}\n• الملفات والشيتات: ${overview.totalFiles} (${overview.totalRecords} سجل محلل)\n• المبيعات الحية: ${liveSalesAmount} من ${salesOrdersCount} طلب | تنبيهات النواقص: ${lowStockItems.length}${topCat ? `\n• أعلى تصنيف: "${topCat.category}" (${topCat.totalAmount})` : ''}`
      : `Executive Workspace Summary (${profile.businessType || 'Operations'}):\n• Branches: ${branches.length} | Staff: ${staff.length} | Biometric punches: ${attendance.length}\n• Files & Sheets: ${overview.totalFiles} (${overview.totalRecords} analyzed records)\n• Live Sales: ${liveSalesAmount} across ${salesOrdersCount} orders | Low-stock alerts: ${lowStockItems.length}${topCat ? `\n• Top category: "${topCat.category}" (${topCat.totalAmount})` : ''}`,
    citations: [
      `branches=${branches.length}`,
      `files=${overview.totalFiles}`,
      `records=${overview.totalRecords}`,
      domainSummary ? `byDomain: ${domainSummary}` : 'live-commerce'
    ]
  };
}

async function queryGemini(question, knowledge) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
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
    orgWorkspaces: knowledge.orgWorkspaces || [],
    uploadedSheets: knowledge.sheets,
    customers: knowledge.customers,
    analyticsSummary: knowledge.summary,
    screenContext: knowledge.pageContext || null,
    recentChatHistory: knowledge.recentChat.slice(-8).map((m) => ({ role: m.role, content: m.content }))
  };

  const systemPrompt = [
    'You are NORTHACTIVE AI Business Copilot — an intelligent assistant that truly understands this business, its uploaded Excel/CSV sheets, its branches, staff, biometric attendance, products, customers, and previous chat history.',
    'Answer the user question strictly using the workspace knowledge JSON provided below and the conversation history.',
    'If screenContext is present, explain those on-screen numbers first and, when the user is choosing a plan, recommend exactly one scenario with the reason. Use only numbers that appear in the JSON.',
    'If the user shares new facts about their business, customers, or goals, acknowledge that you learned it.',
    'Reply in the same language as the user (Egyptian Arabic/Arabic or English). Be concise, practical, and cite exact numbers.',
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
        ORDER BY "created_at" ASC
        LIMIT ${limit}
      `;
      return rows.map((r) => ({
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

  static async gatherBusinessKnowledge(ctx, domain, question = '') {
    const timeRange = parseTimeRange(question);
    const [summary, timeseries, branches, staff, attendance, files, profile, recentChat, products, inventory, customerRows, periodMetrics] =
      await Promise.all([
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
        runInTenantContext(ctx, async (tx) => {
          return tx.$queryRaw`
            SELECT DISTINCT "category" AS "name", "domain"::text AS "domain"
            FROM "public"."ingested_records"
            WHERE "workspace_id" = ${ctx.workspaceId}::uuid
              AND "category" IS NOT NULL
              AND TRIM("category") <> ''
            LIMIT 15
          `.catch(() => []);
        }),
        timeRange
          ? runInTenantContext(ctx, async (tx) => {
              const startIso = timeRange.start.toISOString();
              const endIso = timeRange.end.toISOString();
              const [liveRows, sheetRows, topBrRows] = await Promise.all([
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
                  SELECT b."name" AS "branchName", COALESCE(SUM(so."total_amount"), 0)::float8 AS "amount"
                  FROM "public"."sales_orders" so
                  JOIN "public"."branches" b ON b."id" = so."branch_id"
                  WHERE so."workspace_id" = ${ctx.workspaceId}::uuid
                    AND so."sold_at" >= ${startIso}::timestamptz
                    AND so."sold_at" < ${endIso}::timestamptz
                  GROUP BY b."name"
                  ORDER BY "amount" DESC
                  LIMIT 1
                `
              ]);
              return {
                labelAr: timeRange.labelAr,
                labelEn: timeRange.labelEn,
                liveOrders: Number(liveRows[0]?.orders ?? 0),
                liveRevenue: Number(liveRows[0]?.revenue ?? 0),
                sheetRecords: Number(sheetRows[0]?.records ?? 0),
                sheetRevenue: Number(sheetRows[0]?.revenue ?? 0),
                topBranchName: topBrRows[0]?.branchName ?? null,
                topBranchAmount: Number(topBrRows[0]?.amount ?? 0)
              };
            }).catch(() => null)
          : Promise.resolve(null)
      ]);

    const orgWorkspaces = await runInTenantContext({ ...ctx, workspaceId: null }, async (tx) => {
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
    }).catch(() => []);

    const sheets = [];
    for (const f of files.slice(0, 8)) {
      try {
        const preview = await DataVaultService.previewFile(ctx, f.id);
        sheets.push({
          fileName: f.originalFilename,
          kind: preview.kind,
          numPages: preview.numPages ?? 0,
          text: preview.text ? String(preview.text).slice(0, 8000) : '',
          headers: preview.headers || [],
          totalRows: preview.totalRows ?? 0,
          sampleRows: (preview.rows || []).slice(0, 40)
        });
      } catch {
        sheets.push({
          fileName: f.originalFilename,
          kind: 'file',
          numPages: 0,
          text: '',
          headers: [],
          totalRows: 0,
          sampleRows: []
        });
      }
    }

    return {
      summary,
      timeseries,
      branches,
      staff,
      attendance,
      products: (products || []).slice(0, 25),
      inventory: inventory || [],
      customers: customerRows || [],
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

    const knowledge = await this.gatherBusinessKnowledge(ctx, domain, question);
    knowledge.pageContext = pageContext || null;

    let mode = 'deterministic-bi';
    let answer = '';
    let citations = [];

    const screenAnswer = () => {
      if (pageContext && isScreenQuestion(question) && !learnedFact) {
        return explainScreen(question, pageContext);
      }
      return null;
    };

    if (env.GEMINI_API_KEY && !learnedFact) {
      try {
        answer = await queryGemini(question, knowledge);
        mode = 'gemini';
        citations = [
          `records=${knowledge.summary.overview.totalRecords}`,
          `sheets=${knowledge.sheets.length}`,
          `branches=${knowledge.branches.length}`,
          pageContext ? 'screen-context' : 'workspace'
        ];
      } catch {
        const deterministic = screenAnswer() || buildDeterministicAnswer(question, knowledge, learnedFact);
        answer = deterministic.answer;
        citations = deterministic.citations;
      }
    } else {
      const deterministic = screenAnswer() || buildDeterministicAnswer(question, knowledge, learnedFact);
      answer = deterministic.answer;
      citations = deterministic.citations;
      if (pageContext && isScreenQuestion(question) && !learnedFact) {
        mode = 'screen-context';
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

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Kanban,
  List,
  RefreshCw,
  Scale,
  Search,
  TrendingUp
} from 'lucide-react';
import { api } from '../lib/api.js';
import { AnalyticsDecisionChat } from './AnalyticsDecisionChat.jsx';
import { OperationsResearchPanel } from './OperationsResearchPanel.jsx';

const DOMAINS = ['', 'SALES', 'INVENTORY', 'PRODUCTS', 'CUSTOMERS', 'SUPPLIERS'];

const VIEWS = [
  { id: 'graphs', labelEn: 'Graphs', labelAr: 'رسوم بيانية', icon: BarChart3 },
  { id: 'list', labelEn: 'List', labelAr: 'قائمة', icon: List },
  { id: 'kanban', labelEn: 'Kanban', labelAr: 'بطاقات', icon: Kanban },
  { id: 'optimizer', labelEn: 'OR Optimizer', labelAr: 'بحوث العمليات', icon: Scale }
];

function formatCompactValue(val) {
  if (val >= 1000000) return `${(val / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (val >= 1000) return `${(val / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(val));
}

function formatRecordLabel(rec) {
  if (rec?.category) return rec.category;
  const payload = rec?.payload;
  if (payload && typeof payload === 'object') {
    if (typeof payload.line === 'string' && payload.line.trim()) {
      return payload.line.trim().slice(0, 60);
    }
    const firstText = Object.values(payload).find((v) => typeof v === 'string' && v.trim());
    if (firstText) return firstText.trim().slice(0, 60);
  }
  return '-';
}

export function AnalyticsDashboard({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
  const [domain, setDomain] = useState('');
  const [viewMode, setViewMode] = useState('graphs');
  const [chartGranularity, setChartGranularity] = useState('daily');
  const [selectedPeriodKey, setSelectedPeriodKey] = useState(null);
  const [hoveredBarIdx, setHoveredBarIdx] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [summary, setSummary] = useState(null);
  const [records, setRecords] = useState([]);
  const [timeseries, setTimeseries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [focus, setFocus] = useState(null);
  const [decision, setDecision] = useState(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sumData, recData, tsData] = await Promise.all([
        api.getAnalyticsSummary(ctx, domain || undefined),
        api.getAnalyticsRecords(ctx, { domain: domain || undefined, limit: 50, offset: 0 }),
        api.getAnalyticsTimeseries(ctx, domain || undefined)
      ]);
      setSummary(sumData);
      setRecords(recData.items || []);
      setTimeseries(tsData || []);
    } catch (err) {
      setError(err.message || 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [ctx, domain]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        String(r.category || '').toLowerCase().includes(q) ||
        String(r.domain || '').toLowerCase().includes(q) ||
        String(r.recordDate || '').toLowerCase().includes(q)
    );
  }, [records, searchQuery]);

  const kanbanGroups = useMemo(() => {
    const activeDomains = DOMAINS.filter(Boolean);
    return activeDomains
      .map((d) => ({
        domain: d,
        items: filteredRecords.filter((r) => r.domain === d)
      }))
      .filter((g) => g.items.length > 0 || !domain);
  }, [filteredRecords, domain]);

  const overview = summary?.overview || {
    totalFiles: 0,
    totalImportJobs: 0,
    completedJobs: 0,
    totalRecords: 0
  };
  const totalAmount = (summary?.byDomain || []).reduce((acc, d) => acc + d.totalAmount, 0);

  const activeSeries = useMemo(() => {
    if (chartGranularity === 'daily') {
      return timeseries.map((p) => ({
        key: p.date,
        label: p.date.slice(5),
        fullLabel: p.date,
        totalAmount: Number(p.totalAmount || 0),
        count: Number(p.count || 0)
      }));
    }
    const monthlyMap = new Map();
    for (const p of timeseries) {
      const monthKey = String(p.date || '').slice(0, 7);
      if (!monthKey) continue;
      const prev = monthlyMap.get(monthKey) || {
        key: monthKey,
        label: monthKey,
        fullLabel: monthKey,
        totalAmount: 0,
        count: 0
      };
      prev.totalAmount += Number(p.totalAmount || 0);
      prev.count += Number(p.count || 0);
      monthlyMap.set(monthKey, prev);
    }
    return Array.from(monthlyMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [timeseries, chartGranularity]);

  const maxSeriesAmount = Math.max(1, ...activeSeries.map((d) => d.totalAmount));

  const selectedPeriodSummary = useMemo(() => {
    if (!selectedPeriodKey) return null;
    const bar = activeSeries.find((p) => p.key === selectedPeriodKey);
    if (!bar) return null;
    const matchingRecords = records.filter((r) => {
      const recDate = String(r.recordDate || '').slice(0, 10);
      return chartGranularity === 'daily' ? recDate === selectedPeriodKey : recDate.startsWith(selectedPeriodKey);
    });
    const byCat = new Map();
    let totalQty = 0;
    for (const r of matchingRecords) {
      totalQty += Number(r.metricQuantity || 0);
      const cat = r.category || r.domain || 'General';
      byCat.set(cat, (byCat.get(cat) || 0) + Number(r.metricAmount || 0));
    }
    const categories = Array.from(byCat.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
    return {
      ...bar,
      totalQty,
      matchingRecords,
      categories
    };
  }, [selectedPeriodKey, activeSeries, records, chartGranularity]);

  const kpis = [
    {
      label: isAr ? 'ملفات الخزنة' : 'Vault Files',
      value: overview.totalFiles,
      icon: FileSpreadsheet,
      tone: 'text-[var(--na-text)]'
    },
    {
      label: isAr ? 'المهام المكتملة' : 'Completed Jobs',
      value: `${overview.completedJobs} / ${overview.totalImportJobs}`,
      icon: CheckCircle2,
      tone: 'text-emerald-500'
    },
    {
      label: isAr ? 'السجلات المحللة' : 'Analyzed Records',
      value: overview.totalRecords,
      icon: Database,
      tone: 'text-[var(--na-gold-bright)]'
    },
    {
      label: isAr ? 'إجمالي القيمة' : 'Total Value',
      value: totalAmount.toLocaleString(),
      icon: TrendingUp,
      tone: 'text-[var(--na-gold)]'
    }
  ];

  const pageContext = useMemo(() => {
    const top = summary?.topCategories?.[0];
    return {
      view: viewMode,
      ...(domain ? { domain } : {}),
      totalValue: Number(totalAmount || 0),
      totalRecords: Number(overview.totalRecords || 0),
      ...(top
        ? { topCategory: String(top.category || ''), topCategoryAmount: Number(top.totalAmount || 0) }
        : {}),
      ...(focus?.label ? { focusLabel: focus.label, focusDetail: focus.detail || '' } : {}),
      ...(decision?.adoptedId ? { chosenScenario: decision.adoptedId } : {}),
      ...(decision?.scenarios?.length
        ? {
            scenarios: decision.scenarios.map((row) => ({
              id: row.id,
              label: row.label,
              profit: Number(row.profit || 0),
              revenue: Number(row.revenue || 0),
              budgetUsed: Number(row.budgetUsed || 0),
              cashBudget: Number(row.cashBudget || 0),
              fulfillmentPct: Number(row.fulfillmentPct || 0),
              ...(row.note ? { note: row.note } : {})
            }))
          }
        : {})
    };
  }, [viewMode, domain, totalAmount, overview.totalRecords, summary, focus, decision]);

  useEffect(() => {
    if (!selectedPeriodSummary) return;
    const topName = selectedPeriodSummary.categories[0]?.name;
    setFocus({
      label: selectedPeriodSummary.fullLabel,
      detail: isAr
        ? `قيمة ${Number(selectedPeriodSummary.totalAmount || 0).toLocaleString()} من ${selectedPeriodSummary.matchingRecords.length} سجل${topName ? `، وأعلى بند فيها ${topName}` : ''}.`
        : `Worth ${Number(selectedPeriodSummary.totalAmount || 0).toLocaleString()} across ${selectedPeriodSummary.matchingRecords.length} records${topName ? `, led by ${topName}` : ''}.`
    });
  }, [selectedPeriodSummary, isAr]);

  function handleExportCsv() {
    if (!filteredRecords.length) return;
    const headers = ['Date', 'Domain', 'Category', 'Quantity', 'Amount'];
    const escapeCell = (val) => {
      const str = String(val ?? '');
      return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const lines = [
      headers.join(','),
      ...filteredRecords.map((r) =>
        [
          String(r.recordDate || '').slice(0, 10),
          r.domain,
          r.category || '',
          r.metricQuantity ?? '',
          r.metricAmount ?? ''
        ]
          .map(escapeCell)
          .join(',')
      )
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `northactive-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="analytics-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="analytics-heading" className="text-xl font-bold text-[var(--na-text)]">
            {isAr ? 'التحليلات ومؤشرات الأداء' : 'Normalized Analytics & KPIs'}
          </h2>
          <p className="text-sm text-[var(--na-muted)]">
            {isAr
              ? 'استكشف الأرقام، افهم الفرق بين الحلول، واعتمد الخطة المناسبة لمساحة العمل.'
              : 'Explore the numbers, compare the plans, and adopt the one that fits this workspace.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Graphs / List / Kanban View Switcher */}
          <div
            role="group"
            aria-label="Analytics view mode"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] p-1 shadow-inner"
          >
            {VIEWS.map((v) => {
              const Icon = v.icon;
              const active = viewMode === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  aria-pressed={active}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? 'na-btn-gold font-bold text-[#050A14] shadow-sm'
                      : 'text-[var(--na-text)]/80 hover:bg-[var(--na-surface)]/70 hover:text-[var(--na-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? v.labelAr : v.labelEn}</span>
                </button>
              );
            })}
          </div>

          <label htmlFor="analytics-domain-filter" className="visually-hidden">
            Domain
          </label>
          <select
            id="analytics-domain-filter"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            className="na-input min-h-[38px] rounded-xl px-3 py-1.5 text-sm"
          >
            <option value="">{isAr ? 'كل الأقسام' : 'All Domains'}</option>
            {DOMAINS.filter(Boolean).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRecords.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3.5 py-1.5 text-sm font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
            <span>{isAr ? 'تصدير CSV' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            onClick={loadAnalytics}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3.5 py-1.5 text-sm font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[var(--na-gold)] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      <AnalyticsDecisionChat ctx={ctx} lang={lang} pageContext={pageContext} />

      {!loading && overview.totalFiles === 0 && overview.totalRecords === 0 && (
        <div className="na-glass-card rounded-2xl border-[var(--na-gold)]/40 p-5">
          <h3 className="text-sm font-bold text-[var(--na-gold)]">
            {isAr ? 'ابدأ تفعيل لوحة القيادة في 3 خطوات' : 'Activate Your Workspace in 3 Quick Steps'}
          </h3>
          <p className="mt-1 text-xs text-[var(--na-muted)]">
            {isAr
              ? 'مساحة العمل جديدة حالياً — ارفع أول شيت أو سجّل أول بيعة لتتحول المؤشرات تلقائياً.'
              : 'Your workspace is ready — upload your first sheet or record a sale to light up live analytics.'}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3">
              <div className="font-bold text-[var(--na-text)]">1. {isAr ? 'Data Vault' : 'Data Vault'}</div>
              <div className="mt-0.5 text-[var(--na-muted)]">
                {isAr ? 'ارفع ملف Excel أو CSV أو PDF' : 'Upload Excel, CSV, or PDF'}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3">
              <div className="font-bold text-[var(--na-text)]">2. {isAr ? 'الفروع والمبيعات' : 'Operations & Commerce'}</div>
              <div className="mt-0.5 text-[var(--na-muted)]">
                {isAr ? 'أضف فرع ومنتجات ومخزون' : 'Add a branch, products & stock'}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3">
              <div className="font-bold text-[var(--na-text)]">3. {isAr ? 'المساعد الذكي' : 'AI Assistant'}</div>
              <div className="mt-0.5 text-[var(--na-muted)]">
                {isAr ? 'اسأل عن المبيعات والنواقص' : 'Ask about sales & low stock'}
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.button
              type="button"
              key={kpi.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05, duration: 0.3 }}
              whileHover={{ y: -2 }}
              onClick={() =>
                setFocus({
                  label: kpi.label,
                  detail: isAr ? `القيمة الظاهرة: ${kpi.value}.` : `Visible value: ${kpi.value}.`
                })
              }
              className="na-glass-card rounded-2xl p-4 text-start transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">{kpi.label}</span>
                <Icon className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
              </div>
              <div className={`mt-2.5 text-2xl font-bold ${kpi.tone}`}>{kpi.value}</div>
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {viewMode === 'graphs' && (
          <motion.div
            key="graphs"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-3"
          >
            <div className="na-glass-card rounded-2xl p-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--na-text)]">
                    {chartGranularity === 'monthly'
                      ? isAr
                        ? 'التدفق الشهري للقيمة والتكاليف'
                        : 'Monthly Value & Expense Breakdown'
                      : isAr
                        ? 'التدفق اليومي للقيمة والتكاليف'
                        : 'Daily Value Timeseries'}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--na-muted)]">
                    {isAr
                      ? 'اضغط على أي عمود لعرض تفاصيل التكاليف والمصاريف الخاصة باليوم أو الشهر'
                      : 'Click any bar to inspect detailed records, categories & costs for that day or month'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Chart granularity"
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setChartGranularity('daily');
                        setSelectedPeriodKey(null);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        chartGranularity === 'daily'
                          ? 'na-btn-gold text-[#050A14]'
                          : 'text-[var(--na-text)]/80 hover:text-[var(--na-text)]'
                      }`}
                    >
                      {isAr ? 'يومي' : 'Daily'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChartGranularity('monthly');
                        setSelectedPeriodKey(null);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        chartGranularity === 'monthly'
                          ? 'na-btn-gold text-[#050A14]'
                          : 'text-[var(--na-text)]/80 hover:text-[var(--na-text)]'
                      }`}
                    >
                      {isAr ? 'شهري' : 'Monthly'}
                    </button>
                  </div>

                  {activeSeries.length > 0 && (
                    <div className="inline-flex items-center gap-2 rounded-full border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3 py-1 text-xs">
                      <span className="text-[var(--na-muted)]">{isAr ? 'الذروة:' : 'Peak:'}</span>
                      <span className="font-bold text-[var(--na-gold)]">
                        {maxSeriesAmount.toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {loading ? (
                <p className="mt-6 text-sm text-[var(--na-muted)]">{isAr ? 'جاري التحميل...' : 'Loading chart...'}</p>
              ) : activeSeries.length === 0 ? (
                <p className="mt-6 text-sm text-[var(--na-muted)]">
                  {isAr ? 'لا توجد بيانات زمنية بعد.' : 'No timeseries data available yet.'}
                </p>
              ) : (
                <div className="relative mt-4">
                  {(() => {
                    const chartW = 640;
                    const chartH = 230;
                    const padL = 46;
                    const padR = 16;
                    const padT = 24;
                    const padB = 34;
                    const plotW = chartW - padL - padR;
                    const plotH = chartH - padT - padB;
                    const step = plotW / Math.max(1, activeSeries.length);
                    const barW = Math.min(52, Math.max(18, step * 0.54));
                    const ticks = [0, 0.25, 0.5, 0.75, 1];
                    const points = activeSeries.map((point, idx) => {
                      const ratio = maxSeriesAmount > 0 ? point.totalAmount / maxSeriesAmount : 0;
                      const barH = Math.max(6, Math.round(ratio * plotH));
                      const cx = padL + idx * step + step / 2;
                      const x = cx - barW / 2;
                      const y = padT + plotH - barH;
                      return { ...point, idx, cx, x, y, barH };
                    });
                    const polylinePoints = points.map((p) => `${p.cx},${p.y}`).join(' ');
                    const hovered = hoveredBarIdx !== null ? points[hoveredBarIdx] : null;

                    return (
                      <>
                        {hovered && (
                          <div
                            className="pointer-events-none absolute top-0 end-2 z-10 rounded-xl border border-[var(--na-gold)]/50 bg-[var(--na-surface)] px-3 py-1.5 text-xs shadow-lg"
                          >
                            <div className="font-semibold text-[var(--na-text)]">{hovered.fullLabel}</div>
                            <div className="font-bold text-[var(--na-gold)]">
                              {hovered.totalAmount.toLocaleString()}
                              {hovered.count ? ` (${hovered.count} ${isAr ? 'سجل' : 'rec'})` : ''}
                            </div>
                          </div>
                        )}
                        <svg
                          role="img"
                          aria-label="Value and expense bar chart"
                          viewBox={`0 0 ${chartW} ${chartH}`}
                          className="h-56 w-full overflow-visible"
                          onMouseLeave={() => setHoveredBarIdx(null)}
                        >
                          <defs>
                            <linearGradient id="naBarGold" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#F5D78E" />
                              <stop offset="55%" stopColor="#DDA94B" />
                              <stop offset="100%" stopColor="#A87219" />
                            </linearGradient>
                            <linearGradient id="naBarGoldActive" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#FFF0B8" />
                              <stop offset="100%" stopColor="#E2B055" />
                            </linearGradient>
                          </defs>

                          {/* Horizontal Gridlines & Y-Axis Labels */}
                          {ticks.map((t) => {
                            const gy = Math.round(padT + plotH * (1 - t));
                            const val = maxSeriesAmount * t;
                            return (
                              <g key={t}>
                                <line
                                  x1={padL}
                                  y1={gy}
                                  x2={chartW - padR}
                                  y2={gy}
                                  stroke="var(--na-border-subtle)"
                                  strokeDasharray={t === 0 ? undefined : '4 4'}
                                  strokeOpacity={t === 0 ? 0.9 : 0.45}
                                />
                                <text
                                  x={padL - 8}
                                  y={gy + 3.5}
                                  textAnchor="end"
                                  fill="var(--na-muted)"
                                  fontSize="10"
                                  fontWeight="500"
                                >
                                  {formatCompactValue(val)}
                                </text>
                              </g>
                            );
                          })}

                          {/* Bars */}
                          {points.map((p) => {
                            const isHovered = hoveredBarIdx === p.idx;
                            const isSelected = selectedPeriodKey === p.key;
                            return (
                              <g
                                key={p.key}
                                onMouseEnter={() => setHoveredBarIdx(p.idx)}
                                onClick={() =>
                                  setSelectedPeriodKey((prev) => (prev === p.key ? null : p.key))
                                }
                                className="cursor-pointer"
                              >
                                <rect
                                  x={p.x}
                                  y={p.y}
                                  width={barW}
                                  height={p.barH}
                                  rx="6"
                                  fill={isHovered || isSelected ? 'url(#naBarGoldActive)' : 'url(#naBarGold)'}
                                  stroke={isSelected ? 'var(--na-text)' : 'none'}
                                  strokeWidth={isSelected ? 1.5 : 0}
                                  opacity={
                                    selectedPeriodKey
                                      ? isSelected || isHovered
                                        ? 1
                                        : 0.45
                                      : hoveredBarIdx === null || isHovered
                                        ? 0.96
                                        : 0.6
                                  }
                                />
                                <text
                                  x={p.cx}
                                  y={p.y - 7}
                                  textAnchor="middle"
                                  fill="var(--na-text)"
                                  fontSize="10"
                                  fontWeight={isHovered || isSelected ? '700' : '600'}
                                >
                                  {formatCompactValue(p.totalAmount)}
                                </text>
                                <text
                                  x={p.cx}
                                  y={chartH - 10}
                                  textAnchor="middle"
                                  fill={isSelected ? 'var(--na-gold)' : 'var(--na-muted)'}
                                  fontSize="10"
                                  fontWeight={isSelected ? '700' : '500'}
                                >
                                  {p.label}
                                </text>
                              </g>
                            );
                          })}

                          {/* Trendline Overlay */}
                          {points.length > 1 && (
                            <>
                              <polyline
                                fill="none"
                                stroke="var(--na-gold-bright)"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeOpacity="0.85"
                                points={polylinePoints}
                              />
                              {points.map((p) => (
                                <circle
                                  key={`dot-${p.key}`}
                                  cx={p.cx}
                                  cy={p.y}
                                  r={hoveredBarIdx === p.idx || selectedPeriodKey === p.key ? 4.5 : 3}
                                  fill="var(--na-surface)"
                                  stroke="var(--na-gold)"
                                  strokeWidth="2"
                                />
                              ))}
                            </>
                          )}
                        </svg>

                        {/* Selected Day / Month Breakdown Drawer */}
                        {selectedPeriodSummary && (
                          <div className="mt-4 rounded-xl border border-[var(--na-gold)]/40 bg-[var(--na-surface-subtle)] p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--na-border)] pb-2.5">
                              <div>
                                <span className="text-xs font-semibold tracking-wider text-[var(--na-gold)] uppercase">
                                  {chartGranularity === 'monthly'
                                    ? isAr
                                      ? `تفاصيل مصاريف وقيمة شهر ${selectedPeriodSummary.fullLabel}`
                                      : `Monthly Cost & Value Breakdown — ${selectedPeriodSummary.fullLabel}`
                                    : isAr
                                      ? `تفاصيل يوم ${selectedPeriodSummary.fullLabel}`
                                      : `Daily Cost & Value Breakdown — ${selectedPeriodSummary.fullLabel}`}
                                </span>
                                <div className="mt-1 flex flex-wrap gap-4 text-xs text-[var(--na-text)]">
                                  <span>
                                    {isAr ? 'الإجمالي:' : 'Total Amount:'}{' '}
                                    <strong className="text-[var(--na-gold)]">
                                      {selectedPeriodSummary.totalAmount.toLocaleString()}
                                    </strong>
                                  </span>
                                  <span>
                                    {isAr ? 'الكمية:' : 'Quantity:'}{' '}
                                    <strong>{selectedPeriodSummary.totalQty.toLocaleString()}</strong>
                                  </span>
                                  <span>
                                    {isAr ? 'عدد السجلات:' : 'Records:'}{' '}
                                    <strong>{selectedPeriodSummary.matchingRecords.length}</strong>
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedPeriodKey(null)}
                                className="rounded-lg border border-[var(--na-border)] px-2.5 py-1 text-xs font-medium text-[var(--na-muted)] hover:text-[var(--na-text)]"
                              >
                                {isAr ? 'إغلاق التفاصيل' : 'Clear'}
                              </button>
                            </div>

                            {selectedPeriodSummary.categories.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {selectedPeriodSummary.categories.map((c) => (
                                  <span
                                    key={c.name}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--na-border)] bg-[var(--na-surface)] px-3 py-1 text-xs"
                                  >
                                    <span className="text-[var(--na-muted)]">{c.name}:</span>
                                    <span className="font-bold text-[var(--na-gold)]">{c.amount.toLocaleString()}</span>
                                  </span>
                                ))}
                              </div>
                            )}

                            {selectedPeriodSummary.matchingRecords.length > 0 && (
                              <div className="mt-3 max-h-40 overflow-y-auto rounded-lg border border-[var(--na-border)]">
                                <table className="w-full text-start text-xs">
                                  <thead className="bg-[var(--na-table-head)] text-[var(--na-muted)]">
                                    <tr>
                                      <th className="px-3 py-1.5 text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                                      <th className="px-3 py-1.5 text-start">{isAr ? 'القسم' : 'Domain'}</th>
                                      <th className="px-3 py-1.5 text-start">{isAr ? 'البند / التصنيف' : 'Category'}</th>
                                      <th className="px-3 py-1.5 text-end">{isAr ? 'الكمية' : 'Qty'}</th>
                                      <th className="px-3 py-1.5 text-end">{isAr ? 'القيمة' : 'Amount'}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[var(--na-border-subtle)]">
                                    {selectedPeriodSummary.matchingRecords.map((rec) => (
                                      <tr key={rec.id}>
                                        <td className="px-3 py-1.5">{String(rec.recordDate || '').slice(0, 10)}</td>
                                        <td className="px-3 py-1.5">{rec.domain}</td>
                                        <td className="px-3 py-1.5">{rec.category || '—'}</td>
                                        <td className="px-3 py-1.5 text-end">{rec.metricQuantity ?? '—'}</td>
                                        <td className="px-3 py-1.5 text-end font-semibold text-[var(--na-gold)]">
                                          {rec.metricAmount ?? '—'}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            <div className="na-glass-card rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-[var(--na-text)]">
                {isAr ? 'أعلى التصنيفات' : 'Top Categories'}
              </h3>
              {(summary?.topCategories || []).length === 0 ? (
                <p className="mt-4 text-sm text-[var(--na-muted)]">{isAr ? 'لا توجد تصنيفات بعد.' : 'No categories yet.'}</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {(() => {
                    const maxCat = Math.max(1, ...summary.topCategories.map((c) => c.totalAmount));
                    return summary.topCategories.map((cat) => {
                      const pct = Math.max(8, Math.round((cat.totalAmount / maxCat) * 100));
                      return (
                        <li key={cat.category}>
                          <button
                            type="button"
                            onClick={() =>
                              setFocus({
                                label: cat.category,
                                detail: isAr
                                  ? `قيمة التصنيف ${Number(cat.totalAmount || 0).toLocaleString()} من ${cat.recordCount ?? cat.count ?? ''} سجل.`
                                  : `Category value ${Number(cat.totalAmount || 0).toLocaleString()}.`
                              })
                            }
                            className="w-full rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3.5 py-2.5 text-start text-sm transition hover:border-[var(--na-gold)]"
                          >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-[var(--na-text)]">{cat.category}</span>
                            <span className="font-semibold text-[var(--na-gold)]">{cat.totalAmount.toLocaleString()}</span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--na-surface-elevated)]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#F3D285] to-[#B88024]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          </button>
                        </li>
                      );
                    });
                  })()}
                </ul>
              )}
            </div>
          </motion.div>
        )}

        {viewMode === 'kanban' && (
          <motion.div
            key="kanban"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5"
          >
            {kanbanGroups.map((group) => (
              <div key={group.domain} className="na-glass-card flex flex-col rounded-2xl p-4">
                <div className="mb-3 flex items-center justify-between border-b border-[var(--na-border)] pb-2">
                  <span className="text-xs font-bold tracking-wider text-[var(--na-gold)]">{group.domain}</span>
                  <span className="rounded-full bg-[var(--na-surface-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--na-text)]">
                    {group.items.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {group.items.length === 0 ? (
                    <p className="text-xs text-[var(--na-muted)]">{isAr ? 'لا توجد بطاقات' : 'No cards'}</p>
                  ) : (
                    group.items.slice(0, 8).map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface-subtle)] p-3 text-xs"
                      >
                        <div className="font-semibold text-[var(--na-text)]">{rec.category || rec.domain}</div>
                        <div className="mt-1 flex items-center justify-between text-[var(--na-muted)]">
                          <span>{rec.recordDate ? String(rec.recordDate).slice(0, 10) : '-'}</span>
                          <span className="font-bold text-[var(--na-gold)]">{rec.metricAmount ?? '-'}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Searchable Normalized Records Table (visible in Graphs & List views only) */}
      {(viewMode === 'graphs' || viewMode === 'list') && (
        <div className="na-glass-card rounded-2xl p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <span id="records-table-caption" className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? `السجلات المحللة (${filteredRecords.length})` : `Normalized Ingested Records (${filteredRecords.length})`}
            </span>
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--na-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'بحث بالتصنيف أو التاريخ...' : 'Search category or date...'}
                aria-label="Search records"
                className="na-input w-full rounded-xl py-1.5 ps-8 pe-3 text-xs"
              />
            </div>
          </div>

          <div tabIndex={0} role="region" aria-labelledby="records-table-caption" className="table-wrapper">
            <table className="na-table text-start text-sm">
              <thead>
                <tr className="border-b border-[var(--na-border)] text-xs uppercase text-[var(--na-muted)]">
                  <th scope="col" className="px-3 py-2.5">{isAr ? 'التاريخ' : 'Date'}</th>
                  <th scope="col" className="px-3 py-2.5">{isAr ? 'القسم' : 'Domain'}</th>
                  <th scope="col" className="px-3 py-2.5">{isAr ? 'التصنيف' : 'Category'}</th>
                  <th scope="col" className="px-3 py-2.5">{isAr ? 'الكمية' : 'Quantity'}</th>
                  <th scope="col" className="px-3 py-2.5">{isAr ? 'القيمة' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--na-border-subtle)]">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-[var(--na-muted)]">
                      {isAr ? 'لا توجد سجلات محللة في مساحة العمل هذه بعد.' : 'No ingested records in this workspace yet.'}
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((rec) => (
                    <tr key={rec.id} className="transition hover:bg-[var(--na-surface-elevated)]/60">
                      <td data-label="Date" className="px-3 py-2.5 text-[var(--na-muted)]">
                        {rec.recordDate ? String(rec.recordDate).slice(0, 10) : '-'}
                      </td>
                      <td data-label="Domain" className="px-3 py-2.5">
                        <span className="rounded-md border border-[var(--na-border)] bg-[#E2B055]/15 px-2 py-0.5 text-xs font-semibold text-[var(--na-gold-bright)]">
                          {rec.domain}
                        </span>
                      </td>
                      <td data-label="Category" className="px-3 py-2.5 font-medium text-[var(--na-text)]">
                        {formatRecordLabel(rec)}
                      </td>
                      <td data-label="Quantity" className="px-3 py-2.5 text-[var(--na-muted)]">
                        {rec.metricQuantity ?? '-'}
                      </td>
                      <td data-label="Amount" className="px-3 py-2.5 font-semibold text-[var(--na-gold)]">
                        {rec.metricAmount ?? '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewMode === 'optimizer' && (
        <OperationsResearchPanel ctx={ctx} lang={lang} onDecisionChange={setDecision} />
      )}
    </section>
  );
}

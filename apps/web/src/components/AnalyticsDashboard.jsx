import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Kanban,
  List,
  RefreshCw,
  Search,
  TrendingUp
} from 'lucide-react';
import { api } from '../lib/api.js';

const DOMAINS = ['', 'SALES', 'INVENTORY', 'PRODUCTS', 'CUSTOMERS', 'SUPPLIERS'];

const VIEWS = [
  { id: 'graphs', labelEn: 'Graphs', labelAr: 'رسوم بيانية', icon: BarChart3 },
  { id: 'list', labelEn: 'List', labelAr: 'قائمة', icon: List },
  { id: 'kanban', labelEn: 'Kanban', labelAr: 'بطاقات', icon: Kanban }
];

export function AnalyticsDashboard({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
  const [domain, setDomain] = useState('');
  const [viewMode, setViewMode] = useState('graphs');
  const [searchQuery, setSearchQuery] = useState('');
  const [summary, setSummary] = useState(null);
  const [records, setRecords] = useState([]);
  const [timeseries, setTimeseries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
  const maxSeriesAmount = Math.max(1, ...timeseries.map((d) => d.totalAmount));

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

  return (
    <section aria-labelledby="analytics-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="analytics-heading" className="text-xl font-bold text-[var(--na-text)]">
            {isAr ? 'التحليلات ومؤشرات الأداء' : 'Normalized Analytics & KPIs'}
          </h2>
          <p className="text-sm text-[var(--na-muted)]">
            {isAr
              ? 'مؤشرات لحظية معزولة تماماً على مستوى مساحة العمل.'
              : 'Real-time metrics isolated to your active workspace.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Graphs / List / Kanban View Switcher */}
          <div className="inline-flex rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-1">
            {VIEWS.map((v) => {
              const Icon = v.icon;
              const active = viewMode === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    active ? 'text-[#050A14]' : 'text-[var(--na-muted)] hover:text-[var(--na-text)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="na-view-pill"
                      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                      className="na-btn-gold absolute inset-0 rounded-lg"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                  <span className="relative z-10">{isAr ? v.labelAr : v.labelEn}</span>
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
            onClick={loadAnalytics}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3.5 py-1.5 text-sm font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[var(--na-gold)] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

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
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05, duration: 0.3 }}
              whileHover={{ y: -2 }}
              className="na-glass-card rounded-2xl p-4 transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">{kpi.label}</span>
                <Icon className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
              </div>
              <div className={`mt-2.5 text-2xl font-bold ${kpi.tone}`}>{kpi.value}</div>
            </motion.div>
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
              <h3 className="text-sm font-semibold text-[var(--na-text)]">
                {isAr ? 'التدفق اليومي للقيمة' : 'Daily Value Timeseries'}
              </h3>
              {loading ? (
                <p className="mt-6 text-sm text-[var(--na-muted)]">{isAr ? 'جاري التحميل...' : 'Loading chart...'}</p>
              ) : timeseries.length === 0 ? (
                <p className="mt-6 text-sm text-[var(--na-muted)]">
                  {isAr ? 'لا توجد بيانات زمنية بعد.' : 'No timeseries data available yet.'}
                </p>
              ) : (
                <div className="mt-4">
                  <svg
                    role="img"
                    aria-label="Daily metric amount bar chart"
                    viewBox={`0 0 ${Math.max(300, timeseries.length * 56)} 180`}
                    className="h-44 w-full"
                  >
                    <title>Daily Value Timeseries</title>
                    <defs>
                      <linearGradient id="naBarGold" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F3D285" />
                        <stop offset="100%" stopColor="#B88024" />
                      </linearGradient>
                    </defs>
                    {timeseries.map((point, idx) => {
                      const barHeight = Math.max(8, Math.round((point.totalAmount / maxSeriesAmount) * 120));
                      const x = idx * 56 + 16;
                      const y = 140 - barHeight;
                      return (
                        <g key={point.date}>
                          <rect x={x} y={y} width="32" height={barHeight} rx="5" fill="url(#naBarGold)" />
                          <text x={x + 16} y={y - 6} textAnchor="middle" fill="var(--na-text)" fontSize="10">
                            {point.totalAmount}
                          </text>
                          <text x={x + 16} y={162} textAnchor="middle" fill="var(--na-muted)" fontSize="9">
                            {point.date.slice(5)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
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
                  {summary.topCategories.map((cat) => (
                    <li
                      key={cat.category}
                      className="flex items-center justify-between rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3.5 py-2.5 text-sm"
                    >
                      <span className="truncate font-medium text-[var(--na-text)]">{cat.category}</span>
                      <span className="font-semibold text-[var(--na-gold)]">{cat.totalAmount.toLocaleString()}</span>
                    </li>
                  ))}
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

      {/* Searchable Normalized Records Table (always visible in List view, and below Graphs) */}
      {viewMode !== 'kanban' && (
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
                        {rec.category || '-'}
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
    </section>
  );
}

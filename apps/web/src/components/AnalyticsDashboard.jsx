import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Database, FileSpreadsheet, RefreshCw, TrendingUp } from 'lucide-react';
import { api } from '../lib/api.js';

const DOMAINS = ['', 'SALES', 'INVENTORY', 'PRODUCTS', 'CUSTOMERS', 'SUPPLIERS'];

export function AnalyticsDashboard({ ctx }) {
  const [domain, setDomain] = useState('');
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
        api.getAnalyticsRecords(ctx, { domain: domain || undefined, limit: 25, offset: 0 }),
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

  const overview = summary?.overview || {
    totalFiles: 0,
    totalImportJobs: 0,
    completedJobs: 0,
    totalRecords: 0
  };
  const totalAmount = (summary?.byDomain || []).reduce((acc, d) => acc + d.totalAmount, 0);
  const maxSeriesAmount = Math.max(1, ...timeseries.map((d) => d.totalAmount));

  const kpis = [
    { label: 'Vault Files', value: overview.totalFiles, icon: FileSpreadsheet, tone: 'text-[var(--na-text)]' },
    {
      label: 'Completed Jobs',
      value: `${overview.completedJobs} / ${overview.totalImportJobs}`,
      icon: CheckCircle2,
      tone: 'text-emerald-500'
    },
    { label: 'Analyzed Records', value: overview.totalRecords, icon: Database, tone: 'text-[var(--na-gold-bright)]' },
    { label: 'Total Value', value: totalAmount.toLocaleString(), icon: TrendingUp, tone: 'text-[var(--na-gold)]' }
  ];

  return (
    <section aria-labelledby="analytics-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="analytics-heading" className="text-xl font-bold text-[var(--na-text)]">
            Normalized Analytics &amp; KPIs
          </h2>
          <p className="text-sm text-[var(--na-muted)]">Real-time metrics isolated to your active workspace.</p>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="analytics-domain-filter" className="text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">
            Domain
          </label>
          <select
            id="analytics-domain-filter"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            className="na-input min-h-[38px] rounded-xl px-3 py-1.5 text-sm"
          >
            <option value="">All Domains</option>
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
            <span>Refresh</span>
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

      {/* Timeseries Chart + Top Categories */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="na-glass-card rounded-2xl p-5 lg:col-span-2">
          <h3 className="text-sm font-semibold text-[var(--na-text)]">Daily Value Timeseries</h3>
          {loading ? (
            <p className="mt-6 text-sm text-[var(--na-muted)]">Loading chart...</p>
          ) : timeseries.length === 0 ? (
            <p className="mt-6 text-sm text-[var(--na-muted)]">No timeseries data available yet.</p>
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
          <h3 className="text-sm font-semibold text-[var(--na-text)]">Top Categories</h3>
          {(summary?.topCategories || []).length === 0 ? (
            <p className="mt-4 text-sm text-[var(--na-muted)]">No categories yet.</p>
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
      </div>

      {/* Responsive Normalized Records Table */}
      <div className="na-glass-card rounded-2xl p-5">
        <div tabIndex={0} role="region" aria-labelledby="records-table-caption" className="table-wrapper">
          <table className="na-table text-left text-sm">
            <caption id="records-table-caption" className="mb-3 text-left text-sm font-semibold text-[var(--na-text)]">
              Normalized Ingested Records ({records.length})
            </caption>
            <thead>
              <tr className="border-b border-[var(--na-border)] text-xs uppercase text-[var(--na-muted)]">
                <th scope="col" className="px-3 py-2.5">Date</th>
                <th scope="col" className="px-3 py-2.5">Domain</th>
                <th scope="col" className="px-3 py-2.5">Category</th>
                <th scope="col" className="px-3 py-2.5">Quantity</th>
                <th scope="col" className="px-3 py-2.5">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--na-border-subtle)]">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-[var(--na-muted)]">
                    No ingested records in this workspace yet.
                  </td>
                </tr>
              ) : (
                records.map((rec) => (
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
    </section>
  );
}

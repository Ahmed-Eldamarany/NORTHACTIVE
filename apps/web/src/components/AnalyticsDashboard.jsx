import React, { useCallback, useEffect, useState } from 'react';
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

  return (
    <section aria-labelledby="analytics-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="analytics-heading" className="text-xl font-semibold text-white">
            Normalized Analytics &amp; KPIs
          </h2>
          <p className="text-sm text-slate-400">
            Real-time metrics isolated to your active workspace.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="analytics-domain-filter" className="text-sm text-slate-300">
            Domain
          </label>
          <select
            id="analytics-domain-filter"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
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
            className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-slate-700"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2B055]/20 bg-[#0A1222]/85 p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">Vault Files</div>
          <div className="mt-2 text-2xl font-bold text-[#F8F4EA]">{overview.totalFiles}</div>
        </div>
        <div className="rounded-xl border border-[#E2B055]/20 bg-[#0A1222]/85 p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">Completed Jobs</div>
          <div className="mt-2 text-2xl font-bold text-emerald-400">
            {overview.completedJobs} / {overview.totalImportJobs}
          </div>
        </div>
        <div className="rounded-xl border border-[#E2B055]/20 bg-[#0A1222]/85 p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">Analyzed Records</div>
          <div className="mt-2 text-2xl font-bold text-[#F6D992]">{overview.totalRecords}</div>
        </div>
        <div className="rounded-xl border border-[#E2B055]/20 bg-[#0A1222]/85 p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">Total Value</div>
          <div className="mt-2 text-2xl font-bold text-[#E2B055]">{totalAmount.toLocaleString()}</div>
        </div>
      </div>

      {/* Timeseries Chart + Top Categories */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-[#E2B055]/20 bg-[#0A1222]/85 p-4 lg:col-span-2">
          <h3 className="text-sm font-semibold text-[#F8F4EA]">Daily Value Timeseries</h3>
          {loading ? (
            <p className="mt-6 text-sm text-slate-400">Loading chart...</p>
          ) : timeseries.length === 0 ? (
            <p className="mt-6 text-sm text-slate-400">No timeseries data available yet.</p>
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
                    <stop offset="0%" stopColor="#F6D992" />
                    <stop offset="100%" stopColor="#B88228" />
                  </linearGradient>
                </defs>
                {timeseries.map((point, idx) => {
                  const barHeight = Math.max(8, Math.round((point.totalAmount / maxSeriesAmount) * 120));
                  const x = idx * 56 + 16;
                  const y = 140 - barHeight;
                  return (
                    <g key={point.date}>
                      <rect x={x} y={y} width="32" height={barHeight} rx="4" fill="url(#naBarGold)" />
                      <text x={x + 16} y={y - 6} textAnchor="middle" fill="#F8F4EA" fontSize="10">
                        {point.totalAmount}
                      </text>
                      <text x={x + 16} y={162} textAnchor="middle" fill="#94a3b8" fontSize="9">
                        {point.date.slice(5)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E2B055]/20 bg-[#0A1222]/85 p-4">
          <h3 className="text-sm font-semibold text-[#F8F4EA]">Top Categories</h3>
          {(summary?.topCategories || []).length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">No categories yet.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {summary.topCategories.map((cat) => (
                <li
                  key={cat.category}
                  className="flex items-center justify-between rounded-lg border border-[#E2B055]/15 bg-[#050A14]/80 px-3 py-2 text-sm"
                >
                  <span className="truncate font-medium text-[#F8F4EA]">{cat.category}</span>
                  <span className="font-semibold text-[#E2B055]">{cat.totalAmount.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Responsive Normalized Records Table */}
      <div className="rounded-xl border border-[#E2B055]/20 bg-[#0A1222]/85 p-4">
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="records-table-caption"
          className="table-wrapper"
        >
          <table className="na-table text-left text-sm">
            <caption id="records-table-caption" className="mb-3 text-left text-sm font-semibold text-white">
              Normalized Ingested Records ({records.length})
            </caption>
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <th scope="col" className="px-3 py-2">Date</th>
                <th scope="col" className="px-3 py-2">Domain</th>
                <th scope="col" className="px-3 py-2">Category</th>
                <th scope="col" className="px-3 py-2">Quantity</th>
                <th scope="col" className="px-3 py-2">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                    No ingested records in this workspace yet.
                  </td>
                </tr>
              ) : (
                records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-800/40">
                    <td data-label="Date" className="px-3 py-2 text-slate-300">
                      {rec.recordDate ? String(rec.recordDate).slice(0, 10) : '-'}
                    </td>
                    <td data-label="Domain" className="px-3 py-2">
                      <span className="rounded bg-sky-500/10 px-2 py-0.5 text-xs font-medium text-sky-300">
                        {rec.domain}
                      </span>
                    </td>
                    <td data-label="Category" className="px-3 py-2 font-medium text-white">
                      {rec.category || '-'}
                    </td>
                    <td data-label="Quantity" className="px-3 py-2 text-slate-300">
                      {rec.metricQuantity ?? '-'}
                    </td>
                    <td data-label="Amount" className="px-3 py-2 font-semibold text-emerald-400">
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

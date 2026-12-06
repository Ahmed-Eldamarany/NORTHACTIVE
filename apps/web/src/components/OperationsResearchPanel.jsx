import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Coins,
  Loader2,
  RefreshCw,
  Scale,
  Sparkles,
  TrendingUp
} from 'lucide-react';
import { api } from '../lib/api.js';

export function OperationsResearchPanel({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
  const [showMath, setShowMath] = useState(false);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const solveModel = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.optimizeOperations(ctx, { scenario: 'balanced', minSlaPct: 30 });
      setResult(data);
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر حساب الحل الأمثل.' : 'Failed to run optimization.'));
    } finally {
      setLoading(false);
    }
  }, [ctx, isAr]);

  useEffect(() => {
    solveModel();
  }, [solveModel]);

  if (loading && !result) {
    return (
      <div className="na-glass-card flex items-center gap-2 rounded-2xl p-6 text-sm text-[var(--na-muted)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" />
        <span>
          {isAr
            ? 'جاري صياغة وحل نموذج بحوث العمليات (Simplex LP) من بيانات المكان...'
            : 'Auto-formulating & solving Operations Research model (Simplex LP) from live data...'}
        </span>
      </div>
    );
  }

  const depts = result?.departments;
  const sensitivity = result?.sensitivityAnalysis || [];

  return (
    <div className="space-y-5">
      {/* Executive Decision Report Header */}
      <div className="na-glass-card space-y-4 rounded-2xl border-[var(--na-gold)]/40 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <Scale className="h-5 w-5 text-[var(--na-gold)]" aria-hidden="true" />
              <h3 className="text-base font-bold text-[var(--na-text)]">
                {isAr
                  ? 'تقرير القرار التنفيذي الأمثل — بحوث العمليات (Simplex LP)'
                  : 'Executive Operations Research Report (Exact Simplex LP)'}
              </h3>
              {result?.status && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>{result.status}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--na-muted)]">
              {isAr
                ? `نموذج رياضي موحّد مبني تلقائياً من بيانات النشاط (${result?.businessContext?.businessType || 'العمليات'}) والفروع والمخزون والمبيعات.`
                : `Unified mathematical model auto-built from live business profile (${result?.businessContext?.businessType || 'Operations'}), branches, inventory, and sales.`}
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={solveModel}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[var(--na-gold)] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isAr ? 'إعادة الحل' : 'Re-Solve'}</span>
          </button>
        </div>

        {/* 3 Core Executive Outcomes */}
        {depts && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--na-gold)]/40 bg-[#E2B055]/10 p-3.5">
              <div className="flex items-center justify-between text-xs text-[var(--na-muted)]">
                <span>{isAr ? 'أقصى صافي ربح ممكن (Z*)' : 'Optimal Net Profit (Z*)'}</span>
                <Scale className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
              </div>
              <div className="mt-1 text-xl font-extrabold text-[var(--na-gold)]">
                {Number(result.objectiveValue || 0).toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3.5">
              <div className="flex items-center justify-between text-xs text-[var(--na-muted)]">
                <span>{isAr ? 'الإيرادات المتوقعة المثلى' : 'Projected Optimal Revenue'}</span>
                <TrendingUp className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
              </div>
              <div className="mt-1 text-xl font-bold text-[var(--na-text)]">
                {Number(depts.sales.projectedRevenue || 0).toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3.5">
              <div className="flex items-center justify-between text-xs text-[var(--na-muted)]">
                <span>{isAr ? 'رأس المال المستثمر / الموفر' : 'Capital Utilized / Saved'}</span>
                <Coins className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
              </div>
              <div className="mt-1 text-xl font-bold text-[var(--na-text)]">
                {Number(depts.finance.budgetUsed || 0).toLocaleString()}
                <span className="ms-2 text-xs font-semibold text-emerald-500">
                  ({isAr ? 'وفر' : 'Saved'} {Number(depts.finance.cashSaved || 0).toLocaleString()})
                </span>
              </div>
            </div>
          </div>
        )}

        {/* AI-Grounded Executive Decision Brief */}
        {result?.aiBrief && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4 text-xs text-[var(--na-text)]">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--na-gold)]" aria-hidden="true" />
            <div className="space-y-1.5">
              <p className="leading-relaxed font-medium">{isAr ? result.aiBrief.ar : result.aiBrief.en}</p>
              {result.equationSummary && (
                <button
                  type="button"
                  onClick={() => setShowMath((v) => !v)}
                  className="cursor-pointer text-[11px] font-semibold text-[var(--na-gold)] underline-offset-2 hover:underline"
                >
                  {showMath
                    ? isAr
                      ? 'إخفاء الصياغة الرياضية'
                      : 'Hide Mathematical Formulation'
                    : isAr
                      ? 'عرض الصياغة الرياضية (LP Model)'
                      : 'Show Mathematical Formulation (LP Model)'}
                </button>
              )}
              {showMath && (
                <p className="rounded-lg bg-[var(--na-surface)] px-3 py-2 font-mono text-[11px] text-[var(--na-muted)]" dir="ltr">
                  {result.equationSummary}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      {/* Sensitivity Analysis & Shadow Prices */}
      {sensitivity.length > 0 && (
        <div className="na-glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'تحليل الحساسية وأسعار الظل (Sensitivity & Shadow Prices)' : 'Sensitivity Analysis & Shadow Prices'}
            </h4>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-[var(--na-border)] text-[var(--na-muted)]">
                <tr>
                  <th className="py-2 text-start">{isAr ? 'القيد / المورد' : 'Constraint / Resource'}</th>
                  <th className="py-2 text-end">{isAr ? 'الحد المتاح' : 'Limit'}</th>
                  <th className="py-2 text-end">{isAr ? 'المستخدم الأمثل' : 'Optimal Used'}</th>
                  <th className="py-2 text-end">{isAr ? 'الفائض (Slack)' : 'Slack'}</th>
                  <th className="py-2 text-end">{isAr ? 'سعر الظل' : 'Shadow Price'}</th>
                  <th className="py-2 text-end">{isAr ? 'الحالة والتأثير' : 'Status & Impact'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--na-border-subtle)]">
                {sensitivity.map((row) => (
                  <tr key={row.id} className="transition hover:bg-[var(--na-surface-elevated)]/40">
                    <td className="py-2.5 font-semibold text-[var(--na-text)]">
                      {isAr ? row.nameAr : row.nameEn}
                    </td>
                    <td className="py-2.5 text-end text-[var(--na-muted)]">{Number(row.limit).toLocaleString()}</td>
                    <td className="py-2.5 text-end font-semibold text-[var(--na-text)]">{Number(row.used).toLocaleString()}</td>
                    <td className="py-2.5 text-end text-[var(--na-muted)]">{Number(row.slack).toLocaleString()}</td>
                    <td className="py-2.5 text-end font-mono font-bold text-[var(--na-gold)]">
                      {row.shadowPrice > 0 ? `+${row.shadowPrice}` : '0'}
                    </td>
                    <td className="py-2.5 text-end">
                      <span
                        title={isAr ? row.impactAr : row.impactEn}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          row.binding
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-500'
                        }`}
                      >
                        {row.binding
                          ? isAr
                            ? 'قيد حاكم (عنق زجاجة)'
                            : 'Binding Bottleneck'
                          : isAr
                            ? 'متزن (فائض)'
                            : 'Non-Binding (Slack)'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Optimal Allocation Matrix */}
      {result?.allocations?.length > 0 && (
        <div className="na-glass-card rounded-2xl p-5">
          <h4 className="text-sm font-semibold text-[var(--na-text)]">
            {isAr ? 'خطة التخصيص والقرار الأمثل لكل صنف وفرع (x*)' : 'Optimal Resource Allocation Plan (Exact x*)'}
          </h4>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-[var(--na-border)] text-[var(--na-muted)]">
                <tr>
                  <th className="py-2 text-start">{isAr ? 'المنتج' : 'Product'}</th>
                  <th className="py-2 text-start">{isAr ? 'الفرع' : 'Branch'}</th>
                  <th className="py-2 text-end">{isAr ? 'الرصيد الحالي' : 'Current'}</th>
                  <th className="py-2 text-end">{isAr ? 'الكمية المثلى (x*)' : 'Optimal (x*)'}</th>
                  <th className="py-2 text-end">{isAr ? 'صافي الربح' : 'Net Profit'}</th>
                  <th className="py-2 text-end">{isAr ? 'القرار التنفيذي' : 'Optimal Decision'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--na-border-subtle)]">
                {result.allocations.map((row) => (
                  <tr key={row.id} className="transition hover:bg-[var(--na-surface-elevated)]/40">
                    <td className="py-2.5 font-medium text-[var(--na-text)]">
                      {row.name} <span className="text-[var(--na-muted)]">({row.sku})</span>
                    </td>
                    <td className="py-2.5 text-[var(--na-muted)]">{row.branchName}</td>
                    <td className="py-2.5 text-end">{row.currentStock}</td>
                    <td className="py-2.5 text-end font-bold text-[var(--na-gold)]">{row.optimalUnits}</td>
                    <td className="py-2.5 text-end font-semibold text-emerald-500">
                      {Number(row.projectedNetProfit).toLocaleString()}
                    </td>
                    <td className="py-2.5 text-end">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          row.deltaUnits > 0.5
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : row.deltaUnits < -0.5
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-slate-500/15 text-[var(--na-muted)]'
                        }`}
                      >
                        {isAr ? row.actionAr : row.actionEn}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

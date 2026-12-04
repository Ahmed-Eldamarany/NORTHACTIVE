import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, CreditCard, Crown, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import { api } from '../lib/api.js';

const PLAN_PRICING = {
  FREE: { EGP: 0, SAR: 0, USD: 0 },
  STARTER: { EGP: 499, SAR: 99, USD: 29 },
  PROFESSIONAL: { EGP: 1499, SAR: 299, USD: 79 },
  ENTERPRISE: { EGP: 4999, SAR: 999, USD: 249 }
};

function formatPlanPrice(planCode, centsFallback, currency, interval) {
  const table = PLAN_PRICING[planCode];
  const monthly = table ? table[currency] ?? Math.round((centsFallback || 0) / 100) : Math.round((centsFallback || 0) / 100);
  if (!monthly) return currency === 'USD' ? '$0' : `0 ${currency}`;
  const amount = interval === 'ANNUAL' ? monthly * 10 : monthly;
  const formatted = amount.toLocaleString();
  if (currency === 'USD') {
    return `$${formatted}${interval === 'ANNUAL' ? '/yr' : '/mo'}`;
  }
  return `${formatted} ${currency}`;
}

export function BillingPanel({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
  const [plans, setPlans] = useState([]);
  const [billing, setBilling] = useState(null);
  const [interval, setInterval] = useState('MONTHLY');
  const [currency, setCurrency] = useState('EGP');
  const [loading, setLoading] = useState(true);
  const [checkoutPlan, setCheckoutPlan] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [planList, subData] = await Promise.all([
        api.getBillingPlans(),
        api.getBillingSubscription(ctx)
      ]);
      setPlans(planList || []);
      setBilling(subData || null);
      if (subData?.subscription?.billingInterval) {
        setInterval(subData.subscription.billingInterval);
      }
    } catch (err) {
      setError(err.message || 'Failed to load billing details');
    } finally {
      setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  async function handleConfirmCheckout(e) {
    e.preventDefault();
    if (!checkoutPlan) return;
    setProcessing(true);
    setError('');
    setMessage('');
    try {
      const res = await api.checkoutBillingPlan(ctx, {
        planCode: checkoutPlan.code,
        billingInterval: interval,
        provider: 'MANUAL'
      });
      setMessage(
        isAr
          ? `تم تفعيل باقة ${res.subscription.plan.name} بنجاح (وضع التجربة Sandbox).`
          : `Activated ${res.subscription.plan.name} (${interval}) in Sandbox mode.`
      );
      setCheckoutPlan(null);
      await loadBilling();
    } catch (err) {
      setError(err.message || 'Checkout failed');
    } finally {
      setProcessing(false);
    }
  }

  const sub = billing?.subscription;
  const activePlan = sub?.plan;
  const usage = billing?.usage || { branches: 0, users: 0, monthlyImportRows: 0 };

  const usageMeters = activePlan
    ? [
        {
          label: isAr ? 'الفروع' : 'Branches',
          used: usage.branches,
          max: activePlan.maxBranches
        },
        {
          label: isAr ? 'أعضاء الفريق' : 'Team Members',
          used: usage.users,
          max: activePlan.maxUsers
        },
        {
          label: isAr ? 'صفوف الاستيراد الشهري' : 'Monthly Imported Rows',
          used: usage.monthlyImportRows,
          max: activePlan.maxMonthlyImportRows
        }
      ]
    : [];

  return (
    <section aria-labelledby="billing-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="billing-heading" className="text-xl font-bold text-[var(--na-text)]">
            {isAr ? 'الباقات والاشتراك والدفع' : 'Plans, Usage & Billing'}
          </h2>
          <p className="text-sm text-[var(--na-muted)]">
            {isAr
              ? 'فترة تجربة مجانية 14 يوماً، باقة مجانية محدودة، وباقات نمو مرنة (وضع العرض التجريبي).'
              : '14-day free trial, limited Free tier, and scalable paid plans (Sandbox Checkout Preview).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Currency Switcher */}
          <div
            role="group"
            aria-label="Display currency"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] p-1"
          >
            {['EGP', 'SAR', 'USD'].map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => setCurrency(cur)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  currency === cur
                    ? 'na-btn-gold text-[#050A14]'
                    : 'text-[var(--na-text)]/80 hover:text-[var(--na-text)]'
                }`}
              >
                {cur}
              </button>
            ))}
          </div>

          {/* Monthly / Annual Switcher */}
          <div
            role="group"
            aria-label="Billing interval"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] p-1"
          >
            <button
              type="button"
              onClick={() => setInterval('MONTHLY')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                interval === 'MONTHLY'
                  ? 'na-btn-gold text-[#050A14]'
                  : 'text-[var(--na-text)]/80 hover:text-[var(--na-text)]'
              }`}
            >
              {isAr ? 'شهري' : 'Monthly'}
            </button>
            <button
              type="button"
              onClick={() => setInterval('ANNUAL')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                interval === 'ANNUAL'
                  ? 'na-btn-gold text-[#050A14]'
                  : 'text-[var(--na-text)]/80 hover:text-[var(--na-text)]'
              }`}
            >
              {isAr ? 'سنوي (وفر 17%)' : 'Annual (Save 17%)'}
            </button>
          </div>
        </div>
      </div>

      {message && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-500">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      {/* Current Subscription & Usage */}
      {sub && activePlan && (
        <div className="na-glass-card rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--na-border)] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E2B055]/15 text-[var(--na-gold)]">
                <Crown className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-[var(--na-text)]">{activePlan.name}</span>
                  <span className="rounded-full border border-[var(--na-gold)]/50 bg-[#E2B055]/15 px-2.5 py-0.5 text-[11px] font-bold text-[var(--na-gold)]">
                    {sub.status}
                  </span>
                </div>
                <p className="text-xs text-[var(--na-muted)]">
                  {sub.status === 'TRIAL'
                    ? isAr
                      ? `متبقي ${sub.trialDaysRemaining} يوم في الفترة التجريبية المجانية`
                      : `${sub.trialDaysRemaining} days remaining in your 14-day Free Trial`
                    : isAr
                      ? `الفوترة: ${sub.billingInterval === 'ANNUAL' ? 'سنوية' : 'شهرية'} • وضع العرض التجريبي`
                      : `Billing: ${sub.billingInterval} • Sandbox mode`}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {usageMeters.map((m) => {
              const isOverLimit = m.used > m.max;
              const pct = Math.min(100, Math.round((m.used / Math.max(1, m.max)) * 100));
              return (
                <div
                  key={m.label}
                  className={`rounded-xl border p-3.5 ${
                    isOverLimit
                      ? 'border-rose-500/45 bg-rose-500/10'
                      : 'border-[var(--na-border)] bg-[var(--na-surface-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--na-muted)]">{m.label}</span>
                    <div className="flex items-center gap-1.5">
                      {isOverLimit && (
                        <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                          {isAr ? 'تجاوز الحد' : 'Over limit'}
                        </span>
                      )}
                      <span className={`font-bold ${isOverLimit ? 'text-rose-400' : 'text-[var(--na-text)]'}`}>
                        {m.used.toLocaleString()} / {m.max.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--na-surface-elevated)]">
                    <div
                      className={`h-full rounded-full ${
                        isOverLimit
                          ? 'bg-gradient-to-r from-rose-400 to-rose-600'
                          : 'bg-gradient-to-r from-[#F3D285] to-[#B88024]'
                      }`}
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Plan Cards */}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--na-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" aria-hidden="true" />
          <span>{isAr ? 'جاري تحميل الباقات...' : 'Loading plans...'}</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => {
            const isCurrent = activePlan?.code === plan.code;
            const isPopular = plan.code === 'PROFESSIONAL';
            const cents = interval === 'ANNUAL' ? plan.annualPriceCents : plan.monthlyPriceCents;
            const features = plan.features || {};

            return (
              <motion.div
                key={plan.id}
                whileHover={{ y: -3 }}
                className={`na-glass-card relative flex flex-col justify-between rounded-2xl p-5 transition ${
                  isPopular ? 'border-[var(--na-gold)] ring-1 ring-[var(--na-gold)]/40' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-[var(--na-text)]">{plan.name}</h3>
                    {isPopular && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E2B055] px-2.5 py-0.5 text-[10px] font-bold text-[#050A14]">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        {isAr ? 'الأكثر طلباً' : 'Popular'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 min-h-[36px] text-xs text-[var(--na-muted)]">{plan.description}</p>

                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-[var(--na-gold)]">
                      {formatPlanPrice(plan.code, cents, currency, interval)}
                    </span>
                    {cents > 0 && currency !== 'USD' && (
                      <span className="text-xs text-[var(--na-muted)]">
                        / {interval === 'ANNUAL' ? (isAr ? 'سنة' : 'yr') : isAr ? 'شهر' : 'mo'}
                      </span>
                    )}
                  </div>

                  <ul className="mt-4 space-y-2 border-t border-[var(--na-border)] pt-4 text-xs text-[var(--na-text)]">
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      <span>
                        {plan.maxBranches} {isAr ? 'فرع' : plan.maxBranches === 1 ? 'Branch' : 'Branches'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      <span>
                        {plan.maxUsers} {isAr ? 'مستخدم' : 'Users'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      <span>
                        {plan.maxMonthlyImportRows.toLocaleString()} {isAr ? 'صف استيراد/شهر' : 'rows/month'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      {features.webhooks ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-[var(--na-muted)]/60" aria-hidden="true" />
                      )}
                      <span className={features.webhooks ? '' : 'text-[var(--na-muted)] line-through'}>
                        {isAr ? 'ربط المتاجر Webhooks' : 'Webhooks & Store Sync'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      {features.aiAssistant ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <X className="h-3.5 w-3.5 text-[var(--na-muted)]/60" aria-hidden="true" />
                      )}
                      <span className={features.aiAssistant ? '' : 'text-[var(--na-muted)] line-through'}>
                        {isAr ? 'المساعد الذكي AI' : 'AI Business Assistant'}
                      </span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent && sub?.status === 'ACTIVE'}
                  onClick={() => setCheckoutPlan(plan)}
                  className={`mt-5 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    isCurrent && sub?.status === 'ACTIVE'
                      ? 'border border-[var(--na-border)] bg-[var(--na-surface-subtle)] text-[var(--na-muted)] opacity-70'
                      : 'na-btn-gold'
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isCurrent && sub?.status === 'ACTIVE'
                      ? isAr
                        ? 'باقتك الحالية'
                        : 'Current Plan'
                      : cents === 0
                        ? isAr
                          ? 'تفعيل الباقة المجانية'
                          : 'Switch to Free'
                        : isAr
                          ? 'ترقية ودفع الآن'
                          : 'Upgrade & Pay'}
                  </span>
                </button>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Sandbox Checkout Modal */}
      {checkoutPlan && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div className="na-glass-card w-full max-w-md rounded-2xl p-6">
            <div className="flex items-center justify-between border-b border-[var(--na-border)] pb-3">
              <h3 id="checkout-modal-title" className="text-base font-bold text-[var(--na-text)]">
                {isAr ? `تأكيد الاشتراك — ${checkoutPlan.name}` : `Confirm Subscription — ${checkoutPlan.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-[var(--na-muted)] hover:text-[var(--na-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCheckout} className="mt-4 space-y-4">
              <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--na-muted)]">{isAr ? 'الباقة' : 'Plan'}</span>
                  <span className="font-bold text-[var(--na-text)]">{checkoutPlan.name}</span>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[var(--na-muted)]">{isAr ? 'الفترة' : 'Interval'}</span>
                  <span className="font-semibold text-[var(--na-text)]">{interval}</span>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-[var(--na-border)] pt-2">
                  <span className="text-[var(--na-muted)]">{isAr ? 'الإجمالي' : 'Total'}</span>
                  <span className="text-lg font-extrabold text-[var(--na-gold)]">
                    {formatPlanPrice(
                      checkoutPlan.code,
                      interval === 'ANNUAL' ? checkoutPlan.annualPriceCents : checkoutPlan.monthlyPriceCents,
                      currency,
                      interval
                    )}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-400">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isAr
                    ? 'وضع العرض التجريبي (Sandbox): سيتم تفعيل الباقة فوراً بدون خصم أي مبالغ حقيقية. جاهز للربط مع Paymob أو Stripe.'
                    : 'Sandbox Preview: Plan activates immediately with no real charge. Ready for Paymob or Stripe integration.'}
                </span>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setCheckoutPlan(null)}
                  className="flex-1 rounded-xl border border-[var(--na-border)] px-4 py-2.5 text-xs font-semibold text-[var(--na-text)]"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={processing}
                  className="na-btn-gold inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {processing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  <span>{isAr ? 'تأكيد وتفعيل' : 'Confirm & Activate'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

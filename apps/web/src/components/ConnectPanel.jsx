import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Webhook,
  X
} from 'lucide-react';
import { api } from '../lib/api.js';

const PROVIDERS = [
  { value: 'shopify', labelEn: 'Shopify', labelAr: 'شوبيفاي (Shopify)' },
  { value: 'woocommerce', labelEn: 'WooCommerce', labelAr: 'ووكومرس (WooCommerce)' },
  { value: 'salla', labelEn: 'Salla', labelAr: 'سلة (Salla)' },
  { value: 'zid', labelEn: 'Zid', labelAr: 'زد (Zid)' },
  { value: 'biometric', labelEn: 'Biometric / Fingerprint', labelAr: 'جهاز البصمة (Biometric)' },
  { value: 'custom', labelEn: 'Custom Webhook', labelAr: 'ويب هوك مخصص' }
];

function getProviderLabel(provider, isAr) {
  const found = PROVIDERS.find((p) => p.value === provider);
  if (!found) return provider || 'custom';
  return isAr ? found.labelAr : found.labelEn;
}

function formatDate(value, isAr) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(isAr ? 'ar-SA' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

function buildFullIngestUrl(ingestPath) {
  if (!ingestPath) return '';
  if (/^https?:\/\//i.test(ingestPath)) return ingestPath;
  const base = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5050/api/v1';
  if (/^https?:\/\//i.test(base)) {
    return new URL(ingestPath.startsWith('/') ? ingestPath : `/${ingestPath}`, base).toString();
  }
  if (typeof window !== 'undefined') {
    return new URL(ingestPath.startsWith('/') ? ingestPath : `/${ingestPath}`, window.location.origin).toString();
  }
  return ingestPath;
}

function getStatusBadgeClass(status) {
  switch (status) {
    case 'processed':
      return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
    case 'failed':
      return 'bg-rose-500/15 text-rose-500 border-rose-500/30';
    case 'received':
      return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
    case 'ignored':
    default:
      return 'bg-slate-500/15 text-[var(--na-muted)] border-[var(--na-border-subtle)]';
  }
}

function getStatusLabel(status, isAr) {
  const labels = {
    processed: isAr ? 'تمت المعالجة' : 'processed',
    failed: isAr ? 'فشل' : 'failed',
    received: isAr ? 'مستلم' : 'received',
    ignored: isAr ? 'تم تجاهله' : 'ignored'
  };
  return labels[status] || status || '—';
}

export function ConnectPanel({ tenantCtx, ctx, lang = 'en' }) {
  const activeCtx = tenantCtx || ctx;
  const isAr = lang === 'ar';

  const [connections, setConnections] = useState([]);
  const [events, setEvents] = useState([]);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [branches, setBranches] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create Connection form
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('shopify');
  const [targetBranchId, setTargetBranchId] = useState('');

  // Newly created secret banner & in-memory secret store for immediate test webhooks
  const [createdBanner, setCreatedBanner] = useState(null);
  const [secretsByConnectionId, setSecretsByConnectionId] = useState({});
  const [copiedKey, setCopiedKey] = useState('');

  const loadData = useCallback(async () => {
    if (!activeCtx) return;
    setLoading(true);
    setError('');

    const [connRes, eventsRes, branchesRes, productsRes, attendanceRes] = await Promise.allSettled([
      api.getConnectConnections(activeCtx),
      api.getConnectEvents(activeCtx, { limit: 50 }),
      api.getBranches(activeCtx),
      api.listProducts(activeCtx),
      api.listAttendance(activeCtx)
    ]);

    setConnections(connRes.status === 'fulfilled' ? connRes.value || [] : []);
    setEvents(eventsRes.status === 'fulfilled' ? eventsRes.value || [] : []);
    setBranches(branchesRes.status === 'fulfilled' ? branchesRes.value || [] : []);
    setProducts(productsRes.status === 'fulfilled' ? productsRes.value || [] : []);
    setAttendanceLogs(attendanceRes.status === 'fulfilled' ? attendanceRes.value || [] : []);

    const firstFailed = [connRes, eventsRes, branchesRes].find((r) => r.status === 'rejected');
    if (firstFailed) {
      setError(
        firstFailed.reason?.message ||
          (isAr ? 'تعذر تحميل بيانات الربط والويب هوك.' : 'Failed to load Connect integrations.')
      );
    }

    setLoading(false);
  }, [activeCtx, isAr]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCopy(text, key) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? '' : prev));
      }, 2000);
    } catch {
      setError(isAr ? 'تعذر النسخ إلى الحافظة.' : 'Could not copy to clipboard.');
    }
  }

  async function handleCreateConnection(e) {
    e.preventDefault();
    if (!activeCtx) return;
    setSubmitting(true);
    setError('');
    setNotice('');

    try {
      const payload = {
        name: name.trim(),
        provider,
        ...(targetBranchId ? { targetBranchId } : {})
      };
      const created = await api.createConnectConnection(activeCtx, payload);
      const secret = created?.signing_secret || created?.signingSecret || '';
      const ingestPath = created?.ingest_path || created?.ingestPath || '';

      if (created?.id && secret) {
        setSecretsByConnectionId((prev) => ({ ...prev, [created.id]: secret }));
      }

      setCreatedBanner({
        id: created?.id,
        name: created?.name || name.trim(),
        provider: created?.provider || provider,
        signingSecret: secret,
        ingestPath,
        ingestUrl: buildFullIngestUrl(ingestPath)
      });

      setName('');
      setTargetBranchId('');
      setNotice(
        isAr
          ? 'تم إنشاء الاتصال بنجاح. احفظ مفتاح التوقيع الآن.'
          : 'Connection created. Save your signing secret now.'
      );
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر إنشاء الاتصال.' : 'Could not create connection.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleConnection(conn) {
    if (!activeCtx) return;
    const currentlyActive = conn.is_active ?? conn.isActive ?? true;
    setBusyId(`toggle:${conn.id}`);
    setError('');
    setNotice('');
    try {
      await api.toggleConnectConnection(activeCtx, conn.id, { isActive: !currentlyActive });
      setNotice(
        !currentlyActive
          ? isAr
            ? 'تم تفعيل الاتصال.'
            : 'Connection resumed.'
          : isAr
            ? 'تم إيقاف الاتصال مؤقتاً.'
            : 'Connection paused.'
      );
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر تحديث حالة الاتصال.' : 'Could not update connection status.'));
    } finally {
      setBusyId('');
    }
  }

  async function handleDeleteConnection(conn) {
    if (!activeCtx) return;
    setBusyId(`delete:${conn.id}`);
    setError('');
    setNotice('');
    try {
      await api.deleteConnectConnection(activeCtx, conn.id);
      setSecretsByConnectionId((prev) => {
        const next = { ...prev };
        delete next[conn.id];
        return next;
      });
      if (createdBanner?.id === conn.id) {
        setCreatedBanner(null);
      }
      setNotice(isAr ? 'تم حذف الاتصال.' : 'Connection deleted.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر حذف الاتصال.' : 'Could not delete connection.'));
    } finally {
      setBusyId('');
    }
  }

  async function handleSendTestWebhook(conn, eventType = 'order.created') {
    const ingestPath = conn.ingest_path || conn.ingestPath || '';
    let secret = secretsByConnectionId[conn.id];

    if (!secret) {
      const prompted = window.prompt(
        isAr
          ? 'أدخل مفتاح التوقيع (whsec_...) لهذا الاتصال لإرسال حدث تجريبي:'
          : 'Enter the signing secret (whsec_...) for this connection to sign the test webhook:'
      );
      if (!prompted || !prompted.trim()) return;
      secret = prompted.trim();
      setSecretsByConnectionId((prev) => ({ ...prev, [conn.id]: secret }));
    }

    setBusyId(`test:${conn.id}`);
    setError('');
    setNotice('');

    try {
      const sampleProduct = products[0];
      const connBranchId = conn.target_branch_id || conn.targetBranchId || branches[0]?.id;
      const payload =
        eventType === 'ping'
          ? {
              eventType: 'ping',
              source: conn.provider || 'custom',
              timestamp: new Date().toISOString()
            }
          : eventType === 'attendance.check_in'
            ? {
                eventType: 'attendance.check_in',
                externalEventId: `test_fp_${Date.now()}`,
                employeeName: 'Ahmed ElDamarany',
                deviceUserId: 'FP-101',
                ...(connBranchId ? { branchId: connBranchId } : {})
              }
            : {
                eventType: 'order.created',
                externalEventId: `test_ord_${Date.now()}`,
                sku: sampleProduct?.sku || 'NA-TEST-001',
                quantity: 1,
                unitPrice: Number(sampleProduct?.unitPrice ?? sampleProduct?.unit_price ?? 120),
                ...(connBranchId ? { branchId: connBranchId } : {})
              };

      await api.sendSignedTestWebhook(ingestPath, secret, payload);
      setNotice(
        eventType === 'ping'
          ? isAr
            ? 'تم إرسال حدث اختبار (ping) وتوقيعه بنجاح.'
            : 'Signed test ping webhook delivered.'
          : eventType === 'attendance.check_in'
            ? isAr
              ? 'تم تسجيل بصمة حضور تجريبية (attendance.check_in) بنجاح.'
              : 'Signed biometric check-in (attendance.check_in) recorded.'
            : isAr
              ? 'تم إرسال طلب تجريبي موقع (order.created) بنجاح.'
              : 'Signed test order (order.created) webhook delivered.'
      );
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'فشل إرسال الحدث التجريبي.' : 'Failed to send test webhook.'));
      await loadData();
    } finally {
      setBusyId('');
    }
  }

  async function handleReplayEvent(ev) {
    if (!activeCtx) return;
    setBusyId(`replay:${ev.id}`);
    setError('');
    setNotice('');
    try {
      await api.replayConnectEvent(activeCtx, ev.id);
      setNotice(isAr ? 'تمت إعادة تشغيل الحدث بنجاح.' : 'Webhook event replayed.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر إعادة تشغيل الحدث.' : 'Could not replay event.'));
    } finally {
      setBusyId('');
    }
  }

  function resolveBranchName(conn) {
    if (conn.target_branch_name || conn.targetBranchName) {
      return conn.target_branch_name || conn.targetBranchName;
    }
    const bId = conn.target_branch_id || conn.targetBranchId;
    if (!bId) return null;
    const found = branches.find((b) => b.id === bId);
    return found ? `${found.name} (${found.code})` : bId;
  }

  return (
    <section aria-labelledby="connect-heading" className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="connect-heading" className="flex items-center gap-2 text-xl font-bold text-[var(--na-text)]">
            <Webhook className="h-5 w-5 text-[var(--na-gold)]" aria-hidden="true" />
            <span>{isAr ? 'الربط والتكامل والويب هوك' : 'Connect — Webhooks & External Sync'}</span>
          </h2>
          <p className="text-sm text-[var(--na-muted)]">
            {isAr
              ? 'اربط متاجرك الخارجية (شوبيفاي، سلة، زد، ووكومرس) لاستقبال الطلبات وتحديث المخزون لحظياً.'
              : 'Connect external storefronts (Shopify, Salla, Zid, WooCommerce) to ingest signed webhooks and sync sales & stock.'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[var(--na-gold)] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-500">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      {/* Newly Created Connection Secret Highlight Banner */}
      {createdBanner && (
        <div
          role="region"
          aria-label={isAr ? 'بيانات الاتصال الجديدة' : 'New connection credentials'}
          className="rounded-2xl border border-[var(--na-gold)]/60 bg-[var(--na-gold)]/10 p-5 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[var(--na-gold)] shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-bold text-[var(--na-text)]">
                  {isAr
                    ? `تم إنشاء "${createdBanner.name}" — احفظ مفتاح التوقيع الآن`
                    : `"${createdBanner.name}" Created — Save Your Signing Secret`}
                </h3>
                <p className="text-xs text-[var(--na-muted)]">
                  {isAr
                    ? 'يظهر مفتاح التوقيع الكامل مرة واحدة فقط. يمكنك الآن إرسال طلب تجريبي مباشرة.'
                    : 'The full signing secret is only shown once. You can immediately use "Send Test Order" below.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCreatedBanner(null)}
              aria-label={isAr ? 'إغلاق التنبيه' : 'Dismiss banner'}
              className="rounded-lg p-1 text-[var(--na-muted)] transition hover:bg-[var(--na-surface-elevated)] hover:text-[var(--na-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wider text-[var(--na-gold)] uppercase">
                  {isAr ? 'مفتاح التوقيع (Signing Secret)' : 'Signing Secret'}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(createdBanner.signingSecret, 'banner-secret')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--na-text)] hover:border-[var(--na-gold)]"
                >
                  {copiedKey === 'banner-secret' ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3 text-[var(--na-gold)]" />
                  )}
                  <span>{copiedKey === 'banner-secret' ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
                </button>
              </div>
              <p className="mt-1.5 break-all font-mono text-xs text-[var(--na-text)]" dir="ltr">
                {createdBanner.signingSecret}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wider text-[var(--na-gold)] uppercase">
                  {isAr ? 'مسار الاستقبال (Ingest Path)' : 'Ingest Path / URL'}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(createdBanner.ingestUrl || createdBanner.ingestPath, 'banner-ingest')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--na-text)] hover:border-[var(--na-gold)]"
                >
                  {copiedKey === 'banner-ingest' ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3 text-[var(--na-gold)]" />
                  )}
                  <span>{copiedKey === 'banner-ingest' ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy URL'}</span>
                </button>
              </div>
              <p className="mt-1.5 break-all font-mono text-xs text-[var(--na-text)]" dir="ltr">
                {createdBanner.ingestPath}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Create Connection Form */}
      <form onSubmit={handleCreateConnection} className="na-glass-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center gap-2">
          <Plus className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--na-text)]">
            {isAr ? 'إنشاء اتصال ويب هوك جديد' : 'Create Webhook Connection'}
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isAr ? 'اسم الاتصال (مثال: متجر شوبيفاي الرياض)' : 'Connection name (e.g. Riyadh Shopify)'}
            aria-label={isAr ? 'اسم الاتصال' : 'Connection name'}
            className="na-input rounded-xl px-3 py-2 text-sm md:col-span-2"
          />

          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            aria-label={isAr ? 'المزود' : 'Provider'}
            className="na-input rounded-xl px-3 py-2 text-sm"
          >
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                {isAr ? p.labelAr : p.labelEn}
              </option>
            ))}
          </select>

          <select
            value={targetBranchId}
            onChange={(e) => setTargetBranchId(e.target.value)}
            aria-label={isAr ? 'الفرع الافتراضي (اختياري)' : 'Default branch (optional)'}
            className="na-input rounded-xl px-3 py-2 text-sm"
          >
            <option value="" className="bg-[var(--na-surface)] text-[var(--na-muted)]">
              {isAr ? 'بدون فرع افتراضي' : 'No default branch'}
            </option>
            {branches.map((b) => (
              <option key={b.id} value={b.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                {b.name} ({b.code})
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-end">
          <motion.button
            type="submit"
            disabled={submitting || !name.trim()}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            className="na-btn-gold inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>{isAr ? 'إنشاء الاتصال' : 'Create Connection'}</span>
          </motion.button>
        </div>
      </form>

      {/* Connections List */}
      <div className="na-glass-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--na-text)]">
            {isAr ? `الاتصالات النشطة (${connections.length})` : `Connections (${connections.length})`}
          </h3>
          <span className="text-xs text-[var(--na-muted)]">
            {isAr ? 'توقيع HMAC-SHA256 مطلوب لجميع الأحداث الواردة' : 'HMAC-SHA256 signature verified on ingest'}
          </span>
        </div>

        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-[var(--na-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" />
            <span>{isAr ? 'جاري تحميل الاتصالات...' : 'Loading connections...'}</span>
          </div>
        ) : connections.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--na-muted)]">
            {isAr
              ? 'لا توجد اتصالات ويب هوك بعد. أنشئ اتصالاً أعلاه للبدء.'
              : 'No webhook connections yet. Create one above to start ingesting events.'}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {connections.map((conn) => {
              const isActive = conn.is_active ?? conn.isActive ?? true;
              const ingestPath = conn.ingest_path || conn.ingestPath || '';
              const ingestUrl = buildFullIngestUrl(ingestPath);
              const branchLabel = resolveBranchName(conn);
              const maskedSecret = conn.signing_secret || conn.signingSecret || '••••';
              const lastEventAt = conn.last_event_at || conn.lastEventAt;
              const isToggling = busyId === `toggle:${conn.id}`;
              const isDeleting = busyId === `delete:${conn.id}`;
              const isTesting = busyId === `test:${conn.id}`;

              return (
                <div
                  key={conn.id}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface-subtle)] p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[var(--na-text)]">{conn.name}</span>
                      <span className="rounded-full border border-[var(--na-gold)]/40 bg-[var(--na-gold)]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--na-gold)]">
                        {getProviderLabel(conn.provider, isAr)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          isActive
                            ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-500'
                            : 'border-amber-500/30 bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {isActive ? (isAr ? 'نشط' : 'Active') : isAr ? 'متوقف مؤقتاً' : 'Paused'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--na-muted)]">
                      {branchLabel && (
                        <span>
                          {isAr ? 'الفرع الافتراضي:' : 'Default branch:'}{' '}
                          <strong className="font-medium text-[var(--na-text)]">{branchLabel}</strong>
                        </span>
                      )}
                      <span>
                        {isAr ? 'المفتاح:' : 'Secret:'}{' '}
                        <code className="font-mono text-[var(--na-text)]" dir="ltr">
                          {maskedSecret}
                        </code>
                      </span>
                      <span>
                        {isAr ? 'آخر حدث:' : 'Last event:'} {formatDate(lastEventAt, isAr)}
                      </span>
                    </div>

                    {ingestPath && (
                      <p className="truncate font-mono text-[11px] text-[var(--na-muted)]" dir="ltr">
                        {ingestPath}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(ingestUrl || ingestPath, `url:${conn.id}`)}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
                    >
                      {copiedKey === `url:${conn.id}` ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[var(--na-gold)]" />
                      )}
                      <span>{copiedKey === `url:${conn.id}` ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy Ingest URL'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isTesting || !isActive}
                      onClick={() =>
                        handleSendTestWebhook(
                          conn,
                          conn.provider === 'biometric' ? 'attendance.check_in' : 'order.created'
                        )
                      }
                      title={
                        !isActive
                          ? isAr
                            ? 'قم بتفعيل الاتصال أولاً'
                            : 'Resume connection first'
                          : undefined
                      }
                      className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--na-gold)]/50 bg-[var(--na-gold)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--na-gold)] transition hover:bg-[var(--na-gold)]/20 disabled:opacity-50"
                    >
                      {isTesting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : conn.provider === 'biometric' ? (
                        <Fingerprint className="h-3.5 w-3.5" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {conn.provider === 'biometric'
                          ? isAr
                            ? 'تسجيل بصمة حضور'
                            : 'Simulate Check-In'
                          : isAr
                            ? 'إرسال طلب تجريبي'
                            : 'Send Test Order'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isTesting || !isActive}
                      onClick={() => handleSendTestWebhook(conn, 'ping')}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-50"
                    >
                      <span>{isAr ? 'اختبار Ping' : 'Ping'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => handleToggleConnection(conn)}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-50"
                    >
                      {isToggling ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isActive ? (
                        <Pause className="h-3.5 w-3.5 text-amber-500" />
                      ) : (
                        <Play className="h-3.5 w-3.5 text-emerald-500" />
                      )}
                      <span>{isActive ? (isAr ? 'إيقاف' : 'Pause') : isAr ? 'استئناف' : 'Resume'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleDeleteConnection(conn)}
                      aria-label={isAr ? `حذف ${conn.name}` : `Delete ${conn.name}`}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-500 transition hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      {isDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      <span>{isAr ? 'حذف' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Webhook Events Table */}
      <div className="na-glass-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--na-text)]">
            {isAr ? `سجل أحداث الويب هوك (${events.length})` : `Webhook Events (${events.length})`}
          </h3>
          <span className="text-xs text-[var(--na-muted)]">
            {isAr ? 'أحدث 50 حدثاً مستلماً' : 'Latest 50 ingested events'}
          </span>
        </div>

        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-[var(--na-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" />
            <span>{isAr ? 'جاري تحميل الأحداث...' : 'Loading events...'}</span>
          </div>
        ) : events.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--na-muted)]">
            {isAr
              ? 'لم يتم استلام أي أحداث ويب هوك بعد. جرب إرسال طلب تجريبي من أحد الاتصالات أعلاه.'
              : 'No webhook events received yet. Try sending a test webhook from a connection above.'}
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-start text-sm">
              <thead>
                <tr className="border-b border-[var(--na-border)] text-xs font-semibold text-[var(--na-muted)] uppercase">
                  <th className="py-2.5 pe-4 text-start">{isAr ? 'الوقت' : 'Time'}</th>
                  <th className="py-2.5 pe-4 text-start">{isAr ? 'المزود' : 'Provider'}</th>
                  <th className="py-2.5 pe-4 text-start">{isAr ? 'نوع الحدث' : 'Event Type'}</th>
                  <th className="py-2.5 pe-4 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5 pe-4 text-start">{isAr ? 'التوقيع' : 'Signature'}</th>
                  <th className="py-2.5 text-end">{isAr ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--na-border-subtle)]">
                {events.map((ev) => {
                  const eventTime = ev.received_at || ev.receivedAt || ev.created_at || ev.createdAt;
                  const eventType = ev.event_type || ev.eventType || 'unknown';
                  const sigValid = ev.signature_valid ?? ev.signatureValid ?? true;
                  const status = ev.status || 'received';
                  const canReplay = status === 'failed' || status === 'received';
                  const isReplaying = busyId === `replay:${ev.id}`;
                  const summary = ev.result_summary || ev.resultSummary || ev.error_message || ev.errorMessage;

                  return (
                    <tr key={ev.id} className="transition hover:bg-[var(--na-surface-subtle)]">
                      <td className="py-3 pe-4 text-xs text-[var(--na-muted)] whitespace-nowrap">
                        {formatDate(eventTime, isAr)}
                      </td>
                      <td className="py-3 pe-4">
                        <span className="rounded-full border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--na-text)]">
                          {getProviderLabel(ev.provider, isAr)}
                        </span>
                      </td>
                      <td className="py-3 pe-4">
                        <div className="font-mono text-xs font-semibold text-[var(--na-text)]" dir="ltr">
                          {eventType}
                        </div>
                        {summary && (
                          <p className="mt-0.5 max-w-xs truncate text-[11px] text-[var(--na-muted)]" title={String(summary)}>
                            {typeof summary === 'string' ? summary : JSON.stringify(summary)}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pe-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                            status
                          )}`}
                        >
                          {getStatusLabel(status, isAr)}
                        </span>
                      </td>
                      <td className="py-3 pe-4">
                        {sigValid ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500">
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{isAr ? 'صالح' : 'Valid'}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-500">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{isAr ? 'غير صالح' : 'Invalid'}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-end">
                        {canReplay ? (
                          <button
                            type="button"
                            disabled={isReplaying}
                            onClick={() => handleReplayEvent(ev)}
                            className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--na-gold)]/50 bg-[var(--na-gold)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--na-gold)] transition hover:bg-[var(--na-gold)]/20 disabled:opacity-50"
                          >
                            {isReplaying ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            <span>{isAr ? 'إعادة تشغيل' : 'Replay'}</span>
                          </button>
                        ) : (
                          <span className="text-xs text-[var(--na-muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Live Branch Biometric Attendance Feed */}
      <div className="na-glass-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? `سجل بصمة حضور الفروع (${attendanceLogs.length})` : `Branch Biometric Attendance (${attendanceLogs.length})`}
            </h3>
          </div>
          <span className="text-xs text-[var(--na-muted)]">
            {isAr ? 'مرتبط بأجهزة البصمة عبر Webhook' : 'Synced from branch biometric terminals'}
          </span>
        </div>

        {attendanceLogs.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--na-muted)]">
            {isAr
              ? 'لا توجد حركات بصمة مسجلة بعد. أنشئ اتصال Biometric واضغط تسجيل بصمة حضور.'
              : 'No biometric punches recorded yet. Create a Biometric connection and click Simulate Check-In.'}
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {attendanceLogs.slice(0, 9).map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface-subtle)] p-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--na-text)]">{log.employeeName}</p>
                  <p className="truncate text-[11px] text-[var(--na-muted)]">
                    {log.branchName ? `${log.branchName} (${log.branchCode})` : isAr ? 'فرع غير محدد' : 'Unassigned'} •{' '}
                    {log.deviceUserId || 'FP'}
                  </p>
                </div>
                <div className="shrink-0 text-end">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      log.eventType === 'CHECK_OUT'
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-emerald-500/15 text-emerald-500'
                    }`}
                  >
                    {log.eventType}
                  </span>
                  <p className="mt-1 text-[10px] text-[var(--na-muted)]">{formatDate(log.recordedAt, isAr)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

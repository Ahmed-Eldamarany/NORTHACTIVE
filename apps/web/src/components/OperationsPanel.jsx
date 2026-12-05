import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  Eye,
  Layers,
  Loader2,
  MapPin,
  Package,
  Plus,
  ShoppingBag,
  Webhook,
  X
} from 'lucide-react';
import { api } from '../lib/api.js';

export function OperationsPanel({ ctx, lang = 'en', onWorkspaceCreated }) {
  const isAr = lang === 'ar';
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [branchDetails, setBranchDetails] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [wsName, setWsName] = useState('');
  const [wsSlug, setWsSlug] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBranches = useCallback(async () => {
    try {
      const data = await api.listBranches(ctx);
      setBranches(data || []);
    } catch (err) {
      setError(err.message || 'Failed to load branches');
    }
  }, [ctx]);

  useEffect(() => {
    loadBranches();
    setSelectedBranch(null);
    setBranchDetails(null);
  }, [loadBranches]);

  async function handleOpenBranch(branch) {
    if (selectedBranch?.id === branch.id) {
      setSelectedBranch(null);
      setBranchDetails(null);
      return;
    }
    setSelectedBranch(branch);
    setLoadingDetails(true);
    setError('');
    try {
      const [inventoryList, salesList, transfersList, connectionsList] = await Promise.all([
        api.listInventory(ctx).catch(() => []),
        api.listSales(ctx).catch(() => []),
        api.listTransfers(ctx).catch(() => []),
        api.getConnectConnections(ctx).catch(() => [])
      ]);

      const branchInventory = (inventoryList || []).filter((item) => item.branchId === branch.id);
      const branchSales = (salesList || []).filter((sale) => sale.branchId === branch.id);
      const branchTransfers = (transfersList || []).filter(
        (tr) => tr.fromBranchId === branch.id || tr.toBranchId === branch.id
      );
      const branchConnections = (connectionsList || []).filter(
        (conn) => (conn.target_branch_id || conn.targetBranchId) === branch.id
      );

      setBranchDetails({
        inventory: branchInventory,
        sales: branchSales,
        transfers: branchTransfers,
        connections: branchConnections
      });
    } catch (err) {
      setError(err.message || 'Could not load branch details');
    } finally {
      setLoadingDetails(false);
    }
  }

  async function handleCreateBranch(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      await api.createBranch(ctx, {
        name: name.trim(),
        code: code.trim(),
        city: city.trim() || undefined,
        linkToWorkspace: true
      });
      setName('');
      setCode('');
      setCity('');
      setNotice(isAr ? 'تمت إضافة الفرع وربطه بمساحة العمل بنجاح.' : 'Branch created and linked to workspace.');
      await loadBranches();
    } catch (err) {
      setError(err.message || 'Could not create branch');
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleStatus(branch) {
    const nextStatus = branch.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setError('');
    try {
      await api.updateBranch(ctx, branch.id, { status: nextStatus });
      await loadBranches();
    } catch (err) {
      setError(err.message || 'Could not update branch');
    }
  }

  async function handleCreateWorkspace(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const ws = await api.createWorkspace(ctx, {
        name: wsName.trim(),
        slug: wsSlug.trim().toLowerCase()
      });
      setWsName('');
      setWsSlug('');
      setNotice(isAr ? `تم إنشاء مساحة العمل "${ws.name}"` : `Workspace "${ws.name}" created.`);
      if (onWorkspaceCreated) onWorkspaceCreated(ws);
    } catch (err) {
      setError(err.message || 'Could not create workspace');
    }
  }

  return (
    <section aria-labelledby="ops-heading" className="space-y-6">
      <div>
        <h2 id="ops-heading" className="text-xl font-bold text-[var(--na-text)]">
          {isAr ? 'إدارة الفروع ومساحات العمل' : 'Multi-Branch & Workspace Operations'}
        </h2>
        <p className="text-sm text-[var(--na-muted)]">
          {isAr
            ? 'تحكم في الفروع ومراكز التشغيل المرتبطة بمساحة العمل الحالية.'
            : 'Manage operational branches and workspaces isolated by PostgreSQL RLS.'}
        </p>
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Create Branch Form */}
        <form onSubmit={handleCreateBranch} className="na-glass-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'إضافة فرع جديد' : 'Add Operational Branch'}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isAr ? 'اسم الفرع' : 'Branch Name'}
              aria-label="Branch name"
              className="na-input rounded-xl px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="RUH-01"
              aria-label="Branch code"
              className="na-input rounded-xl px-3 py-2 text-sm uppercase"
            />
          </div>
          <div className="flex gap-3">
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={isAr ? 'المدينة (اختياري)' : 'City (optional)'}
              aria-label="Branch city"
              className="na-input flex-1 rounded-xl px-3 py-2 text-sm"
            />
            <motion.button
              type="submit"
              disabled={loading}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              className="na-btn-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>{isAr ? 'إضافة فرع' : 'Add Branch'}</span>
            </motion.button>
          </div>
        </form>

        {/* Create Workspace Form */}
        <form onSubmit={handleCreateWorkspace} className="na-glass-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'إنشاء مساحة عمل جديدة' : 'Create Workspace'}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder={isAr ? 'اسم مساحة العمل' : 'Workspace Name'}
              aria-label="Workspace name"
              className="na-input rounded-xl px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={wsSlug}
              onChange={(e) => setWsSlug(e.target.value)}
              placeholder="jeddah-ops"
              aria-label="Workspace slug"
              className="na-input rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <motion.button
            type="submit"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            className="na-btn-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold"
          >
            <Plus className="h-4 w-4" />
            <span>{isAr ? 'إنشاء مساحة العمل' : 'Create Workspace'}</span>
          </motion.button>
        </form>
      </div>

      {/* Branches Grid */}
      <div className="na-glass-card rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-[var(--na-text)]">
          {isAr ? `الفروع (${branches.length})` : `Organization Branches (${branches.length})`}
        </h3>
        {branches.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--na-muted)]">
            {isAr ? 'لا توجد فروع مسجلة بعد.' : 'No branches registered yet.'}
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {branches.map((br) => {
              const isSelected = selectedBranch?.id === br.id;
              return (
                <div
                  key={br.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                    isSelected
                      ? 'border-[var(--na-gold)] bg-[var(--na-surface)] ring-1 ring-[var(--na-gold)]/40'
                      : 'border-[var(--na-border)] bg-[var(--na-surface-subtle)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenBranch(br)}
                        className="text-start font-semibold text-[var(--na-text)] hover:text-[var(--na-gold)]"
                      >
                        {br.name}
                      </button>
                      <span className="rounded bg-[#E2B055]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--na-gold)]">
                        {br.code}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[var(--na-muted)]">
                      <MapPin className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                      <span>{br.city || (isAr ? 'غير محدد' : 'No city')}</span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--na-border-subtle)] pt-3 text-xs">
                    <span
                      className={
                        br.status === 'ACTIVE' ? 'font-semibold text-emerald-500' : 'text-[var(--na-muted)]'
                      }
                    >
                      {br.status}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenBranch(br)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--na-gold)]/50 bg-[#E2B055]/15 px-2.5 py-1 font-semibold text-[var(--na-gold)] transition hover:bg-[#E2B055]/25"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {isSelected
                            ? isAr
                              ? 'إغلاق'
                              : 'Close'
                            : isAr
                              ? 'دخول الفرع'
                              : 'Open Branch'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(br)}
                        className="rounded-lg border border-[var(--na-border)] px-2.5 py-1 font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
                      >
                        {br.status === 'ACTIVE' ? (isAr ? 'تعطيل' : 'Deactivate') : isAr ? 'تفعيل' : 'Activate'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Branch Manager Overview */}
      {selectedBranch && (
        <div className="na-glass-card space-y-5 rounded-2xl border-[var(--na-gold)]/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--na-border)] pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[var(--na-text)]">
                  {isAr ? `لوحة إدارة فرع: ${selectedBranch.name}` : `Branch Manager Console — ${selectedBranch.name}`}
                </h3>
                <span className="rounded bg-[#E2B055]/15 px-2 py-0.5 text-xs font-bold text-[var(--na-gold)]">
                  {selectedBranch.code}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--na-muted)]">
                {selectedBranch.city || (isAr ? 'فرع تشغيلي' : 'Operational branch')} • {selectedBranch.status}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedBranch(null);
                setBranchDetails(null);
              }}
              aria-label="Close branch overview"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--na-border)] px-2.5 py-1 text-xs font-medium text-[var(--na-muted)] hover:text-[var(--na-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'إغلاق' : 'Close'}</span>
            </button>
          </div>

          {loadingDetails || !branchDetails ? (
            <div className="flex items-center gap-2 text-sm text-[var(--na-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" aria-hidden="true" />
              <span>{isAr ? 'جاري تحميل بيانات الفرع...' : 'Loading branch telemetry...'}</span>
            </div>
          ) : (
            (() => {
              const totalSalesAmount = branchDetails.sales.reduce((s, r) => s + Number(r.totalAmount || 0), 0);
              const totalUnitsSold = branchDetails.sales.reduce((s, r) => s + Number(r.quantity || 0), 0);
              const totalStockUnits = branchDetails.inventory.reduce((s, i) => s + Number(i.quantity || 0), 0);
              const lowStockItems = branchDetails.inventory.filter(
                (i) => Number(i.quantity || 0) <= Number(i.reorderLevel || 0)
              );

              return (
                <>
                  {/* Branch Manager KPIs */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3.5">
                      <div className="flex items-center justify-between text-xs text-[var(--na-muted)]">
                        <span>{isAr ? 'مبيعات الفرع' : 'Branch Sales'}</span>
                        <ShoppingBag className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                      </div>
                      <div className="mt-1.5 text-lg font-bold text-[var(--na-gold)]">
                        {totalSalesAmount.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-[var(--na-muted)]">
                        {branchDetails.sales.length} {isAr ? 'طلب' : 'orders'} • {totalUnitsSold}{' '}
                        {isAr ? 'وحدة' : 'units'}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3.5">
                      <div className="flex items-center justify-between text-xs text-[var(--na-muted)]">
                        <span>{isAr ? 'المخزون بالفرع' : 'Branch Inventory'}</span>
                        <Package className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                      </div>
                      <div className="mt-1.5 text-lg font-bold text-[var(--na-text)]">
                        {branchDetails.inventory.length} {isAr ? 'صنف' : 'SKUs'}
                      </div>
                      <div className="text-[11px] text-[var(--na-muted)]">
                        {totalStockUnits.toLocaleString()} {isAr ? 'قطعة متوفرة' : 'units on hand'}
                      </div>
                    </div>

                    <div
                      className={`rounded-xl border p-3.5 ${
                        lowStockItems.length > 0
                          ? 'border-rose-500/40 bg-rose-500/10'
                          : 'border-[var(--na-border)] bg-[var(--na-surface-subtle)]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-[var(--na-muted)]">
                        <span>{isAr ? 'تنبيهات النواقص' : 'Low-Stock Alerts'}</span>
                        <AlertTriangle
                          className={`h-3.5 w-3.5 ${lowStockItems.length > 0 ? 'text-rose-400' : 'text-[var(--na-gold)]'}`}
                          aria-hidden="true"
                        />
                      </div>
                      <div
                        className={`mt-1.5 text-lg font-bold ${
                          lowStockItems.length > 0 ? 'text-rose-400' : 'text-emerald-500'
                        }`}
                      >
                        {lowStockItems.length}
                      </div>
                      <div className="text-[11px] text-[var(--na-muted)]">
                        {lowStockItems.length > 0
                          ? isAr
                            ? 'أصناف تحتاج إعادة توريد'
                            : 'Items need restock'
                          : isAr
                            ? 'كل الأصناف في الأمان'
                            : 'All stock healthy'}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3.5">
                      <div className="flex items-center justify-between text-xs text-[var(--na-muted)]">
                        <span>{isAr ? 'قنوات الربط والتحويلات' : 'Channels & Transfers'}</span>
                        <Webhook className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                      </div>
                      <div className="mt-1.5 text-lg font-bold text-[var(--na-text)]">
                        {branchDetails.connections.length} {isAr ? 'ربط' : 'Webhooks'}
                      </div>
                      <div className="text-[11px] text-[var(--na-muted)]">
                        {branchDetails.transfers.length} {isAr ? 'تحويل مخزني' : 'stock transfers'}
                      </div>
                    </div>
                  </div>

                  {/* Inventory & Recent Sales Tables */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                      <h4 className="text-xs font-bold tracking-wider text-[var(--na-muted)] uppercase">
                        {isAr ? 'مخزون الفرع' : 'Branch Stock Levels'}
                      </h4>
                      {branchDetails.inventory.length === 0 ? (
                        <p className="mt-3 text-xs text-[var(--na-muted)]">
                          {isAr ? 'لا يوجد مخزون مسجل في هذا الفرع بعد.' : 'No inventory assigned to this branch yet.'}
                        </p>
                      ) : (
                        <div className="mt-2.5 overflow-x-auto">
                          <table className="w-full text-start text-xs">
                            <thead className="border-b border-[var(--na-border)] text-[var(--na-muted)]">
                              <tr>
                                <th className="py-1.5 text-start">{isAr ? 'المنتج' : 'Product'}</th>
                                <th className="py-1.5 text-end">{isAr ? 'الكمية' : 'Qty'}</th>
                                <th className="py-1.5 text-end">{isAr ? 'الحالة' : 'Status'}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--na-border-subtle)]">
                              {branchDetails.inventory.map((inv) => {
                                const isLow = Number(inv.quantity) <= Number(inv.reorderLevel);
                                return (
                                  <tr key={inv.id}>
                                    <td className="py-2 font-medium text-[var(--na-text)]">
                                      {inv.productName} <span className="text-[var(--na-muted)]">({inv.sku})</span>
                                    </td>
                                    <td className="py-2 text-end font-semibold">{inv.quantity}</td>
                                    <td className="py-2 text-end">
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                          isLow
                                            ? 'bg-rose-500/15 text-rose-400'
                                            : 'bg-emerald-500/15 text-emerald-500'
                                        }`}
                                      >
                                        {isLow ? (isAr ? 'منخفض' : 'Low') : isAr ? 'متوفر' : 'OK'}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                      <h4 className="text-xs font-bold tracking-wider text-[var(--na-muted)] uppercase">
                        {isAr ? 'أحدث مبيعات وتحويلات الفرع' : 'Recent Sales & Transfers'}
                      </h4>
                      {branchDetails.sales.length === 0 && branchDetails.transfers.length === 0 ? (
                        <p className="mt-3 text-xs text-[var(--na-muted)]">
                          {isAr ? 'لا توجد مبيعات أو تحويلات لهذا الفرع بعد.' : 'No sales or transfers recorded for this branch yet.'}
                        </p>
                      ) : (
                        <ul className="mt-2.5 space-y-2 text-xs">
                          {branchDetails.sales.slice(0, 5).map((sale) => (
                            <li
                              key={sale.id}
                              className="flex items-center justify-between rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface)] px-3 py-2"
                            >
                              <span className="font-medium text-[var(--na-text)]">
                                {sale.productName} × {sale.quantity}
                              </span>
                              <span className="font-bold text-[var(--na-gold)]">
                                {Number(sale.totalAmount).toLocaleString()}
                              </span>
                            </li>
                          ))}
                          {branchDetails.transfers.slice(0, 3).map((tr) => (
                            <li
                              key={tr.id}
                              className="flex items-center justify-between rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface)] px-3 py-2"
                            >
                              <span className="inline-flex items-center gap-1.5 text-[var(--na-text)]">
                                <ArrowRightLeft className="h-3 w-3 text-[var(--na-gold)]" aria-hidden="true" />
                                {tr.productName} × {tr.quantity}
                              </span>
                              <span className="text-[11px] text-[var(--na-muted)]">
                                {tr.fromBranchId === selectedBranch.id
                                  ? isAr
                                    ? `صادر إلى ${tr.toBranchName}`
                                    : `Out -> ${tr.toBranchName}`
                                  : isAr
                                    ? `وارد من ${tr.fromBranchName}`
                                    : `In <- ${tr.fromBranchName}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </>
              );
            })()
          )}
        </div>
      )}
    </section>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  Layers,
  Loader2,
  MapPin,
  Package,
  Phone,
  Plus,
  Save,
  ShoppingBag,
  UserCheck,
  Users,
  Webhook
} from 'lucide-react';
import { api } from '../lib/api.js';
import { FilePreviewModal } from './FilePreviewModal.jsx';

export function OperationsPanel({ ctx, lang = 'en', onWorkspaceCreated }) {
  const isAr = lang === 'ar';
  const [branches, setBranches] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [branchDetails, setBranchDetails] = useState(null);
  const [branchTab, setBranchTab] = useState('overview');
  const [inspectFile, setInspectFile] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [profileManagerId, setProfileManagerId] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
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
      const [branchData, memberData] = await Promise.all([
        api.listBranches(ctx),
        api.listTeamMembers(ctx).catch(() => [])
      ]);
      setBranches(branchData || []);
      setTeamMembers(memberData || []);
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
    setBranchTab('overview');
    setProfileManagerId(branch.managerMemberId || '');
    setProfilePhone(branch.phone || '');
    setProfileAddress(branch.address || '');
    setLoadingDetails(true);
    setError('');
    try {
      const [inventoryList, salesList, transfersList, connectionsList, filesList, importsList, attendanceList] = await Promise.all([
        api.listInventory(ctx).catch(() => []),
        api.listSales(ctx).catch(() => []),
        api.listTransfers(ctx).catch(() => []),
        api.getConnectConnections(ctx).catch(() => []),
        api.listFiles(ctx).catch(() => []),
        api.listImports(ctx).catch(() => []),
        api.listAttendance(ctx, branch.id).catch(() => [])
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
        connections: branchConnections,
        files: filesList || [],
        imports: importsList || [],
        attendance: attendanceList || []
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

  async function handleSaveBranchProfile(e) {
    e.preventDefault();
    if (!selectedBranch) return;
    setSavingProfile(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updateBranch(ctx, selectedBranch.id, {
        managerMemberId: profileManagerId || null,
        phone: profilePhone.trim() || null,
        address: profileAddress.trim() || null
      });
      setSelectedBranch(updated);
      setNotice(isAr ? 'تم تحديث ملف الفرع والمدير بنجاح.' : 'Branch profile and manager updated.');
      await loadBranches();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر تحديث ملف الفرع.' : 'Could not update branch profile.'));
    } finally {
      setSavingProfile(false);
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

      {!selectedBranch && (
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
      )}

      {/* Branches Grid */}
      {!selectedBranch && (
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
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-[var(--na-muted)]">
                      <UserCheck className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                      <span className="truncate">
                        {br.managerName || br.managerEmail || (isAr ? 'لم يُعيّن مدير' : 'No manager assigned')}
                      </span>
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
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--na-gold)]/50 bg-[#E2B055]/15 px-2.5 py-1 font-semibold text-[var(--na-gold)] transition hover:bg-[#E2B055]/25"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        <span>{isAr ? 'ملف الفرع' : 'Open Branch'}</span>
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
      )}

      {/* Dedicated Full-Page Branch Profile */}
      {selectedBranch && (
        <div className="na-glass-card space-y-5 rounded-2xl border-[var(--na-gold)]/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--na-border)] pb-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedBranch(null);
                  setBranchDetails(null);
                }}
                aria-label={isAr ? 'العودة لكل الفروع' : 'Back to branches'}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
              >
                <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                <span>{isAr ? 'كل الفروع' : 'All Branches'}</span>
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Building2 className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
                  <h3 className="text-base font-bold text-[var(--na-text)]">
                    {selectedBranch.name}
                  </h3>
                  <span className="rounded bg-[#E2B055]/15 px-2 py-0.5 text-xs font-bold text-[var(--na-gold)]">
                    {selectedBranch.code}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      selectedBranch.status === 'ACTIVE'
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-zinc-500/15 text-[var(--na-muted)]'
                    }`}
                  >
                    {selectedBranch.status}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--na-muted)]">
                  {selectedBranch.city || (isAr ? 'فرع تشغيلي' : 'Operational branch')}
                  {' • '}
                  {selectedBranch.managerName || selectedBranch.managerEmail || (isAr ? 'بدون مدير معين' : 'No manager assigned')}
                  {selectedBranch.phone ? ` • ${selectedBranch.phone}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await handleToggleStatus(selectedBranch);
                setSelectedBranch((prev) =>
                  prev ? { ...prev, status: prev.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } : null
                );
              }}
              className="cursor-pointer rounded-xl border border-[var(--na-border)] px-3 py-1.5 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
            >
              {selectedBranch.status === 'ACTIVE' ? (isAr ? 'تعطيل الفرع' : 'Deactivate') : isAr ? 'تفعيل الفرع' : 'Activate'}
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
              const branchStaff = teamMembers.filter((m) => m.branchId === selectedBranch.id);
              const hqOversight = teamMembers.filter(
                (m) => !m.branchId && (m.roleSlug === 'owner' || m.roleSlug === 'admin')
              );

              return (
                <>
                  {/* 5 Executive KPI Cards */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3.5">
                      <div className="flex items-center justify-between text-xs text-[var(--na-muted)]">
                        <span>{isAr ? 'موظفو الفرع' : 'Branch Staff'}</span>
                        <Users className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                      </div>
                      <div className="mt-1.5 text-lg font-bold text-[var(--na-text)]">
                        {branchStaff.length}
                      </div>
                      <div className="text-[11px] text-[var(--na-muted)]">
                        {hqOversight.length} {isAr ? 'إشراف إدارة عامة' : 'HQ oversight'}
                      </div>
                    </div>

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
                        <span>{isAr ? 'الملفات والقنوات' : 'Files & Channels'}</span>
                        <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                      </div>
                      <div className="mt-1.5 text-lg font-bold text-[var(--na-text)]">
                        {branchDetails.files.length} {isAr ? 'ملف' : 'Files'}
                      </div>
                      <div className="text-[11px] text-[var(--na-muted)]">
                        {branchDetails.connections.length} {isAr ? 'قناة ربط' : 'webhooks'} • {branchDetails.transfers.length}{' '}
                        {isAr ? 'تحويل' : 'transfers'}
                      </div>
                    </div>
                  </div>

                  {/* Branch Profile Sub-Navigation Tabs */}
                  <div className="flex flex-wrap gap-2 border-b border-[var(--na-border)] pb-3">
                    {[
                      { id: 'overview', label: isAr ? 'نظرة عامة والقيادة' : 'Overview & Leadership' },
                      { id: 'staff', label: isAr ? `الموظفون (${branchStaff.length})` : `Staff (${branchStaff.length})` },
                      { id: 'files', label: isAr ? `الملفات والشيتات (${branchDetails.files.length})` : `Files & Sheets (${branchDetails.files.length})` },
                      { id: 'channels', label: isAr ? `قنوات الربط (${branchDetails.connections.length})` : `Channels (${branchDetails.connections.length})` }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setBranchTab(tab.id)}
                        className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                          branchTab === tab.id
                            ? 'na-btn-gold'
                            : 'border border-[var(--na-border)] bg-[var(--na-surface-subtle)] text-[var(--na-text)] hover:border-[var(--na-gold)]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {branchTab === 'overview' && (
                  <>
                  {/* Branch Profile, Leadership & Staff */}
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <form
                      onSubmit={handleSaveBranchProfile}
                      className="space-y-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--na-gold)] uppercase">
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isAr ? 'ملف الفرع والقيادة' : 'Branch Profile & Leadership'}</span>
                        </h4>
                        <button
                          type="submit"
                          disabled={savingProfile}
                          className="na-btn-gold inline-flex cursor-pointer items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold disabled:opacity-50"
                        >
                          {savingProfile ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                          <span>{isAr ? 'حفظ الملف' : 'Save Profile'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <label className="space-y-1 text-xs">
                          <span className="text-[var(--na-muted)]">{isAr ? 'مدير الفرع' : 'Branch Manager'}</span>
                          <select
                            value={profileManagerId}
                            onChange={(e) => setProfileManagerId(e.target.value)}
                            aria-label={isAr ? 'مدير الفرع' : 'Branch Manager'}
                            className="na-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                          >
                            <option value="" className="bg-[var(--na-surface)] text-[var(--na-text)]">
                              {isAr ? 'غير معين' : 'Unassigned'}
                            </option>
                            {teamMembers.map((m) => {
                              const fullName =
                                [m.firstName, m.lastName].filter(Boolean).join(' ') || m.email;
                              return (
                                <option key={m.id} value={m.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                                  {fullName} ({m.roleSlug})
                                </option>
                              );
                            })}
                          </select>
                        </label>

                        <label className="space-y-1 text-xs">
                          <span className="text-[var(--na-muted)]">{isAr ? 'هاتف الفرع' : 'Branch Phone'}</span>
                          <div className="relative">
                            <Phone className="pointer-events-none absolute top-2 start-2.5 h-3.5 w-3.5 text-[var(--na-muted)]" />
                            <input
                              type="text"
                              value={profilePhone}
                              onChange={(e) => setProfilePhone(e.target.value)}
                              placeholder="+966 5X XXX XXXX"
                              aria-label={isAr ? 'هاتف الفرع' : 'Branch Phone'}
                              className="na-input w-full rounded-lg py-1.5 ps-8 pe-2.5 text-xs"
                            />
                          </div>
                        </label>
                      </div>

                      <label className="block space-y-1 text-xs">
                        <span className="text-[var(--na-muted)]">{isAr ? 'عنوان الفرع' : 'Branch Address'}</span>
                        <input
                          type="text"
                          value={profileAddress}
                          onChange={(e) => setProfileAddress(e.target.value)}
                          placeholder={isAr ? 'الحي، الشارع، رقم المبنى...' : 'Street, district, building...'}
                          aria-label={isAr ? 'عنوان الفرع' : 'Branch Address'}
                          className="na-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </form>

                    <div className="space-y-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--na-gold)] uppercase">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isAr ? `طاقم الفرع (${branchStaff.length})` : `Branch Staff (${branchStaff.length})`}
                        </span>
                      </h4>
                      {branchStaff.length === 0 ? (
                        <p className="text-xs text-[var(--na-muted)]">
                          {isAr
                            ? 'لا يوجد موظفون معينون لهذا الفرع بعد. يمكنك تعيينهم من تبويب الفريق.'
                            : 'No staff assigned directly to this branch yet. Assign members from Team & Audit.'}
                        </p>
                      ) : (
                        <ul className="space-y-2 text-xs">
                          {branchStaff.map((staff) => {
                            const fullName =
                              [staff.firstName, staff.lastName].filter(Boolean).join(' ') || staff.email;
                            return (
                              <li
                                key={staff.id}
                                className="flex items-center justify-between rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface)] px-3 py-2"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[var(--na-text)]">{fullName}</p>
                                  <p className="truncate text-[11px] text-[var(--na-muted)]">{staff.email}</p>
                                </div>
                                <span className="rounded-full bg-[#E2B055]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--na-gold)] uppercase">
                                  {staff.roleSlug}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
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
                  )}

                  {branchTab === 'staff' && (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--na-gold)] uppercase">
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isAr ? `طاقم عمل الفرع (${branchStaff.length})` : `Assigned Branch Staff (${branchStaff.length})`}</span>
                        </h4>
                        {branchStaff.length === 0 ? (
                          <p className="mt-3 text-xs text-[var(--na-muted)]">
                            {isAr
                              ? 'لا يوجد موظفون معينون لهذا الفرع بعد. يمكنك تعيينهم من تبويب الفريق.'
                              : 'No staff assigned directly to this branch yet. Assign members in Team & Audit.'}
                          </p>
                        ) : (
                          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {branchStaff.map((staff) => {
                              const fullName = [staff.firstName, staff.lastName].filter(Boolean).join(' ') || staff.email;
                              const overrideCount =
                                (staff.permissionOverrides?.allow?.length || 0) +
                                (staff.permissionOverrides?.deny?.length || 0);
                              return (
                                <div
                                  key={staff.id}
                                  className="flex items-center justify-between rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface)] p-3 text-xs"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-[var(--na-text)]">{fullName}</p>
                                    <p className="truncate text-[11px] text-[var(--na-muted)]">{staff.email}</p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    {overrideCount > 0 && (
                                      <span className="rounded-full border border-[var(--na-gold)]/40 px-2 py-0.5 text-[10px] font-semibold text-[var(--na-gold)]">
                                        {overrideCount} {isAr ? 'استثناء' : 'overrides'}
                                      </span>
                                    )}
                                    <span className="rounded-full bg-[#E2B055]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--na-gold)] uppercase">
                                      {staff.roleSlug}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {hqOversight.length > 0 && (
                        <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                          <h4 className="text-xs font-bold tracking-wider text-[var(--na-muted)] uppercase">
                            {isAr ? `إشراف الإدارة العامة (${hqOversight.length})` : `HQ Executive Oversight (${hqOversight.length})`}
                          </h4>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {hqOversight.map((hq) => (
                              <span
                                key={hq.id}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface)] px-2.5 py-1 text-xs text-[var(--na-text)]"
                              >
                                <span className="font-medium">
                                  {[hq.firstName, hq.lastName].filter(Boolean).join(' ') || hq.email}
                                </span>
                                <span className="text-[10px] text-[var(--na-gold)] uppercase">({hq.roleSlug})</span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--na-gold)] uppercase">
                          <Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {isAr
                              ? `سجل بصمة حضور الفرع (${branchDetails.attendance?.length || 0})`
                              : `Branch Biometric Attendance (${branchDetails.attendance?.length || 0})`}
                          </span>
                        </h4>
                        {!branchDetails.attendance || branchDetails.attendance.length === 0 ? (
                          <p className="mt-3 text-xs text-[var(--na-muted)]">
                            {isAr
                              ? 'لا توجد حركات بصمة مسجلة لهذا الفرع بعد.'
                              : 'No biometric check-in/out punches recorded for this branch yet.'}
                          </p>
                        ) : (
                          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {branchDetails.attendance.map((log) => (
                              <div
                                key={log.id}
                                className="flex items-center justify-between rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface)] px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[var(--na-text)]">{log.employeeName}</p>
                                  <p className="text-[11px] text-[var(--na-muted)]">
                                    {log.deviceUserId || 'FP'} • {new Date(log.recordedAt).toLocaleString(isAr ? 'ar-SA' : 'en-US', { dateStyle: 'short', timeStyle: 'short' })}
                                  </p>
                                </div>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    log.eventType === 'CHECK_OUT'
                                      ? 'bg-amber-500/15 text-amber-500'
                                      : 'bg-emerald-500/15 text-emerald-500'
                                  }`}
                                >
                                  {log.eventType}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {branchTab === 'files' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--na-gold)] uppercase">
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isAr ? `ملفات وشيتات مساحة العمل (${branchDetails.files.length})` : `Workspace Files & Sheets (${branchDetails.files.length})`}</span>
                        </h4>
                        {branchDetails.files.length === 0 ? (
                          <p className="mt-3 text-xs text-[var(--na-muted)]">
                            {isAr ? 'لا توجد ملفات مرفوعة في مساحة العمل هذه بعد.' : 'No files uploaded in this workspace yet.'}
                          </p>
                        ) : (
                          <ul className="mt-3 space-y-2 text-xs">
                            {branchDetails.files.map((f) => (
                              <li
                                key={f.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface)] px-3 py-2"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-[var(--na-text)]">{f.originalFilename}</p>
                                  <p className="text-[11px] text-[var(--na-muted)]">
                                    {f.status} • {Number(f.sizeBytes || 0).toLocaleString()} B
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setInspectFile(f)}
                                    title={isAr ? 'فتح ومعاينة' : 'Open & preview'}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--na-border)] px-2 py-1 text-[11px] font-semibold text-[var(--na-gold)] hover:border-[var(--na-gold)]"
                                  >
                                    <Eye className="h-3 w-3" />
                                    <span>{isAr ? 'فتح' : 'Open'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => api.downloadFile(ctx, f.id, f.originalFilename).catch((e) => setError(e.message))}
                                    title={isAr ? 'تحميل' : 'Download'}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--na-border)] px-2 py-1 text-[11px] font-semibold text-[var(--na-text)] hover:border-[var(--na-gold)]"
                                  >
                                    <Download className="h-3 w-3" />
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                        <h4 className="text-xs font-bold tracking-wider text-[var(--na-muted)] uppercase">
                          {isAr ? `سجل استيراد البيانات (${branchDetails.imports.length})` : `Import Jobs (${branchDetails.imports.length})`}
                        </h4>
                        {branchDetails.imports.length === 0 ? (
                          <p className="mt-3 text-xs text-[var(--na-muted)]">
                            {isAr ? 'لا توجد مهام استيراد مسجلة بعد.' : 'No import jobs recorded yet.'}
                          </p>
                        ) : (
                          <ul className="mt-3 space-y-2 text-xs">
                            {branchDetails.imports.slice(0, 8).map((job) => (
                              <li
                                key={job.id}
                                className="flex items-center justify-between rounded-lg border border-[var(--na-border-subtle)] bg-[var(--na-surface)] px-3 py-2"
                              >
                                <span className="font-semibold text-[var(--na-text)]">{job.domain}</span>
                                <span className="font-semibold text-[var(--na-gold)]">
                                  {job.status} ({job.successfulRows}/{job.totalRows})
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}

                  {branchTab === 'channels' && (
                    <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[var(--na-gold)] uppercase">
                        <Webhook className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isAr ? `قنوات الربط المرتبطة بالفرع (${branchDetails.connections.length})` : `Branch Connected Channels (${branchDetails.connections.length})`}</span>
                      </h4>
                      {branchDetails.connections.length === 0 ? (
                        <p className="mt-3 text-xs text-[var(--na-muted)]">
                          {isAr
                            ? 'لا توجد قنوات متاجر إلكترونية مربوطة بهذا الفرع بعد. يمكنك إنشاؤها من تبويب Connect.'
                            : 'No external storefronts linked to this branch yet. Create one from the Connect tab.'}
                        </p>
                      ) : (
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {branchDetails.connections.map((conn) => (
                            <div
                              key={conn.id}
                              className="rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface)] p-3 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[var(--na-text)]">{conn.name}</span>
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500 uppercase">
                                  {conn.provider} • {conn.status}
                                </span>
                              </div>
                              <p className="mt-1.5 truncate font-mono text-[11px] text-[var(--na-muted)]">
                                {conn.ingest_path || conn.ingestPath || `/api/v1/connect/ingest/${conn.webhook_key || conn.webhookKey}`}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>
      )}

      {inspectFile && (
        <FilePreviewModal
          ctx={ctx}
          file={inspectFile}
          lang={lang}
          onClose={() => setInspectFile(null)}
        />
      )}
    </section>
  );
}

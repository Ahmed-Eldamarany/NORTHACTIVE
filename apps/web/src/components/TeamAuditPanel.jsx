import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { History, Loader2, MapPin, RefreshCw, ShieldCheck, SlidersHorizontal, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api } from '../lib/api.js';

const FALLBACK_ROLES = [
  { slug: 'owner', name: 'Owner' },
  { slug: 'admin', name: 'Admin' },
  { slug: 'manager', name: 'Manager' },
  { slug: 'operator', name: 'Operator' },
  { slug: 'viewer', name: 'Viewer' }
];

const ROLE_LABELS_AR = {
  owner: 'مالك',
  admin: 'مسؤول',
  manager: 'مدير',
  operator: 'مشغّل',
  viewer: 'مشاهد'
};

function formatDate(value, isAr) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(isAr ? 'ar-SA' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

export function TeamAuditPanel({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
  const [members, setMembers] = useState([]);
  const [roles, setRoles] = useState(FALLBACK_ROLES);
  const [branches, setBranches] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditRestricted, setAuditRestricted] = useState(false);

  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [roleSlug, setRoleSlug] = useState('operator');
  const [branchId, setBranchId] = useState('');

  const [permModalMember, setPermModalMember] = useState(null);
  const [permAllow, setPermAllow] = useState([]);
  const [permDeny, setPermDeny] = useState([]);
  const [savingPerms, setSavingPerms] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    setAuditRestricted(false);

    const [membersRes, rolesRes, branchesRes, permsRes, logsRes] = await Promise.allSettled([
      api.listTeamMembers(ctx),
      api.listRoles(ctx),
      api.listBranches(ctx),
      api.listPermissions(ctx),
      api.listAuditLogs(ctx, 30)
    ]);

    if (membersRes.status === 'fulfilled') {
      setMembers(membersRes.value || []);
    } else {
      setError(
        membersRes.reason?.message ||
          (isAr ? 'تعذر تحميل قائمة أعضاء الفريق.' : 'Failed to load team members.')
      );
    }

    if (rolesRes.status === 'fulfilled' && Array.isArray(rolesRes.value) && rolesRes.value.length > 0) {
      setRoles(rolesRes.value);
    }

    if (branchesRes.status === 'fulfilled' && Array.isArray(branchesRes.value)) {
      setBranches(branchesRes.value);
    }

    if (permsRes.status === 'fulfilled' && Array.isArray(permsRes.value)) {
      setPermissions(permsRes.value);
    }

    if (logsRes.status === 'fulfilled') {
      setAuditLogs(logsRes.value || []);
    } else if (logsRes.reason?.status === 403) {
      setAuditLogs([]);
      setAuditRestricted(true);
    } else if (membersRes.status === 'fulfilled') {
      setError(
        logsRes.reason?.message ||
          (isAr ? 'تعذر تحميل سجل التدقيق.' : 'Failed to load audit logs.')
      );
    }

    setLoading(false);
  }, [ctx, isAr]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddMember(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await api.addTeamMember(ctx, {
        email: email.trim(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        password,
        roleSlug,
        branchId: branchId || null,
        workspaceId: ctx.workspaceId
      });
      setEmail('');
      setFirstName('');
      setLastName('');
      setPassword('');
      setRoleSlug('operator');
      setBranchId('');
      setNotice(
        isAr
          ? 'تمت إضافة العضو وربطه بمساحة العمل بنجاح.'
          : 'Team member added and linked to the active workspace.'
      );
      await loadData();
    } catch (err) {
      setError(
        err.message ||
          (isAr ? 'تعذر إضافة عضو الفريق.' : 'Could not add team member.')
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(memberId, nextRoleSlug, nextBranchId) {
    setBusyMemberId(memberId);
    setError('');
    setNotice('');
    try {
      await api.updateMemberRole(ctx, memberId, nextRoleSlug, nextBranchId);
      setNotice(isAr ? 'تم تحديث دور وموقع العضو بنجاح.' : 'Member role & location updated.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر تحديث الدور.' : 'Could not update role.'));
    } finally {
      setBusyMemberId('');
    }
  }

  function openPermissionsModal(member) {
    setPermModalMember(member);
    setPermAllow(member.permissionOverrides?.allow || []);
    setPermDeny(member.permissionOverrides?.deny || []);
  }

  function setPermissionState(code, mode) {
    setPermAllow((prev) => {
      const next = prev.filter((c) => c !== code);
      return mode === 'ALLOW' ? [...next, code] : next;
    });
    setPermDeny((prev) => {
      const next = prev.filter((c) => c !== code);
      return mode === 'DENY' ? [...next, code] : next;
    });
  }

  async function handleSavePermissions() {
    if (!permModalMember) return;
    setSavingPerms(true);
    setError('');
    setNotice('');
    try {
      await api.updateMemberPermissions(ctx, permModalMember.id, {
        allow: permAllow,
        deny: permDeny
      });
      setNotice(
        isAr
          ? 'تم حفظ الصلاحيات المخصصة للعضو بنجاح.'
          : 'Custom permission overrides saved.'
      );
      setPermModalMember(null);
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر حفظ الصلاحيات.' : 'Could not save permissions.'));
    } finally {
      setSavingPerms(false);
    }
  }

  async function handleRemoveMember(memberId) {
    setBusyMemberId(memberId);
    setError('');
    setNotice('');
    try {
      await api.removeTeamMember(ctx, memberId);
      setNotice(isAr ? 'تمت إزالة العضو من المنظمة.' : 'Member removed from organization.');
      await loadData();
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر إزالة العضو.' : 'Could not remove member.'));
    } finally {
      setBusyMemberId('');
    }
  }

  function renderRoleLabel(role) {
    const slug = role.slug;
    if (isAr) return ROLE_LABELS_AR[slug] || role.name || slug;
    return role.name || slug;
  }

  return (
    <section aria-labelledby="team-audit-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="team-audit-heading" className="flex items-center gap-2 text-xl font-bold text-[var(--na-text)]">
            <ShieldCheck className="h-5 w-5 text-[var(--na-gold)]" aria-hidden="true" />
            <span>{isAr ? 'الفريق وسجل التدقيق' : 'Team & Immutable Audit'}</span>
          </h2>
          <p className="text-sm text-[var(--na-muted)]">
            {isAr
              ? 'إدارة صلاحيات الأعضاء ومراقبة سجل العمليات الأمني غير القابل للتعديل.'
              : 'Manage organization member roles and monitor the immutable security audit trail.'}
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

      {/* Add / Invite Member Form */}
      <form onSubmit={handleAddMember} className="na-glass-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--na-text)]">
            {isAr ? 'إضافة أو دعوة عضو جديد' : 'Add / Invite Team Member'}
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={isAr ? 'البريد الإلكتروني' : 'Email address'}
            aria-label={isAr ? 'البريد الإلكتروني' : 'Email address'}
            className="na-input rounded-xl px-3 py-2 text-sm lg:col-span-2"
          />
          <input
            type="text"
            required
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder={isAr ? 'الاسم الأول' : 'First name'}
            aria-label={isAr ? 'الاسم الأول' : 'First name'}
            className="na-input rounded-xl px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder={isAr ? 'اسم العائلة' : 'Last name'}
            aria-label={isAr ? 'اسم العائلة' : 'Last name'}
            className="na-input rounded-xl px-3 py-2 text-sm"
          />
          <select
            value={roleSlug}
            onChange={(e) => setRoleSlug(e.target.value)}
            aria-label={isAr ? 'الدور' : 'Role'}
            className="na-input rounded-xl px-3 py-2 text-sm"
          >
            {roles.map((r) => (
              <option key={r.slug} value={r.slug} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                {renderRoleLabel(r)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            aria-label={isAr ? 'الفرع / الموقع' : 'Branch / Location'}
            className="na-input rounded-xl px-3 py-2 text-sm"
          >
            <option value="" className="bg-[var(--na-surface)] text-[var(--na-text)]">
              {isAr ? 'الإدارة العامة (كل الفروع)' : 'HQ / All Branches'}
            </option>
            {branches.map((br) => (
              <option key={br.id} value={br.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                {br.name} ({br.code})
              </option>
            ))}
          </select>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isAr ? 'كلمة المرور المؤقتة (8 أحرف على الأقل)' : 'Temporary password (min 8 chars)'}
            aria-label={isAr ? 'كلمة المرور' : 'Password'}
            className="na-input min-w-[200px] flex-1 rounded-xl px-3 py-2 text-sm"
          />
          <motion.button
            type="submit"
            disabled={submitting}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            className="na-btn-gold inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            <span>{isAr ? 'إضافة العضو' : 'Add Member'}</span>
          </motion.button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Team Members List */}
        <div className="na-glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[var(--na-text)]">
                {isAr ? `أعضاء الفريق (${members.length})` : `Team Members (${members.length})`}
              </h3>
            </div>
          </div>

          {loading ? (
            <div className="mt-4 flex items-center gap-2 text-sm text-[var(--na-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" />
              <span>{isAr ? 'جاري التحميل...' : 'Loading team...'}</span>
            </div>
          ) : members.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--na-muted)]">
              {isAr ? 'لا يوجد أعضاء مسجلون بعد.' : 'No team members found.'}
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {members.map((member) => {
                const memberId = member.id;
                const fullName =
                  [member.firstName || member.first_name, member.lastName || member.last_name]
                    .filter(Boolean)
                    .join(' ') || member.email;
                const currentRole = member.roleSlug || member.role_slug || member.role || 'viewer';
                const currentBranchId = member.branchId || '';
                const overrideCount =
                  (member.permissionOverrides?.allow?.length || 0) +
                  (member.permissionOverrides?.deny?.length || 0);
                const isBusy = busyMemberId === memberId;

                return (
                  <li
                    key={memberId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-[var(--na-text)]">{fullName}</p>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--na-border)] bg-[var(--na-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--na-gold)]">
                          <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                          {member.branchName
                            ? `${member.branchName} (${member.branchCode})`
                            : isAr
                              ? 'الإدارة العامة'
                              : 'HQ / All'}
                        </span>
                      </div>
                      <p className="truncate text-xs text-[var(--na-muted)]">{member.email}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={currentBranchId}
                        disabled={isBusy}
                        onChange={(e) => handleRoleChange(memberId, currentRole, e.target.value || null)}
                        aria-label={isAr ? `فرع ${fullName}` : `Branch for ${fullName}`}
                        className="na-input max-w-[160px] rounded-lg px-2 py-1.5 text-xs font-medium disabled:opacity-50"
                      >
                        <option value="" className="bg-[var(--na-surface)] text-[var(--na-text)]">
                          {isAr ? 'الإدارة العامة' : 'HQ / All'}
                        </option>
                        {branches.map((br) => (
                          <option key={br.id} value={br.id} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                            {br.name} ({br.code})
                          </option>
                        ))}
                      </select>

                      <select
                        value={currentRole}
                        disabled={isBusy}
                        onChange={(e) => handleRoleChange(memberId, e.target.value, currentBranchId || null)}
                        aria-label={isAr ? `دور ${fullName}` : `Role for ${fullName}`}
                        className="na-input rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
                      >
                        {roles.map((r) => (
                          <option key={r.slug} value={r.slug} className="bg-[var(--na-surface)] text-[var(--na-text)]">
                            {renderRoleLabel(r)}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openPermissionsModal(member)}
                        title={isAr ? 'تخصيص الصلاحيات' : 'Customize permissions'}
                        aria-label={isAr ? `صلاحيات ${fullName}` : `Permissions for ${fullName}`}
                        className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--na-border)] px-2.5 py-1 text-xs font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-50"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                        <span>{isAr ? 'الصلاحيات' : 'Perms'}</span>
                        {overrideCount > 0 && (
                          <span className="rounded-full bg-[#E2B055]/20 px-1.5 text-[10px] font-bold text-[var(--na-gold)]">
                            {overrideCount}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemoveMember(memberId)}
                        title={isAr ? 'إزالة العضو' : 'Remove member'}
                        aria-label={isAr ? `إزالة ${fullName}` : `Remove ${fullName}`}
                        className="inline-flex min-h-[32px] cursor-pointer items-center justify-center rounded-lg border border-[var(--na-border)] px-2.5 py-1 text-xs text-rose-400 transition hover:border-rose-500/60 hover:bg-rose-500/10 disabled:opacity-50"
                      >
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Immutable Audit Logs Feed */}
        <div className="na-glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'سجل التدقيق غير القابل للتعديل' : 'Immutable Audit Logs'}
            </h3>
          </div>

          {loading ? (
            <div className="mt-4 flex items-center gap-2 text-sm text-[var(--na-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" />
              <span>{isAr ? 'جاري التحميل...' : 'Loading audit logs...'}</span>
            </div>
          ) : auditRestricted ? (
            <p className="mt-4 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3 text-xs text-[var(--na-muted)]">
              {isAr
                ? 'عرض سجل التدقيق متاح لمسؤولي المنظمة فقط.'
                : 'Audit log access is restricted to organization administrators.'}
            </p>
          ) : auditLogs.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--na-muted)]">
              {isAr ? 'لا توجد أحداث تدقيق مسجلة بعد.' : 'No audit events recorded yet.'}
            </p>
          ) : (
            <ul className="mt-4 max-h-[420px] space-y-2.5 overflow-y-auto pe-1">
              {auditLogs.map((log) => {
                const action = log.action || 'EVENT';
                const resourceType = log.resourceType || log.resource_type || 'system';
                const userEmail = log.userEmail || log.user_email || (isAr ? 'النظام' : 'System');
                const createdAt = log.createdAt || log.created_at;

                return (
                  <li
                    key={log.id}
                    className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded bg-[#E2B055]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--na-gold)]">
                        {action}
                      </span>
                      <span className="text-[var(--na-muted)]">{formatDate(createdAt, isAr)}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[var(--na-muted)]">
                      <span>
                        {isAr ? 'المورد:' : 'Resource:'}{' '}
                        <strong className="font-medium text-[var(--na-text)]">{resourceType}</strong>
                      </span>
                      <span className="truncate">{userEmail}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Custom Member Permission Overrides Modal */}
      {permModalMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="perm-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="na-glass-card flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border-[var(--na-gold)]/50 p-5">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--na-border)] pb-3">
              <div>
                <h3 id="perm-modal-title" className="flex items-center gap-2 text-base font-bold text-[var(--na-text)]">
                  <SlidersHorizontal className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
                  <span>
                    {isAr ? 'تخصيص صلاحيات العضو' : 'Customize Member Permissions'}
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-[var(--na-muted)]">
                  {[permModalMember.firstName, permModalMember.lastName].filter(Boolean).join(' ') || permModalMember.email} — {permModalMember.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPermModalMember(null)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="cursor-pointer rounded-lg border border-[var(--na-border)] p-1.5 text-[var(--na-muted)] hover:text-[var(--na-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto pe-1">
              {permissions.length === 0 ? (
                <p className="text-xs text-[var(--na-muted)]">
                  {isAr ? 'لا توجد صلاحيات معرفة بعد.' : 'No granular permissions available.'}
                </p>
              ) : (
                permissions.map((perm) => {
                  const isAllow = permAllow.includes(perm.code);
                  const isDeny = permDeny.includes(perm.code);
                  const mode = isDeny ? 'DENY' : isAllow ? 'ALLOW' : 'DEFAULT';

                  return (
                    <div
                      key={perm.code}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[#E2B055]/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--na-gold)]">
                            {perm.code}
                          </span>
                          <span className="text-[11px] text-[var(--na-muted)] uppercase">{perm.module}</span>
                        </div>
                        {perm.description && (
                          <p className="mt-1 text-xs text-[var(--na-muted)]">{perm.description}</p>
                        )}
                      </div>

                      <div className="inline-flex rounded-lg border border-[var(--na-border)] bg-[var(--na-surface)] p-0.5 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setPermissionState(perm.code, 'DEFAULT')}
                          className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                            mode === 'DEFAULT'
                              ? 'bg-[var(--na-surface-elevated)] text-[var(--na-text)]'
                              : 'text-[var(--na-muted)] hover:text-[var(--na-text)]'
                          }`}
                        >
                          {isAr ? 'افتراضي' : 'Default'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPermissionState(perm.code, 'ALLOW')}
                          className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                            mode === 'ALLOW'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'text-[var(--na-muted)] hover:text-emerald-400'
                          }`}
                        >
                          {isAr ? 'سماح +' : 'Allow +'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPermissionState(perm.code, 'DENY')}
                          className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                            mode === 'DENY'
                              ? 'bg-rose-500/20 text-rose-400'
                              : 'text-[var(--na-muted)] hover:text-rose-400'
                          }`}
                        >
                          {isAr ? 'منع -' : 'Deny -'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--na-border)] pt-3">
              <button
                type="button"
                onClick={() => setPermModalMember(null)}
                className="cursor-pointer rounded-xl border border-[var(--na-border)] px-4 py-2 text-xs font-semibold text-[var(--na-text)] hover:border-[var(--na-gold)]"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={handleSavePermissions}
                className="na-btn-gold inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                {savingPerms && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{isAr ? 'حفظ الصلاحيات' : 'Save Overrides'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

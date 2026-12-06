const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5050/api/v1';

async function request(path, { method = 'GET', token, orgId, workspaceId, body, isFormData = false } = {}) {
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (orgId) headers['X-Organization-Id'] = orgId;
  if (workspaceId) headers['X-Workspace-Id'] = workspaceId;
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = payload?.error?.message || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.code = payload?.error?.code;
    throw err;
  }

  return payload.data;
}

export const api = {
  register: (payload) =>
    request('/auth/register', { method: 'POST', body: payload }),
  login: (email, password) =>
    request('/auth/login', { method: 'POST', body: { email, password } }),
  me: (token) => request('/auth/me', { token }),
  logout: (token) => request('/auth/logout', { method: 'POST', token }),

  listWorkspaces: (token, orgId) =>
    request('/workspaces', { token, orgId }),
  createWorkspace: (ctx, { name, slug }) =>
    request('/workspaces', { ...ctx, method: 'POST', body: { name, slug } }),

  listBranches: (ctx) =>
    request('/branches', ctx),
  getBranches: (ctx) =>
    request('/branches', ctx),
  createBranch: (ctx, body) =>
    request('/branches', { ...ctx, method: 'POST', body }),
  updateBranch: (ctx, branchId, body) =>
    request(`/branches/${branchId}`, { ...ctx, method: 'PATCH', body }),

  listFiles: (ctx) =>
    request('/data-vault/files', ctx),
  previewFile: (ctx, fileId, sheet) =>
    request(`/data-vault/files/${fileId}/preview${sheet ? `?sheet=${encodeURIComponent(sheet)}` : ''}`, ctx),
  downloadFile: async (ctx, fileId, filename = 'download') => {
    const headers = {};
    if (ctx?.token) headers['Authorization'] = `Bearer ${ctx.token}`;
    if (ctx?.orgId) headers['X-Organization-Id'] = ctx.orgId;
    if (ctx?.workspaceId) headers['X-Workspace-Id'] = ctx.workspaceId;
    const res = await fetch(`${API_BASE}/data-vault/files/${fileId}/download`, { headers });
    if (!res.ok) {
      throw new Error(`Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  deleteFile: (ctx, fileId) =>
    request(`/data-vault/files/${fileId}`, { ...ctx, method: 'DELETE' }),
  listImports: (ctx) =>
    request('/data-vault/imports', ctx),
  uploadFile: (ctx, file, domain) => {
    const form = new FormData();
    form.append('file', file);
    if (domain) form.append('domain', domain);
    return request('/data-vault/files', {
      ...ctx,
      method: 'POST',
      body: form,
      isFormData: true
    });
  },

  getAnalyticsSummary: (ctx, domain) =>
    request(`/analytics/summary${domain ? `?domain=${encodeURIComponent(domain)}` : ''}`, ctx),
  getAnalyticsRecords: (ctx, { domain, limit = 25, offset = 0 } = {}) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (domain) params.set('domain', domain);
    return request(`/analytics/records?${params.toString()}`, ctx);
  },
  getAnalyticsTimeseries: (ctx, domain) =>
    request(`/analytics/timeseries${domain ? `?domain=${encodeURIComponent(domain)}` : ''}`, ctx),
  optimizeOperations: (ctx, body = {}) =>
    request('/analytics/optimize', { ...ctx, method: 'POST', body }),
  compareOperations: (ctx, body = {}) =>
    request('/analytics/optimize/compare', { ...ctx, method: 'POST', body }),

  getAiContext: (ctx) => request('/ai/context', ctx),
  updateAiProfile: (ctx, body) =>
    request('/ai/profile', { ...ctx, method: 'PUT', body }),
  clearAiHistory: (ctx) =>
    request('/ai/history', { ...ctx, method: 'DELETE' }),
  queryAi: (ctx, { question, domain, pageContext }) =>
    request('/ai/query', {
      ...ctx,
      method: 'POST',
      body: {
        question,
        ...(domain ? { domain } : {}),
        ...(pageContext ? { pageContext } : {})
      }
    }),

  listTeamMembers: (ctx) => request('/team/members', ctx),
  listRoles: (ctx) => request('/team/roles', ctx),
  listPermissions: (ctx) => request('/team/permissions', ctx),
  addTeamMember: (ctx, body) =>
    request('/team/members', { ...ctx, method: 'POST', body }),
  updateMemberRole: (ctx, memberId, roleSlug, branchId) =>
    request(`/team/members/${memberId}/role`, {
      ...ctx,
      method: 'PATCH',
      body: { roleSlug, ...(branchId !== undefined ? { branchId } : {}) }
    }),
  updateMemberPermissions: (ctx, memberId, body) =>
    request(`/team/members/${memberId}/permissions`, { ...ctx, method: 'PUT', body }),
  removeTeamMember: (ctx, memberId) =>
    request(`/team/members/${memberId}`, { ...ctx, method: 'DELETE' }),
  listAuditLogs: (ctx, limit = 30) =>
    request(`/audit-logs?limit=${limit}`, ctx),

  listProducts: (ctx) => request('/commerce/products', ctx),
  createProduct: (ctx, body) =>
    request('/commerce/products', { ...ctx, method: 'POST', body }),
  listInventory: (ctx) => request('/commerce/inventory', ctx),
  upsertInventory: (ctx, body) =>
    request('/commerce/inventory', { ...ctx, method: 'POST', body }),
  listSales: (ctx) => request('/commerce/sales', ctx),
  createSale: (ctx, body) =>
    request('/commerce/sales', { ...ctx, method: 'POST', body }),
  listTransfers: (ctx) => request('/commerce/transfers', ctx),
  createTransfer: (ctx, body) =>
    request('/commerce/transfers', { ...ctx, method: 'POST', body }),
  completeTransfer: (ctx, transferId) =>
    request(`/commerce/transfers/${transferId}/complete`, { ...ctx, method: 'POST' }),

  getConnectConnections: (ctx) => request('/connect/connections', ctx),
  createConnectConnection: (ctx, payload) =>
    request('/connect/connections', { ...ctx, method: 'POST', body: payload }),
  toggleConnectConnection: (ctx, id, payload) =>
    request(`/connect/connections/${id}`, { ...ctx, method: 'PATCH', body: payload }),
  deleteConnectConnection: (ctx, id) =>
    request(`/connect/connections/${id}`, { ...ctx, method: 'DELETE' }),
  getConnectEvents: (ctx, params = {}) => {
    const search = new URLSearchParams();
    if (params.connectionId) search.set('connectionId', params.connectionId);
    if (params.status) search.set('status', params.status);
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    const qs = search.toString();
    return request(`/connect/events${qs ? `?${qs}` : ''}`, ctx);
  },
  replayConnectEvent: (ctx, id) =>
    request(`/connect/events/${id}/replay`, { ...ctx, method: 'POST' }),
  listAttendance: (ctx, branchId) =>
    request(`/connect/attendance${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`, ctx),
  sendSignedTestWebhook: async (ingestPath, signingSecret, payload) => {
    const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const enc = new TextEncoder();
    const cryptoKey = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(signingSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuffer = await window.crypto.subtle.sign('HMAC', cryptoKey, enc.encode(rawBody));
    const hex = Array.from(new Uint8Array(sigBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const targetUrl = /^https?:\/\//i.test(ingestPath)
      ? ingestPath
      : /^https?:\/\//i.test(API_BASE)
        ? new URL(ingestPath.startsWith('/') ? ingestPath : `/${ingestPath}`, API_BASE).toString()
        : ingestPath;

    const eventId =
      (typeof payload === 'object' && payload !== null && (payload.externalEventId || payload.id)) ||
      `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-northactive-signature': `sha256=${hex}`,
        'x-event-id': String(eventId)
      },
      body: rawBody
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message = body?.error?.message || `Webhook request failed (${res.status})`;
      const err = new Error(message);
      err.status = res.status;
      err.code = body?.error?.code;
      throw err;
    }
    return body?.data ?? body;
  },

  getBillingPlans: () => request('/billing/plans'),
  getBillingSubscription: (ctx) => request('/billing/subscription', ctx),
  checkoutBillingPlan: (ctx, { planCode, billingInterval, provider = 'MANUAL' }) =>
    request('/billing/checkout', {
      ...ctx,
      method: 'POST',
      body: { planCode, billingInterval, provider }
    })
};

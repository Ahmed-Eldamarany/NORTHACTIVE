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
  createBranch: (ctx, body) =>
    request('/branches', { ...ctx, method: 'POST', body }),
  updateBranch: (ctx, branchId, body) =>
    request(`/branches/${branchId}`, { ...ctx, method: 'PATCH', body }),

  listFiles: (ctx) =>
    request('/data-vault/files', ctx),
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

  queryAi: (ctx, { question, domain }) =>
    request('/ai/query', {
      ...ctx,
      method: 'POST',
      body: { question, ...(domain ? { domain } : {}) }
    }),

  listTeamMembers: (ctx) => request('/team/members', ctx),
  listRoles: (ctx) => request('/team/roles', ctx),
  addTeamMember: (ctx, body) =>
    request('/team/members', { ...ctx, method: 'POST', body }),
  updateMemberRole: (ctx, memberId, roleSlug) =>
    request(`/team/members/${memberId}/role`, { ...ctx, method: 'PATCH', body: { roleSlug } }),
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
    request(`/commerce/transfers/${transferId}/complete`, { ...ctx, method: 'POST' })
};

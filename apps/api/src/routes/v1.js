import { Router } from 'express';
import { aiRouter } from '../modules/ai/ai.routes.js';
import { analyticsRouter } from '../modules/analytics/analytics.routes.js';
import { auditRouter } from '../modules/audit/audit.routes.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { billingRouter } from '../modules/billing/billing.routes.js';
import { branchesRouter } from '../modules/branches/branches.routes.js';
import { commerceRouter } from '../modules/commerce/commerce.routes.js';
import { connectRouter } from '../modules/connect/connect.routes.js';
import { healthRouter } from '../modules/health/health.routes.js';
import { teamRouter } from '../modules/team/team.routes.js';
import { workspacesRouter } from '../modules/workspaces/workspaces.routes.js';
import { dataVaultRouter } from '../modules/data-vault/data-vault.routes.js';

export const v1Router = Router();

// Mount health routes under /api/v1/health
v1Router.use('/health', healthRouter);

// Mount authentication & session routes under /api/v1/auth
v1Router.use('/auth', authRouter);

// Mount workspace authorization & management routes under /api/v1/workspaces
v1Router.use('/workspaces', workspacesRouter);

// Mount multi-branch operations routes under /api/v1/branches
v1Router.use('/branches', branchesRouter);

// Mount Inventory, Sales & Branch Transfers routes under /api/v1/commerce
v1Router.use('/commerce', commerceRouter);

// Mount Connect (Webhooks & External Sync) routes under /api/v1/connect
v1Router.use('/connect', connectRouter);

// Mount Data Vault & File Ingestion routes under /api/v1/data-vault
v1Router.use('/data-vault', dataVaultRouter);

// Mount Normalized Analytics & Dashboard routes under /api/v1/analytics
v1Router.use('/analytics', analyticsRouter);

// Mount AI Assistant routes under /api/v1/ai
v1Router.use('/ai', aiRouter);

// Mount Team Management routes under /api/v1/team
v1Router.use('/team', teamRouter);

// Mount Audit Trail routes under /api/v1/audit-logs
v1Router.use('/audit-logs', auditRouter);

// Mount Billing & Subscription Plans routes under /api/v1/billing
v1Router.use('/billing', billingRouter);

// Root /api/v1 info
v1Router.get('/', (_req, res) => {
  res.json({
    name: 'NORTHACTIVE API',
    version: 'v1',
    status: 'operational',
    docs: '/api/v1/health/live'
  });
});

import { AppError, HTTP_STATUS } from '@northactive/shared';
import { getPrismaClient, runInTenantContext } from '../../config/database.js';

const DEFAULT_PLANS = [
  {
    code: 'FREE',
    name: 'Free Tier',
    description: 'Limited forever-free plan for solo testing and basic single-branch tracking.',
    tier: 'STARTER',
    monthlyPriceCents: 0,
    annualPriceCents: 0,
    currency: 'SAR',
    maxUsers: 2,
    maxBranches: 1,
    maxStorageMb: 100,
    maxMonthlyImportRows: 500,
    features: { aiAssistant: false, webhooks: false, advancedExports: false, priorityQueue: false },
    isActive: true
  },
  {
    code: 'STARTER',
    name: 'Starter Tier',
    description: 'For single-store retailers and small trading businesses starting digital operations.',
    tier: 'STARTER',
    monthlyPriceCents: 9900,
    annualPriceCents: 99000,
    currency: 'SAR',
    maxUsers: 5,
    maxBranches: 1,
    maxStorageMb: 1024,
    maxMonthlyImportRows: 10000,
    features: { aiAssistant: false, webhooks: true, advancedExports: false, priorityQueue: false },
    isActive: true
  },
  {
    code: 'PROFESSIONAL',
    name: 'Professional Tier',
    description: 'For growing retail chains requiring multi-branch ops, webhooks, and AI insights.',
    tier: 'PROFESSIONAL',
    monthlyPriceCents: 29900,
    annualPriceCents: 299000,
    currency: 'SAR',
    maxUsers: 25,
    maxBranches: 5,
    maxStorageMb: 10240,
    maxMonthlyImportRows: 100000,
    features: { aiAssistant: true, webhooks: true, advancedExports: true, priorityQueue: true },
    isActive: true
  },
  {
    code: 'ENTERPRISE',
    name: 'Enterprise Tier',
    description: 'For large commercial enterprises with high operational capacity and dedicated SLA.',
    tier: 'ENTERPRISE',
    monthlyPriceCents: 99900,
    annualPriceCents: 999000,
    currency: 'SAR',
    maxUsers: 250,
    maxBranches: 50,
    maxStorageMb: 102400,
    maxMonthlyImportRows: 1000000,
    features: { aiAssistant: true, webhooks: true, advancedExports: true, priorityQueue: true, auditStreaming: true },
    isActive: true
  }
];

export class BillingService {
  static async ensurePlans() {
    const prisma = getPrismaClient();
    for (const planDef of DEFAULT_PLANS) {
      await prisma.subscriptionPlan.upsert({
        where: { code: planDef.code },
        update: { features: planDef.features },
        create: planDef
      });
    }
  }

  static async listPlans() {
    await BillingService.ensurePlans();
    const prisma = getPrismaClient();
    return prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { monthlyPriceCents: 'asc' }
    });
  }

  static async provisionTrialSubscription(workspaceId) {
    await BillingService.ensurePlans();
    const prisma = getPrismaClient();
    const proPlan = await prisma.subscriptionPlan.findUnique({ where: { code: 'PROFESSIONAL' } });
    if (!proPlan) return null;

    const now = new Date();
    const trialEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    return prisma.subscription.upsert({
      where: { workspaceId },
      update: {},
      create: {
        workspaceId,
        planId: proPlan.id,
        status: 'TRIAL',
        billingInterval: 'MONTHLY',
        currentPeriodStart: now,
        currentPeriodEnd: trialEnd,
        trialEndsAt: trialEnd,
        provider: 'MANUAL',
        metadata: { trialDays: 14 }
      },
      include: { plan: true }
    });
  }

  static async getWorkspaceBilling(ctx) {
    await BillingService.ensurePlans();
    const prisma = getPrismaClient();

    let subscription = await prisma.subscription.findUnique({
      where: { workspaceId: ctx.workspaceId },
      include: { plan: true }
    });

    if (!subscription) {
      subscription = await BillingService.provisionTrialSubscription(ctx.workspaceId);
    }

    const usage = await runInTenantContext(ctx, async (tx) => {
      const [branchRows, memberRows, recordRows] = await Promise.all([
        tx.$queryRaw`SELECT COUNT(*)::int AS cnt FROM "public"."workspace_branches" WHERE "workspace_id" = ${ctx.workspaceId}::uuid`,
        tx.$queryRaw`SELECT COUNT(*)::int AS cnt FROM "public"."workspace_members" WHERE "workspace_id" = ${ctx.workspaceId}::uuid`,
        tx.$queryRaw`SELECT COUNT(*)::int AS cnt FROM "public"."ingested_records" WHERE "workspace_id" = ${ctx.workspaceId}::uuid AND "created_at" >= date_trunc('month', CURRENT_TIMESTAMP)`
      ]);

      return {
        branches: Number(branchRows[0]?.cnt || 0),
        users: Number(memberRows[0]?.cnt || 0),
        monthlyImportRows: Number(recordRows[0]?.cnt || 0)
      };
    });

    const nowMs = Date.now();
    const trialEndsMs = subscription?.trialEndsAt ? new Date(subscription.trialEndsAt).getTime() : null;
    const trialDaysRemaining =
      subscription?.status === 'TRIAL' && trialEndsMs
        ? Math.max(0, Math.ceil((trialEndsMs - nowMs) / (1000 * 60 * 60 * 24)))
        : 0;

    return {
      subscription: {
        ...subscription,
        trialDaysRemaining
      },
      usage
    };
  }

  static async checkout(ctx, { planCode, billingInterval, provider = 'MANUAL' }) {
    await BillingService.ensurePlans();
    const prisma = getPrismaClient();

    const plan = await prisma.subscriptionPlan.findUnique({
      where: { code: planCode }
    });
    if (!plan || !plan.isActive) {
      throw new AppError(`Subscription plan "${planCode}" not found`, HTTP_STATUS.NOT_FOUND, 'PLAN_NOT_FOUND');
    }

    const now = new Date();
    const periodEnd = new Date(now);
    if (billingInterval === 'ANNUAL') {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }

    const subscription = await prisma.subscription.upsert({
      where: { workspaceId: ctx.workspaceId },
      update: {
        planId: plan.id,
        status: 'ACTIVE',
        billingInterval,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        trialEndsAt: null,
        canceledAt: null,
        provider,
        metadata: {
          checkoutMode: 'sandbox',
          activatedAt: now.toISOString()
        }
      },
      create: {
        workspaceId: ctx.workspaceId,
        planId: plan.id,
        status: 'ACTIVE',
        billingInterval,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        trialEndsAt: null,
        provider,
        metadata: {
          checkoutMode: 'sandbox',
          activatedAt: now.toISOString()
        }
      },
      include: { plan: true }
    });

    return {
      checkoutMode: 'sandbox',
      subscription: {
        ...subscription,
        trialDaysRemaining: 0
      }
    };
  }
}

// ==============================================================================
// NORTHACTIVE — Seed Data Script
// Populates system roles, granular permissions, catalog plans, and development fixtures.
// Deliverable ID: TASK-002-SEED-SCRIPT
// ==============================================================================

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Deterministic UUIDs for global seed entities (idempotent across environments)
const PERMISSION_DEFINITIONS = [
  // Organization & Branches
  {
    module: 'org',
    resource: 'branch',
    action: 'create',
    code: 'org:branch:create',
    description: 'Create retail/warehouse branches'
  },
  {
    module: 'org',
    resource: 'branch',
    action: 'read',
    code: 'org:branch:read',
    description: 'View branches and store details'
  },
  {
    module: 'org',
    resource: 'branch',
    action: 'update',
    code: 'org:branch:update',
    description: 'Update branch configuration'
  },
  {
    module: 'org',
    resource: 'branch',
    action: 'delete',
    code: 'org:branch:delete',
    description: 'Archive or remove branches'
  },
  {
    module: 'org',
    resource: 'member',
    action: 'invite',
    code: 'org:member:invite',
    description: 'Invite users to organization'
  },
  {
    module: 'org',
    resource: 'member',
    action: 'manage',
    code: 'org:member:manage',
    description: 'Manage member roles and status'
  },
  // Workspaces
  {
    module: 'workspace',
    resource: 'workspace',
    action: 'create',
    code: 'workspace:manage',
    description: 'Manage operational workspaces'
  },
  {
    module: 'workspace',
    resource: 'workspace',
    action: 'read',
    code: 'workspace:read',
    description: 'Access operational workspace'
  },
  // Data Vault
  {
    module: 'data_vault',
    resource: 'file',
    action: 'upload',
    code: 'data_vault:file:upload',
    description: 'Upload raw files to Data Vault'
  },
  {
    module: 'data_vault',
    resource: 'file',
    action: 'read',
    code: 'data_vault:file:read',
    description: 'Download or view vaulted files'
  },
  {
    module: 'data_vault',
    resource: 'file',
    action: 'delete',
    code: 'data_vault:file:delete',
    description: 'Delete vaulted files'
  },
  // Import Jobs
  {
    module: 'imports',
    resource: 'job',
    action: 'create',
    code: 'imports:job:create',
    description: 'Queue data ingestion jobs'
  },
  {
    module: 'imports',
    resource: 'job',
    action: 'execute',
    code: 'imports:job:execute',
    description: 'Run and process import jobs'
  },
  {
    module: 'imports',
    resource: 'job',
    action: 'cancel',
    code: 'imports:job:cancel',
    description: 'Cancel active import jobs'
  },
  // Analytics
  {
    module: 'analytics',
    resource: 'dashboard',
    action: 'view',
    code: 'analytics:dashboard:view',
    description: 'View operational analytics'
  },
  {
    module: 'analytics',
    resource: 'export',
    action: 'generate',
    code: 'analytics:export:generate',
    description: 'Export analytics reports'
  },
  // Subscriptions & Billing
  {
    module: 'subscription',
    resource: 'plan',
    action: 'manage',
    code: 'subscription:plan:manage',
    description: 'Manage workspace subscriptions'
  },
  {
    module: 'subscription',
    resource: 'billing',
    action: 'view',
    code: 'subscription:billing:view',
    description: 'View billing history and invoices'
  },
  // AI Assistant
  {
    module: 'ai',
    resource: 'assistant',
    action: 'query',
    code: 'ai:assistant:query',
    description: 'Query AI Business Intelligence Assistant'
  },
  // Audit Logs
  {
    module: 'audit',
    resource: 'logs',
    action: 'view',
    code: 'audit:logs:view',
    description: 'View governance and compliance logs'
  }
];

const SYSTEM_ROLES = [
  {
    name: 'Owner',
    slug: 'owner',
    description: 'Corporate business owner with unrestricted access across the organization',
    isSystem: true,
    permissionFilter: () => true // All permissions
  },
  {
    name: 'Administrator',
    slug: 'admin',
    description: 'Operational administrator with management permissions excluding ownership transfer',
    isSystem: true,
    permissionFilter: (code) => code !== 'subscription:plan:manage'
  },
  {
    name: 'Operations Manager',
    slug: 'manager',
    description: 'Branch and inventory operations manager with reporting and import supervision',
    isSystem: true,
    permissionFilter: (code) =>
      code.startsWith('analytics:') ||
      code.startsWith('imports:') ||
      code.startsWith('data_vault:file:read') ||
      code.startsWith('data_vault:file:upload') ||
      code === 'org:branch:read' ||
      code === 'workspace:read' ||
      code === 'ai:assistant:query'
  },
  {
    name: 'Data Operator',
    slug: 'operator',
    description: 'Day-to-day clerk for file uploads and import execution',
    isSystem: true,
    permissionFilter: (code) =>
      code === 'data_vault:file:upload' ||
      code === 'data_vault:file:read' ||
      code === 'imports:job:create' ||
      code === 'workspace:read'
  },
  {
    name: 'Viewer',
    slug: 'viewer',
    description: 'Read-only stakeholder with dashboard and report access',
    isSystem: true,
    permissionFilter: (code) =>
      code === 'analytics:dashboard:view' || code === 'workspace:read' || code === 'org:branch:read'
  }
];

const SUBSCRIPTION_PLANS = [
  {
    code: 'STARTER',
    name: 'Starter Tier',
    description: 'For single-store retailers and small trading businesses starting digital operations',
    tier: 'STARTER',
    monthlyPriceCents: 9900, // 99.00 SAR
    annualPriceCents: 99000, // 990.00 SAR
    currency: 'SAR',
    maxUsers: 5,
    maxBranches: 1,
    maxStorageMb: 1024, // 1 GB
    maxMonthlyImportRows: 10000,
    features: { aiAssistant: false, advancedExports: false, priorityQueue: false },
    isActive: true
  },
  {
    code: 'PROFESSIONAL',
    name: 'Professional Tier',
    description: 'For growing retail chains and wholesale businesses requiring multi-branch ops and AI insights',
    tier: 'PROFESSIONAL',
    monthlyPriceCents: 29900, // 299.00 SAR
    annualPriceCents: 299000, // 2990.00 SAR
    currency: 'SAR',
    maxUsers: 25,
    maxBranches: 5,
    maxStorageMb: 10240, // 10 GB
    maxMonthlyImportRows: 100000,
    features: { aiAssistant: true, advancedExports: true, priorityQueue: true },
    isActive: true
  },
  {
    code: 'ENTERPRISE',
    name: 'Enterprise Tier',
    description: 'For large commercial enterprises with unlimited operational capacity and dedicated SLA',
    tier: 'ENTERPRISE',
    monthlyPriceCents: 99900, // 999.00 SAR
    annualPriceCents: 999000, // 9990.00 SAR
    currency: 'SAR',
    maxUsers: 250,
    maxBranches: 50,
    maxStorageMb: 102400, // 100 GB
    maxMonthlyImportRows: 1000000,
    features: { aiAssistant: true, advancedExports: true, priorityQueue: true, auditStreaming: true },
    isActive: true
  }
];

export async function main() {
  console.log('[SEED] Starting Northactive database seed...');

  // 1. Seed Permissions
  console.log('[SEED] Seeding atomic permissions...');
  const permissionsMap = new Map();
  for (const perm of PERMISSION_DEFINITIONS) {
    const record = await prisma.permission.upsert({
      where: { code: perm.code },
      update: { description: perm.description, module: perm.module, resource: perm.resource, action: perm.action },
      create: perm
    });
    permissionsMap.set(record.code, record.id);
  }
  console.log(`[SEED] Seeded ${permissionsMap.size} permissions.`);

  // 2. Seed System Roles and Role Permissions
  console.log('[SEED] Seeding system roles and role permissions...');
  const rolesMap = new Map();
  for (const roleDef of SYSTEM_ROLES) {
    // Find or create system role (organizationId: null)
    let role = await prisma.role.findFirst({
      where: { organizationId: null, slug: roleDef.slug }
    });

    if (!role) {
      role = await prisma.role.create({
        data: {
          name: roleDef.name,
          slug: roleDef.slug,
          description: roleDef.description,
          isSystem: true,
          organizationId: null
        }
      });
    }
    rolesMap.set(roleDef.slug, role.id);

    // Link applicable permissions
    for (const [permCode, permId] of permissionsMap.entries()) {
      if (roleDef.permissionFilter(permCode)) {
        await prisma.rolePermission.upsert({
          where: {
            roleId_permissionId: {
              roleId: role.id,
              permissionId: permId
            }
          },
          update: {},
          create: {
            roleId: role.id,
            permissionId: permId
          }
        });
      }
    }
  }
  console.log(`[SEED] Seeded ${rolesMap.size} system roles with permission mappings.`);

  // 3. Seed Subscription Plans
  console.log('[SEED] Seeding catalog subscription plans...');
  const plansMap = new Map();
  for (const planDef of SUBSCRIPTION_PLANS) {
    const plan = await prisma.subscriptionPlan.upsert({
      where: { code: planDef.code },
      update: planDef,
      create: planDef
    });
    plansMap.set(plan.code, plan.id);
  }
  console.log(`[SEED] Seeded ${plansMap.size} subscription plans.`);

  // 4. Seed Development Tenant Fixtures
  console.log('[SEED] Seeding development tenant fixtures...');

  // 4.1 Development Superadmin User
  const devAdmin = await prisma.user.upsert({
    where: { email: 'admin@northactive.internal' },
    update: {},
    create: {
      email: 'admin@northactive.internal',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dev_admin_hash_placeholder',
      firstName: 'System',
      lastName: 'Administrator',
      isSuperadmin: true,
      status: 'ACTIVE'
    }
  });

  // 4.2 Development Organization
  const devOrg = await prisma.organization.upsert({
    where: { slug: 'north-retail' },
    update: {},
    create: {
      name: 'North Retail Group',
      slug: 'north-retail',
      legalName: 'North Retail Operations Commercial Co.',
      taxId: '300012345678901',
      defaultCurrency: 'SAR',
      defaultLocale: 'ar-SA',
      timezone: 'Asia/Riyadh'
    }
  });

  // 4.3 Development Workspace
  const devWorkspace = await prisma.workspace.upsert({
    where: {
      organizationId_slug: {
        organizationId: devOrg.id,
        slug: 'main-ops'
      }
    },
    update: {},
    create: {
      organizationId: devOrg.id,
      name: 'Main Retail Operations',
      slug: 'main-ops',
      isDefault: true
    }
  });

  // 4.4 Development Branch
  const devBranch = await prisma.branch.upsert({
    where: {
      organizationId_code: {
        organizationId: devOrg.id,
        code: 'BR-RYD-01'
      }
    },
    update: {},
    create: {
      organizationId: devOrg.id,
      name: 'Riyadh Flagship Store',
      code: 'BR-RYD-01',
      city: 'Riyadh',
      country: 'Saudi Arabia',
      timezone: 'Asia/Riyadh',
      status: 'ACTIVE'
    }
  });

  // 4.5 Link Workspace to Branch with Organization Consistency
  await prisma.workspaceBranch.upsert({
    where: {
      workspaceId_branchId: {
        workspaceId: devWorkspace.id,
        branchId: devBranch.id
      }
    },
    update: {},
    create: {
      workspaceId: devWorkspace.id,
      branchId: devBranch.id,
      organizationId: devOrg.id
    }
  });

  // 4.6 Organization Member
  const orgMember = await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: {
        organizationId: devOrg.id,
        userId: devAdmin.id
      }
    },
    update: {},
    create: {
      organizationId: devOrg.id,
      userId: devAdmin.id,
      status: 'ACTIVE',
      joinedAt: new Date()
    }
  });

  // 4.7 Workspace Member
  await prisma.workspaceMember.upsert({
    where: {
      workspaceId_memberId: {
        workspaceId: devWorkspace.id,
        memberId: orgMember.id
      }
    },
    update: {},
    create: {
      workspaceId: devWorkspace.id,
      memberId: orgMember.id
    }
  });

  // 4.8 Member Role (Assign OWNER role)
  const ownerRoleId = rolesMap.get('owner');
  if (ownerRoleId) {
    const existingMemberRole = await prisma.memberRole.findFirst({
      where: {
        memberId: orgMember.id,
        roleId: ownerRoleId,
        branchId: null
      }
    });

    if (!existingMemberRole) {
      await prisma.memberRole.create({
        data: {
          memberId: orgMember.id,
          roleId: ownerRoleId,
          branchId: null
        }
      });
    }
  }

  // 4.9 Workspace Subscription (PROFESSIONAL Plan)
  const proPlanId = plansMap.get('PROFESSIONAL');
  if (proPlanId) {
    const now = new Date();
    const oneMonthAhead = new Date();
    oneMonthAhead.setMonth(oneMonthAhead.getMonth() + 1);

    await prisma.subscription.upsert({
      where: { workspaceId: devWorkspace.id },
      update: {
        status: 'ACTIVE',
        planId: proPlanId
      },
      create: {
        workspaceId: devWorkspace.id,
        planId: proPlanId,
        status: 'ACTIVE',
        billingInterval: 'MONTHLY',
        currentPeriodStart: now,
        currentPeriodEnd: oneMonthAhead,
        provider: 'MANUAL',
        metadata: { seededBy: 'TASK-002' }
      }
    });
  }

  console.log('[SEED] Successfully seeded development fixtures for tenant: "North Retail Group"');
}

main()
  .catch((e) => {
    console.error('[SEED] Error executing seed script:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

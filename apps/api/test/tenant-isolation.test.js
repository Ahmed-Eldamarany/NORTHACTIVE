// ==============================================================================
// NORTHACTIVE — Integration Test Suite: Multi-Tenant & Workspace RLS Verification
// Verifies PostgreSQL Row-Level Security enforcement using Stage 3 session &
// tenant GUCs (app.session_credential, app.requested_org_id, app.requested_workspace_id)
// on the NOBYPASSRLS northactive_app role.
// ==============================================================================

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { getAppPrismaClient, getPrismaClient, runInTenantContext } from '../src/config/database.js';

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

describe('Multi-Tenant & Workspace RLS Verification', () => {
  const prisma = getPrismaClient();
  const appPrisma = getAppPrismaClient();

  let orgA;
  let orgB;
  let wsA1;
  let wsA2;
  let wsB1;
  let branchA1;
  let branchB1;
  let userA;
  let userB;
  let sessionHashA;
  let sessionHashB;

  before(async () => {
    const suffix = `${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

    userA = await prisma.user.create({
      data: {
        email: `rls-a-${suffix}@northactive.test`,
        passwordHash: 'scrypt$00$00',
        firstName: 'Tenant',
        lastName: 'Alpha',
        status: 'ACTIVE'
      }
    });

    userB = await prisma.user.create({
      data: {
        email: `rls-b-${suffix}@northactive.test`,
        passwordHash: 'scrypt$00$00',
        firstName: 'Tenant',
        lastName: 'Beta',
        status: 'ACTIVE'
      }
    });

    orgA = await prisma.organization.create({
      data: { name: 'RLS Alpha Org', slug: `rls-alpha-${suffix}` }
    });
    orgB = await prisma.organization.create({
      data: { name: 'RLS Beta Org', slug: `rls-beta-${suffix}` }
    });

    wsA1 = await prisma.workspace.create({
      data: { organizationId: orgA.id, name: 'Alpha WS 1', slug: `alpha-ws1-${suffix}`, isDefault: true }
    });
    wsA2 = await prisma.workspace.create({
      data: { organizationId: orgA.id, name: 'Alpha WS 2', slug: `alpha-ws2-${suffix}`, isDefault: false }
    });
    wsB1 = await prisma.workspace.create({
      data: { organizationId: orgB.id, name: 'Beta WS 1', slug: `beta-ws1-${suffix}`, isDefault: true }
    });

    branchA1 = await prisma.branch.create({
      data: { organizationId: orgA.id, name: 'Alpha Branch', code: `ALP-${suffix.slice(-4)}`, status: 'ACTIVE' }
    });
    branchB1 = await prisma.branch.create({
      data: { organizationId: orgB.id, name: 'Beta Branch', code: `BET-${suffix.slice(-4)}`, status: 'ACTIVE' }
    });

    const memberA = await prisma.organizationMember.create({
      data: { organizationId: orgA.id, userId: userA.id, status: 'ACTIVE', joinedAt: new Date() }
    });
    const memberB = await prisma.organizationMember.create({
      data: { organizationId: orgB.id, userId: userB.id, status: 'ACTIVE', joinedAt: new Date() }
    });

    await prisma.$executeRaw`
      INSERT INTO "public"."workspace_members" ("id", "workspace_id", "member_id", "organization_id", "updated_at")
      VALUES
        (gen_random_uuid(), ${wsA1.id}::uuid, ${memberA.id}::uuid, ${orgA.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${wsA2.id}::uuid, ${memberA.id}::uuid, ${orgA.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${wsB1.id}::uuid, ${memberB.id}::uuid, ${orgB.id}::uuid, CURRENT_TIMESTAMP)
    `;

    const ownerRole = await prisma.role.findFirst({ where: { slug: 'owner' }, select: { id: true } });
    if (ownerRole) {
      await prisma.$executeRaw`
        INSERT INTO "public"."member_roles" ("id", "member_id", "role_id", "branch_id", "organization_id")
        VALUES
          (gen_random_uuid(), ${memberA.id}::uuid, ${ownerRole.id}::uuid, NULL, ${orgA.id}::uuid),
          (gen_random_uuid(), ${memberB.id}::uuid, ${ownerRole.id}::uuid, NULL, ${orgB.id}::uuid)
      `;
    }

    sessionHashA = sha256Hex(`token-a-${suffix}`);
    sessionHashB = sha256Hex(`token-b-${suffix}`);
    const expiresAt = new Date(Date.now() + 3600 * 1000);

    await prisma.$queryRaw`
      SELECT * FROM "public".auth_create_session(${userA.id}::uuid, ${sessionHashA}::varchar, ${expiresAt}::timestamptz, NULL::varchar, NULL::text)
    `;
    await prisma.$queryRaw`
      SELECT * FROM "public".auth_create_session(${userB.id}::uuid, ${sessionHashB}::varchar, ${expiresAt}::timestamptz, NULL::varchar, NULL::text)
    `;

    await prisma.$executeRaw`
      INSERT INTO "public"."products" ("id", "workspace_id", "sku", "name", "unit_price")
      VALUES
        (gen_random_uuid(), ${wsA1.id}::uuid, 'SKU-A1', 'Alpha Product 1', 100),
        (gen_random_uuid(), ${wsA2.id}::uuid, 'SKU-A2', 'Alpha Product 2', 200),
        (gen_random_uuid(), ${wsB1.id}::uuid, 'SKU-B1', 'Beta Product 1', 300)
    `;
  });

  after(async () => {
    if (orgA?.id) await prisma.organization.delete({ where: { id: orgA.id } }).catch(() => {});
    if (orgB?.id) await prisma.organization.delete({ where: { id: orgB.id } }).catch(() => {});
    if (userA?.id) await prisma.user.delete({ where: { id: userA.id } }).catch(() => {});
    if (userB?.id) await prisma.user.delete({ where: { id: userB.id } }).catch(() => {});
  });

  it('denies access to tenant tables when northactive_app has no tenant context', async () => {
    const branches = await appPrisma.$queryRaw`SELECT id FROM "public"."branches"`;
    const products = await appPrisma.$queryRaw`SELECT id FROM "public"."products"`;
    assert.equal(branches.length, 0);
    assert.equal(products.length, 0);
  });

  it('enforces cross-organization isolation for branches and workspaces', async () => {
    const branchesForA = await runInTenantContext(
      { sessionTokenHash: sessionHashA, orgId: orgA.id, workspaceId: wsA1.id },
      (tx) => tx.$queryRaw`SELECT id FROM "public"."branches"`
    );
    assert.ok(branchesForA.some((b) => b.id === branchA1.id));
    assert.ok(!branchesForA.some((b) => b.id === branchB1.id));

    const branchesForB = await runInTenantContext(
      { sessionTokenHash: sessionHashB, orgId: orgB.id, workspaceId: wsB1.id },
      (tx) => tx.$queryRaw`SELECT id FROM "public"."branches"`
    );
    assert.ok(branchesForB.some((b) => b.id === branchB1.id));
    assert.ok(!branchesForB.some((b) => b.id === branchA1.id));
  });

  it('enforces workspace-level isolation within the same organization', async () => {
    const productsWs1 = await runInTenantContext(
      { sessionTokenHash: sessionHashA, orgId: orgA.id, workspaceId: wsA1.id },
      (tx) => tx.$queryRaw`SELECT sku FROM "public"."products"`
    );
    assert.deepEqual(
      productsWs1.map((p) => p.sku),
      ['SKU-A1']
    );

    const productsWs2 = await runInTenantContext(
      { sessionTokenHash: sessionHashA, orgId: orgA.id, workspaceId: wsA2.id },
      (tx) => tx.$queryRaw`SELECT sku FROM "public"."products"`
    );
    assert.deepEqual(
      productsWs2.map((p) => p.sku),
      ['SKU-A2']
    );
  });

  it('verifies northactive_app role does not possess BYPASSRLS', async () => {
    const rows = await prisma.$queryRaw`
      SELECT rolbypassrls FROM pg_roles WHERE rolname = 'northactive_app'
    `;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].rolbypassrls, false);
  });
});

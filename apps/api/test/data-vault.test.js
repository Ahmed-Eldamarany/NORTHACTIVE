import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { getAppPrismaClient, getPrismaClient } from '../src/config/database.js';
import { closeQueues, getIngestionQueue } from '../src/config/queues.js';

const SUPER_DB_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/northactive_dev?schema=public';

function sha256(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

describe('Data Vault: File Records, MinIO Storage & BullMQ Ingestion', () => {
  const app = createApp();
  let superPrisma;

  let orgA, wsA1, wsA2, userAdminA, memberAdminA;
  const tokAdminA = `dv-admin-a-${Date.now()}`;

  before(async () => {
    superPrisma = new PrismaClient({ datasources: { db: { url: SUPER_DB_URL } } });
    const suffix = Date.now();
    const roleAdmin = await superPrisma.role.findFirstOrThrow({
      where: { slug: 'admin', isSystem: true }
    });

    orgA = await superPrisma.organization.create({
      data: { name: 'DataVault Org A', slug: `dv-org-a-${suffix}` }
    });
    wsA1 = await superPrisma.workspace.create({
      data: { organizationId: orgA.id, name: 'DV WS 1', slug: 'dv-ws-1', isDefault: true }
    });
    wsA2 = await superPrisma.workspace.create({
      data: { organizationId: orgA.id, name: 'DV WS 2', slug: 'dv-ws-2', isDefault: false }
    });
    userAdminA = await superPrisma.user.create({
      data: {
        email: `dv-admin-a-${suffix}@northactive.test`,
        passwordHash: 'hash',
        firstName: 'DV',
        lastName: 'Admin'
      }
    });
    memberAdminA = await superPrisma.organizationMember.create({
      data: { organizationId: orgA.id, userId: userAdminA.id, status: 'ACTIVE' }
    });

    await superPrisma.$executeRaw`
      INSERT INTO "public"."member_roles" (id, member_id, role_id, branch_id, organization_id)
      VALUES (gen_random_uuid(), ${memberAdminA.id}::uuid, ${roleAdmin.id}::uuid, NULL, ${orgA.id}::uuid)
    `;
    await superPrisma.$executeRaw`
      INSERT INTO "public"."workspace_members" (id, workspace_id, member_id, organization_id, updated_at) VALUES
        (gen_random_uuid(), ${wsA1.id}::uuid, ${memberAdminA.id}::uuid, ${orgA.id}::uuid, CURRENT_TIMESTAMP),
        (gen_random_uuid(), ${wsA2.id}::uuid, ${memberAdminA.id}::uuid, ${orgA.id}::uuid, CURRENT_TIMESTAMP)
    `;
    await superPrisma.$executeRaw`
      INSERT INTO "public"."user_sessions" (user_id, session_token_hash, expires_at)
      VALUES (${userAdminA.id}::uuid, ${sha256(tokAdminA)}, CURRENT_TIMESTAMP + interval '1 hour')
    `;
  });

  after(async () => {
    try {
      if (orgA?.id) {
        const wsIds = [wsA1?.id, wsA2?.id].filter(Boolean);
        if (wsIds.length) {
          await superPrisma.$executeRaw`DELETE FROM "public"."import_jobs" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
          await superPrisma.$executeRaw`DELETE FROM "public"."file_records" WHERE workspace_id = ANY(${wsIds}::uuid[])`;
        }
        await superPrisma.$executeRaw`DELETE FROM "public"."workspace_members" WHERE organization_id = ${orgA.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."member_roles" WHERE organization_id = ${orgA.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organization_members" WHERE organization_id = ${orgA.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."workspaces" WHERE organization_id = ${orgA.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."organizations" WHERE id = ${orgA.id}::uuid`;
      }
      if (userAdminA?.id) {
        await superPrisma.$executeRaw`DELETE FROM "public"."user_sessions" WHERE user_id = ${userAdminA.id}::uuid`;
        await superPrisma.$executeRaw`DELETE FROM "public"."users" WHERE id = ${userAdminA.id}::uuid`;
      }
    } finally {
      await closeQueues();
      await superPrisma?.$disconnect();
      await getAppPrismaClient().$disconnect();
      await getPrismaClient().$disconnect();
    }
  });

  it('requires X-Workspace-Id and rejects unsupported file types', async () => {
    const noWs = await request(app)
      .get('/api/v1/data-vault/files')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id);
    assert.equal(noWs.status, 400);

    const badExt = await request(app)
      .post('/api/v1/data-vault/files')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id)
      .attach('file', Buffer.from('malware'), 'payload.exe');
    assert.equal(badExt.status, 400);
  });

  it('uploads to MinIO, persists file_records, queues BullMQ ingestion, downloads, and enforces workspace RLS', async () => {
    const csvContent = 'sku,qty,total\nSKU-001,10,250.00\n';

    const uploadRes = await request(app)
      .post('/api/v1/data-vault/files')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id)
      .field('domain', 'SALES')
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'sales-jan.csv',
        contentType: 'text/csv'
      });

    assert.equal(uploadRes.status, 201);
    const { file, importJob } = uploadRes.body.data;
    assert.equal(file.originalFilename, 'sales-jan.csv');
    assert.equal(file.status, 'STORED');
    assert.equal(file.sizeBytes, Buffer.byteLength(csvContent));
    assert.equal(file.checksumSha256, sha256(csvContent));
    assert.ok(importJob?.id);
    assert.equal(importJob.domain, 'SALES');
    assert.equal(importJob.status, 'QUEUED');

    // Verify BullMQ job was enqueued
    const queue = getIngestionQueue();
    const bullJob = await queue.getJob(importJob.id);
    assert.ok(bullJob, 'BullMQ job should exist in data-ingestion-queue');
    assert.equal(bullJob.data.fileRecordId, file.id);
    assert.equal(bullJob.data.workspaceId, wsA1.id);
    await bullJob.remove().catch(() => {});

    // Download from MinIO and verify exact content
    const dlRes = await request(app)
      .get(`/api/v1/data-vault/files/${file.id}/download`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id);
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.text, csvContent);

    // Cross-workspace RLS isolation: wsA2 cannot see wsA1's file or import job
    const ws2List = await request(app)
      .get('/api/v1/data-vault/files')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA2.id);
    assert.equal(ws2List.status, 200);
    assert.equal(ws2List.body.data.length, 0);

    const ws2Get = await request(app)
      .get(`/api/v1/data-vault/files/${file.id}`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA2.id);
    assert.equal(ws2Get.status, 404);

    // List import jobs in wsA1
    const importsRes = await request(app)
      .get('/api/v1/data-vault/imports')
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id);
    assert.equal(importsRes.status, 200);
    assert.equal(importsRes.body.data.length, 1);

    // Soft-delete file
    const delRes = await request(app)
      .delete(`/api/v1/data-vault/files/${file.id}`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.deleted, true);

    const afterDelGet = await request(app)
      .get(`/api/v1/data-vault/files/${file.id}`)
      .set('Authorization', `Bearer ${tokAdminA}`)
      .set('X-Organization-Id', orgA.id)
      .set('X-Workspace-Id', wsA1.id);
    assert.equal(afterDelGet.status, 404);
  });
});

import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';

const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!hasTestDatabase)(
  'Multi-Tenant Isolation & RBAC Integration',
  () => {
    const app = createApp();
    let tenantATokenAdmin = '';
    let tenantATokenViewer = '';
    let tenantBTokenAdmin = '';
    let tenantAPolicyId = '';

    beforeAll(async () => {
      const suffix = Date.now().toString();

      const regA = await request(app)
        .post('/api/v1/auth/register-tenant')
        .send({
          tenantName: `Tenant A ${suffix}`,
          tenantSlug: `tenant-a-${suffix}`,
          fullName: 'Admin A',
          email: 'admin-a@example.com',
          password: 'StrongPassword123!',
        });
      expect(regA.status).toBe(201);
      tenantATokenAdmin = regA.body.data.token as string;

      const inviteViewer = await request(app)
        .post('/api/v1/tenants/users')
        .set('Authorization', `Bearer ${tenantATokenAdmin}`)
        .send({
          email: 'viewer-a@example.com',
          fullName: 'Viewer A',
          role: 'VIEWER',
          temporaryPassword: 'ViewerPassword123!',
        });
      expect(inviteViewer.status).toBe(201);

      const loginViewer = await request(app)
        .post('/api/v1/auth/login')
        .send({
          tenantSlug: `tenant-a-${suffix}`,
          email: 'viewer-a@example.com',
          password: 'ViewerPassword123!',
        });
      expect(loginViewer.status).toBe(200);
      tenantATokenViewer = loginViewer.body.data.token as string;

      const regB = await request(app)
        .post('/api/v1/auth/register-tenant')
        .send({
          tenantName: `Tenant B ${suffix}`,
          tenantSlug: `tenant-b-${suffix}`,
          fullName: 'Admin B',
          email: 'admin-b@example.com',
          password: 'StrongPassword123!',
        });
      expect(regB.status).toBe(201);
      tenantBTokenAdmin = regB.body.data.token as string;
    });

    it('blocks VIEWER from uploading policies or triggering audits (403)', async () => {
      const policyRes = await request(app)
        .post('/api/v1/policies/upload-url')
        .set('Authorization', `Bearer ${tenantATokenViewer}`)
        .send({
          title: 'Security Policy',
          fileName: 'security.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 1024,
        });
      expect(policyRes.status).toBe(403);

      const auditRes = await request(app)
        .post('/api/v1/audits')
        .set('Authorization', `Bearer ${tenantATokenViewer}`)
        .send({
          contractId: '11111111-1111-1111-1111-111111111111',
        });
      expect(auditRes.status).toBe(403);
    });

    it('isolates Tenant A policies from Tenant B ADMIN (404)', async () => {
      const initRes = await request(app)
        .post('/api/v1/policies/upload-url')
        .set('Authorization', `Bearer ${tenantATokenAdmin}`)
        .send({
          title: 'Tenant A Policy',
          fileName: 'policy-a.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 11,
        });
      expect(initRes.status).toBe(201);
      tenantAPolicyId = initRes.body.data.policy.id as string;
      const uploadUrl = initRes.body.data.upload.uploadUrl as string;

      const putRes = await request(app)
        .put(uploadUrl)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.4\n'));
      expect(putRes.status).toBe(200);

      const confirmRes = await request(app)
        .post(`/api/v1/policies/${tenantAPolicyId}/confirm`)
        .set('Authorization', `Bearer ${tenantATokenAdmin}`);
      expect(confirmRes.status).toBe(200);

      const crossGet = await request(app)
        .get(`/api/v1/policies/${tenantAPolicyId}`)
        .set('Authorization', `Bearer ${tenantBTokenAdmin}`);
      expect(crossGet.status).toBe(404);

      const crossDelete = await request(app)
        .delete(`/api/v1/policies/${tenantAPolicyId}`)
        .set('Authorization', `Bearer ${tenantBTokenAdmin}`);
      expect(crossDelete.status).toBe(404);
    });

    it('enforces idempotency on POST /api/v1/audits', async () => {
      const initContract = await request(app)
        .post('/api/v1/contracts/upload-url')
        .set('Authorization', `Bearer ${tenantATokenAdmin}`)
        .send({
          title: 'Vendor MSA',
          counterpartyName: 'Acme Corp',
          fileName: 'msa.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 11,
        });
      expect(initContract.status).toBe(201);
      const contractId = initContract.body.data.contract.id as string;
      const uploadUrl = initContract.body.data.upload.uploadUrl as string;

      await request(app)
        .put(uploadUrl)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.4\n'));

      const confirmContract = await request(app)
        .post(`/api/v1/contracts/${contractId}/confirm`)
        .set('Authorization', `Bearer ${tenantATokenAdmin}`);
      expect(confirmContract.status).toBe(200);

      const idempotencyKey = `audit-idem-${Date.now()}`;
      const firstAudit = await request(app)
        .post('/api/v1/audits')
        .set('Authorization', `Bearer ${tenantATokenAdmin}`)
        .set('Idempotency-Key', idempotencyKey)
        .send({ contractId });
      expect(firstAudit.status).toBe(202);

      const secondAudit = await request(app)
        .post('/api/v1/audits')
        .set('Authorization', `Bearer ${tenantATokenAdmin}`)
        .set('Idempotency-Key', idempotencyKey)
        .send({ contractId });
      expect(secondAudit.status).toBe(200);
      expect(secondAudit.body.data.id).toBe(firstAudit.body.data.id);
    });
  }
);

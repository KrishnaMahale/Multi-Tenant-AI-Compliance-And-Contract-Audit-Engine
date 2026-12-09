import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const GATEWAY_URL = (process.env.GATEWAY_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  ''
);
const WORKER_URL = (process.env.WORKER_URL ?? 'http://localhost:8000').replace(
  /\/+$/,
  ''
);
const API_BASE = `${GATEWAY_URL}/api/v1`;

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.json();
  return { status: response.status, body };
}

async function pollUntil(fn, { timeoutMs = 120_000, intervalMs = 2000, label }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await fn();
    if (result.done) {
      return result.value;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function twoPhaseUpload(token, kind, filePath, title, extra = {}) {
  const fileBytes = await fs.readFile(filePath);
  const fileName = path.basename(filePath);

  const initRes = await requestJson(`${API_BASE}/${kind}/upload-url`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      title,
      fileName,
      mimeType: 'application/pdf',
      fileSizeBytes: fileBytes.byteLength,
      ...extra,
    }),
  });
  assert.equal(initRes.status, 201, `Expected 201 on ${kind} upload-url`);

  const doc = kind === 'policies' ? initRes.body.data.policy : initRes.body.data.contract;
  const upload = initRes.body.data.upload;
  const uploadTarget = upload.uploadUrl.startsWith('/')
    ? `${GATEWAY_URL}${upload.uploadUrl}`
    : upload.uploadUrl;

  const putRes = await fetch(uploadTarget, {
    method: upload.method,
    headers: upload.requiredHeaders,
    body: fileBytes,
  });
  assert.equal(putRes.status, 200, `Expected 200 on binary PUT for ${kind}`);

  const confirmRes = await requestJson(`${API_BASE}/${kind}/${doc.id}/confirm`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  assert.equal(confirmRes.status, 200, `Expected 200 on ${kind} confirm`);
  return confirmRes.body.data;
}

async function main() {
  console.log(`Checking health at ${GATEWAY_URL}/health and ${WORKER_URL}/health...`);
  const gwHealth = await fetch(`${GATEWAY_URL}/health`);
  assert.equal(gwHealth.status, 200, 'gateway-node /health must return 200');
  const wkHealth = await fetch(`${WORKER_URL}/health`);
  assert.equal(wkHealth.status, 200, 'worker-python /health must return 200');

  const timestamp = Date.now();
  const tenantSlug = `smoke-test-${timestamp}`;
  console.log(`1. Registering tenant ${tenantSlug}...`);
  const regRes = await requestJson(`${API_BASE}/auth/register-tenant`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tenantName: `Smoke Test ${timestamp}`,
      tenantSlug,
      fullName: 'Smoke Tester',
      email: 'smoke@example.com',
      password: 'SmokeTestPassword123!',
    }),
  });
  assert.equal(regRes.status, 201, 'register-tenant must return 201');
  const token = regRes.body.data.token;

  console.log('2. Uploading & indexing acme-security-sla-policy.pdf...');
  const policyPath = path.join(ROOT_DIR, 'samples', 'acme-security-sla-policy.pdf');
  const policy = await twoPhaseUpload(
    token,
    'policies',
    policyPath,
    'Acme Enterprise Compliance Playbook'
  );

  await pollUntil(
    async () => {
      const res = await requestJson(`${API_BASE}/policies/${policy.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const status = res.body.data.policy.status;
      if (status === 'FAILED') {
        throw new Error(`Policy ingestion failed: ${res.body.data.policy.errorMessage}`);
      }
      return { done: status === 'INDEXED', value: res.body.data.policy };
    },
    { label: 'policy INDEXED' }
  );
  console.log(`   Policy ${policy.id} indexed.`);

  console.log('3. Uploading vendor-cloud-contract.pdf...');
  const contractPath = path.join(ROOT_DIR, 'samples', 'vendor-cloud-contract.pdf');
  const contract = await twoPhaseUpload(
    token,
    'contracts',
    contractPath,
    'NimbusCloud SaaS MSA',
    { counterpartyName: 'NimbusCloud Inc.' }
  );

  console.log('4. Triggering idempotent compliance audit...');
  const idempotencyKey = `smoke-idem-${timestamp}`;
  const firstAudit = await requestJson(`${API_BASE}/audits`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ contractId: contract.id }),
  });
  assert.equal(firstAudit.status, 202, 'First POST /audits must return 202');
  const auditJobId = firstAudit.body.data.id;

  const duplicateAudit = await requestJson(`${API_BASE}/audits`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ contractId: contract.id }),
  });
  assert.equal(duplicateAudit.status, 200, 'Duplicate POST /audits must return 200');
  assert.equal(
    duplicateAudit.body.data.id,
    auditJobId,
    'Duplicate POST /audits must return same auditJob.id'
  );

  const completedAudit = await pollUntil(
    async () => {
      const res = await requestJson(`${API_BASE}/audits/${auditJobId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const job = res.body.data;
      if (job.status === 'FAILED') {
        throw new Error(`Audit job failed: ${job.errorMessage}`);
      }
      return { done: job.status === 'COMPLETED', value: job };
    },
    { label: 'audit COMPLETED' }
  );

  const findings = completedAudit.auditFindings ?? [];
  assert.ok(
    findings.length >= 3,
    `Expected >= 3 findings, got ${findings.length}`
  );
  const hasVerifiedFlagged = findings.some(
    (f) => f.status === 'FLAGGED' && f.isVerifiedCitation === true
  );
  assert.ok(
    hasVerifiedFlagged,
    'Expected at least one FLAGGED finding with isVerifiedCitation === true'
  );

  console.log(
    `Smoke test PASSED! Audit ${auditJobId} completed with ${findings.length} findings (risk score: ${completedAudit.overallRiskScore}).`
  );
}

main().catch((err) => {
  console.error('Smoke test FAILED:', err);
  process.exit(1);
});

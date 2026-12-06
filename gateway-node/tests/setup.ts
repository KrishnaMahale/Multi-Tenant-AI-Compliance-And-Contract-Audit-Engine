process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??=
  'postgresql://postgres:postgres@localhost:5432/compliance_audit_test';
process.env.JWT_SECRET ??=
  'test-jwt-secret-key-at-least-32-characters-long';
process.env.INTERNAL_SERVICE_SECRET ??=
  'test-internal-service-secret-at-least-32-chars';
process.env.STORAGE_DRIVER ??= 'local';
process.env.LOCAL_STORAGE_DIR ??= './local_storage_test';

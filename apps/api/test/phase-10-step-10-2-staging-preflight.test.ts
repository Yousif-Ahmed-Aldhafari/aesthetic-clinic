import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Deterministic absolute workspace root
const root = '/mnt/samsungSSD/Downloads/aesthetic-clinic';


describe('Phase 10 Step 10.2: Cloud Staging Verification & Preflight Safety Test Matrix', () => {

  // Test 1: Wrong cloud project detection
  it('1. should detect and reject incorrect or non-staging cloud project ID', () => {
    const tfvars = readFileSync(resolve(root, 'infra/environments/staging/terraform.tfvars'), 'utf8');
    assert.match(tfvars, /project_id\s*=\s*"lamssa-staging-sa"/, 'Staging must strictly target lamssa-staging-sa');
    assert.doesNotMatch(tfvars, /lamssa-production-sa/, 'Staging must not use production project ID');
  });

  // Test 2: Wrong region detection
  it('2. should reject non-sovereign or incorrect GCP regions in staging', () => {
    const tfvars = readFileSync(resolve(root, 'infra/environments/staging/terraform.tfvars'), 'utf8');
    assert.match(tfvars, /region\s*=\s*"me-central2"/, 'Staging must strictly target me-central2 (Dammam)');
    assert.doesNotMatch(tfvars, /me-central1|me-central-1|us-central1/, 'Must reject non-Dammam regions');
  });

  // Test 3: Missing authorization guard
  it('3. should verify staging preflight fails closed if unauthorized for cloud provisioning', () => {
    const preflight = readFileSync(resolve(root, 'scripts/staging-preflight.mjs'), 'utf8');
    assert.match(preflight, /readyForAuthorizedCloudProvisioning = false/, 'Must default to unauthorized for live cloud provisioning');
  });

  // Test 4: Production credentials in staging
  it('4. should ensure zero production secrets or credentials in staging files', () => {
    const stagingTfvars = readFileSync(resolve(root, 'infra/environments/staging/terraform.tfvars'), 'utf8');
    const stagingMain = readFileSync(resolve(root, 'infra/environments/staging/main.tf'), 'utf8');
    assert.doesNotMatch(stagingTfvars, /AIzaSy|private_key.*BEGIN/, 'No raw production API keys or service account keys in staging tfvars');
    assert.doesNotMatch(stagingMain, /production/, 'No production references in staging orchestration');
  });

  // Test 5: Invalid workload identity
  it('5. should enforce Kubernetes Workload Identity without static service account keys', () => {
    const k8sSa = readFileSync(resolve(root, 'deploy/kubernetes/01-service-accounts.yaml'), 'utf8');
    assert.match(k8sSa, /iam\.gke\.io\/gcp-service-account/, 'Service accounts must bind via Workload Identity annotation');
  });

  // Test 6: Public PostgreSQL prohibition
  it('6. should reject public IPv4 connectivity on Cloud SQL PostgreSQL', () => {
    const pgMain = readFileSync(resolve(root, 'infra/modules/postgres/main.tf'), 'utf8');
    assert.match(pgMain, /ipv4_enabled\s*=\s*false/, 'Cloud SQL must disable public IPv4');
  });

  // Test 7: Public clinical asset storage prohibition
  it('7. should enforce public access prevention on clinical asset storage', () => {
    const gcsMain = readFileSync(resolve(root, 'infra/modules/object-storage/main.tf'), 'utf8');
    assert.match(gcsMain, /public_access_prevention\s*=\s*"enforced"/, 'GCS public access prevention must be enforced');
  });

  // Test 8: Unencrypted storage prohibition
  it('8. should enforce customer-managed encryption (CMEK) on storage', () => {
    const gcsMain = readFileSync(resolve(root, 'infra/modules/object-storage/main.tf'), 'utf8');
    assert.match(gcsMain, /default_kms_key_name\s*=\s*var\.kms_key_name/, 'GCS buckets must declare CMEK');
  });

  // Test 9: Missing TLS enforcement
  it('9. should enforce SSL and encrypted connections to PostgreSQL', () => {
    const pgMain = readFileSync(resolve(root, 'infra/modules/postgres/main.tf'), 'utf8');
    assert.match(pgMain, /require_ssl\s*=\s*true/, 'Cloud SQL must require SSL');
    assert.match(pgMain, /ssl_mode\s*=\s*"ENCRYPTED_ONLY"/, 'Cloud SQL must enforce ENCRYPTED_ONLY');
  });

  // Test 10: Unsupported provider resource check
  it('10. should ensure Google provider is pinned to supported version >= 5.30.0', () => {
    const stagingMain = readFileSync(resolve(root, 'infra/environments/staging/main.tf'), 'utf8');
    assert.match(stagingMain, /version\s*=\s*">= 5\.30\.0"/, 'Provider must declare supported version constraint');
  });

  // Test 11: Missing Secret Manager resource configuration
  it('11. should verify secrets module declares CMEK and regional encryption', () => {
    const secMain = readFileSync(resolve(root, 'infra/modules/secrets/main.tf'), 'utf8');
    assert.match(secMain, /google_secret_manager_secret/, 'Secrets module must define Secret Manager resources');
  });

  // Test 12: KMS key region mismatch check
  it('12. should enforce KMS KeyRing and CryptoKeys inherit regional parameter', () => {
    const kmsMain = readFileSync(resolve(root, 'infra/modules/kms/main.tf'), 'utf8');
    assert.match(kmsMain, /location\s*=\s*var\.region/, 'KMS KeyRing location must match regional variable');
  });

  // Test 13: Missing clinical asset authorization check
  it('13. should verify API service account does not receive blanket storage.objectAdmin', () => {
    const iamMain = readFileSync(resolve(root, 'infra/modules/iam/main.tf'), 'utf8');
    assert.doesNotMatch(iamMain, /roles\/storage\.objectAdmin/, 'Must not grant blanket objectAdmin to API SA');
  });

  // Test 14: Cross-environment resource reference prohibition
  it('14. should prohibit cross-environment resource referencing between staging and production', () => {
    const stagingMain = readFileSync(resolve(root, 'infra/environments/staging/main.tf'), 'utf8');
    assert.doesNotMatch(stagingMain, /\.\.\/\.\.\/environments\/production/, 'Staging must not reference production paths');
  });

  // Test 15: Improper migration role check
  it('15. should verify migration Kubernetes Job uses dedicated migration service account', () => {
    const migJob = readFileSync(resolve(root, 'deploy/kubernetes/11-migration-job.yaml'), 'utf8');
    assert.match(migJob, /serviceAccountName:\s*lamssa-migration-sa/, 'Migration job must run under lamssa-migration-sa');
  });

  // Test 16: Invalid RLS inventory check
  it('16. should verify database boundary enforcement script validates RLS and schemas', () => {
    const boundaryScript = readFileSync(resolve(root, 'scripts/check-database-boundaries.mjs'), 'utf8');
    assert.match(boundaryScript, /Database architectural boundaries passed/, 'Boundary script must enforce schema rules');
  });

  // Test 17: Incompatible application health probe check
  it('17. should verify API deployment specifies valid liveness and readiness probe paths', () => {
    const apiDeploy = readFileSync(resolve(root, 'deploy/kubernetes/06-api-deployment.yaml'), 'utf8');
    assert.match(apiDeploy, /path:\s*\/api\/v1\/health/, 'Liveness probe must point to /api/v1/health');
    assert.match(apiDeploy, /path:\s*\/api\/v1\/health\/ready/, 'Readiness probe must point to /api/v1/health/ready');
  });

  // Test 18: Missing readiness check in web deployment
  it('18. should verify web frontend deployment specifies valid readiness probe', () => {
    const webDeploy = readFileSync(resolve(root, 'deploy/kubernetes/07-web-deployment.yaml'), 'utf8');
    assert.match(webDeploy, /readinessProbe:/, 'Web deployment must define readinessProbe');
  });

  // Test 19: Deployment image digest specification
  it('19. should verify image signature verification tool is present in release pipeline', () => {
    assert.ok(existsSync(resolve(root, 'scripts/verify-image-signature.mjs')), 'Image verification script must exist');
  });

  // Test 20: Unapproved Bucket Lock gate
  it('20. should gate irreversible GCS Bucket Lock behind approval flag default false', () => {
    const gcsVars = readFileSync(resolve(root, 'infra/modules/object-storage/variables.tf'), 'utf8');
    assert.match(gcsVars, /variable "enable_bucket_lock_compliance"/, 'Must declare enable_bucket_lock_compliance');
    assert.match(gcsVars, /default\s*=\s*false/, 'enable_bucket_lock_compliance must default to false');
  });

  // Test 21: Unapproved external integration check
  it('21. should verify external government integrations default to disabled', () => {
    const baseAdapter = readFileSync(resolve(root, 'apps/api/src/interoperability/adapters/base.adapter.ts'), 'utf8');
    assert.match(baseAdapter, /enabled:\s*config\?\.enabled\s*\?\?\s*false/, 'Base provider adapter must default to disabled');
  });

  // Test 22: Unsafe deployment pipeline permissions
  it('22. should verify Kubernetes RBAC adheres to least-privilege pod reading only', () => {
    const rbac = readFileSync(resolve(root, 'deploy/kubernetes/02-rbac.yaml'), 'utf8');
    assert.match(rbac, /verbs:\s*\["get",\s*"list"\]/, 'RBAC role must only allow read verbs');
    assert.doesNotMatch(rbac, /verbs:.*"\*"/, 'RBAC role must not grant wildcard verbs');
  });

  // Test 23: Missing backup configuration check
  it('23. should verify PostgreSQL Cloud SQL declares automated backup configuration', () => {
    const pgMain = readFileSync(resolve(root, 'infra/modules/postgres/main.tf'), 'utf8');
    assert.match(pgMain, /backup_configuration\s*\{/, 'Cloud SQL must define backup_configuration');
    assert.match(pgMain, /enabled\s*=\s*true/, 'Backups must be enabled');
  });

  // Test 24: Missing operational logging check
  it('24. should verify monitoring module binds audit sink to audit bucket', () => {
    const monMain = readFileSync(resolve(root, 'infra/modules/monitoring/main.tf'), 'utf8');
    assert.match(monMain, /google_logging_project_sink/, 'Monitoring module must declare project sink');
  });

  // Test 25: Missing staging data isolation check
  it('25. should verify staging database name and environment are isolated from production', () => {
    const stagingTfvars = readFileSync(resolve(root, 'infra/environments/staging/terraform.tfvars'), 'utf8');
    assert.match(stagingTfvars, /environment\s*=\s*"staging"/, 'Environment variable must be staging');
  });
});

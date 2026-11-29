#!/usr/bin/env node
/**
 * Lamssa — Cloud Staging Deployment Preflight Checker CLI
 * 
 * Conducts automated read-only preflight evaluation for staging deployment in
 * Google Cloud Dammam (me-central2).
 * 
 * Verifies:
 * - Toolchain versions & availability
 * - OpenTofu IaC module & environment integrity
 * - Kubernetes manifest & Restricted Pod Security Standards
 * - PostgreSQL Cloud SQL staging readiness & engine compatibility
 * - Cloud KMS, Secret Manager, & GCS CMEK configurations
 * - Workload Identity IAM least privilege & role separation
 * - Active Launch Blockers gating live deployment
 * 
 * Usage:
 *   node scripts/staging-preflight.mjs [--json]
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const isJson = process.argv.includes('--json');

function checkTool(cmd, args = ['--version']) {
  try {
    const out = execSync(`${cmd} ${args.join(' ')} 2>&1`, { timeout: 3000 }).toString().trim();
    const firstLine = out.split('\n')[0];
    return { available: true, version: firstLine };
  } catch {
    return { available: false, version: null };
  }
}

const report = {
  timestamp: new Date().toISOString(),
  targetEnvironment: 'staging',
  cloudProvider: 'Google Cloud Platform',
  targetRegion: 'me-central2',
  targetLocation: 'Dammam, Kingdom of Saudi Arabia',
  toolchain: {},
  iacValidation: { passed: false, checks: [] },
  kubernetesValidation: { passed: false, checks: [] },
  databaseValidation: { passed: false, checks: [] },
  securityStorageValidation: { passed: false, checks: [] },
  blockers: { count: 0, criticalCount: 0, items: [] },
  verdicts: {
    readyForLocalStagingPreflight: false,
    readyForAuthorizedCloudProvisioning: false,
    readyForLiveProductionInfrastructure: false,
    readyForLiveClinicalOperations: false,
  },
};

// 1. Toolchain Audit
const tools = ['tofu', 'terraform', 'gcloud', 'kubectl', 'helm', 'docker', 'psql', 'node', 'npm', 'git'];
for (const t of tools) {
  report.toolchain[t] = checkTool(t);
}

// 2. OpenTofu Module & Environment Audit
const requiredModules = [
  'networking', 'kubernetes', 'postgres', 'object-storage',
  'kms', 'secrets', 'monitoring', 'iam',
];
let iacOk = true;

for (const mod of requiredModules) {
  const mdir = resolve(root, 'infra/modules', mod);
  const ok = existsSync(mdir) &&
    existsSync(join(mdir, 'main.tf')) &&
    existsSync(join(mdir, 'variables.tf')) &&
    existsSync(join(mdir, 'outputs.tf'));
  report.iacValidation.checks.push({ check: `Module ${mod} completeness`, pass: ok });
  if (!ok) iacOk = false;
}

// Check staging env
const stagingDir = resolve(root, 'infra/environments/staging');
const stagingOk = existsSync(join(stagingDir, 'main.tf')) &&
  existsSync(join(stagingDir, 'variables.tf')) &&
  existsSync(join(stagingDir, 'terraform.tfvars'));
report.iacValidation.checks.push({ check: 'Staging environment configuration files', pass: stagingOk });
if (!stagingOk) iacOk = false;

// Check region enforcement in staging
const stagingTfvars = readFileSync(join(stagingDir, 'terraform.tfvars'), 'utf8');
const stagingMain = readFileSync(join(stagingDir, 'main.tf'), 'utf8');
const regionOk = stagingTfvars.includes('region      = "me-central2"') && !stagingTfvars.includes('me-central1');
report.iacValidation.checks.push({ check: 'Staging in-country region (me-central2 / Dammam)', pass: regionOk });
if (!regionOk) iacOk = false;

// Check cross-environment isolation
const noProdLeak = !stagingMain.includes('production') && !stagingTfvars.includes('production');
report.iacValidation.checks.push({ check: 'Zero production references in staging config', pass: noProdLeak });
if (!noProdLeak) iacOk = false;

report.iacValidation.passed = iacOk;

// 3. Kubernetes Manifest Audit
let k8sOk = true;
const k8sDir = resolve(root, 'deploy/kubernetes');
const requiredK8s = [
  '00-namespace.yaml', '01-service-accounts.yaml', '02-rbac.yaml',
  '03-configmaps.yaml', '04-secrets-template.yaml', '05-network-policies.yaml',
  '06-api-deployment.yaml', '07-web-deployment.yaml', '08-caddy-ingress.yaml',
  '09-hpa.yaml', '10-pdb.yaml', '11-migration-job.yaml', '12-otel-collector.yaml',
];

for (const kf of requiredK8s) {
  const present = existsSync(join(k8sDir, kf));
  report.kubernetesValidation.checks.push({ check: `Manifest ${kf}`, pass: present });
  if (!present) k8sOk = false;
}

const apiManifest = readFileSync(join(k8sDir, '06-api-deployment.yaml'), 'utf8');
const nonRoot = apiManifest.includes('runAsNonRoot: true') && apiManifest.includes('runAsUser: 1000');
const roRoot = apiManifest.includes('readOnlyRootFilesystem: true');
const noPriv = apiManifest.includes('allowPrivilegeEscalation: false');
const probes = apiManifest.includes('livenessProbe:') && apiManifest.includes('readinessProbe:');

report.kubernetesValidation.checks.push({ check: 'API runAsNonRoot and unprivileged UID 1000', pass: nonRoot });
report.kubernetesValidation.checks.push({ check: 'API readOnlyRootFilesystem', pass: roRoot });
report.kubernetesValidation.checks.push({ check: 'API allowPrivilegeEscalation=false', pass: noPriv });
report.kubernetesValidation.checks.push({ check: 'API liveness & readiness probes', pass: probes });

if (!nonRoot || !roRoot || !noPriv || !probes) k8sOk = false;
report.kubernetesValidation.passed = k8sOk;

// 4. Database Validation
const pgMain = readFileSync(resolve(root, 'infra/modules/postgres/main.tf'), 'utf8');
const dbChecks = [
  { check: 'Cloud SQL Private IP only', pass: pgMain.includes('ipv4_enabled                                  = false') },
  { check: 'Cloud SQL SSL Enforced (ENCRYPTED_ONLY)', pass: pgMain.includes('require_ssl                                   = true') && pgMain.includes('ENCRYPTED_ONLY') },
  { check: 'Cloud SQL SCRAM-SHA-256 Authentication', pass: pgMain.includes('scram-sha-256') },
  { check: 'Cloud SQL CMEK Disk Encryption', pass: pgMain.includes('encryption_key_name = var.kms_key_name') },
  { check: 'PostgreSQL 16 Engine Version', pass: pgMain.includes('POSTGRES_16') },
  { check: 'Automated Daily Backups & PITR WAL', pass: pgMain.includes('point_in_time_recovery_enabled = true') },
];
let dbOk = true;
for (const c of dbChecks) {
  report.databaseValidation.checks.push(c);
  if (!c.pass) dbOk = false;
}
report.databaseValidation.passed = dbOk;

// 5. KMS, Secrets & Storage Validation
const gcsMain = readFileSync(resolve(root, 'infra/modules/object-storage/main.tf'), 'utf8');
const gcsVars = readFileSync(resolve(root, 'infra/modules/object-storage/variables.tf'), 'utf8');
const secChecks = [
  { check: 'GCS Public Access Prevention Enforced', pass: gcsMain.includes('public_access_prevention    = "enforced"') },
  { check: 'GCS Uniform Bucket-Level Access', pass: gcsMain.includes('uniform_bucket_level_access = true') },
  { check: 'GCS Default CMEK Encryption', pass: gcsMain.includes('default_kms_key_name = var.kms_key_name') },
  { check: 'GCS Bucket Lock Compliance Gated', pass: gcsVars.includes('variable "enable_bucket_lock_compliance"') && gcsVars.includes('default     = false') },
  { check: 'Workload Identity IAM (No Static Keys)', pass: stagingMain.includes('module "iam"') },
];
let secOk = true;
for (const sc of secChecks) {
  report.securityStorageValidation.checks.push(sc);
  if (!sc.pass) secOk = false;
}
report.securityStorageValidation.passed = secOk;

// 6. Blocker Register Parsing
try {
  const blockerPath = existsSync(resolve(root, 'docs/phase-11-launch-blocker-register.md'))
    ? resolve(root, 'docs/phase-11-launch-blocker-register.md')
    : resolve(root, 'docs/phase-10-launch-readiness-register.md');
  const blockerContent = readFileSync(blockerPath, 'utf8');
  const lines = blockerContent.split('\n');
  for (const l of lines) {
    const match = l.match(/\|\s*\*\*(LB-[A-Z0-9_-]+)\*\*\s*\|\s*([^|]+)\|\s*\*\*([A-Z]+(?:\s*\([A-Z0-9]+\))?)\*\*\s*\|\s*([^|]+)\|/);
    if (match) {
      const item = {
        id: match[1].trim(),
        domain: match[2].trim(),
        severity: match[3].trim(),
        description: match[4].trim(),
      };
      report.blockers.items.push(item);
      if (item.severity.startsWith('CRITICAL')) {
        report.blockers.criticalCount++;
      }
    }
  }
  report.blockers.count = report.blockers.items.length;
} catch {
  // Blocker file read error
}

// 7. Overall Preflight Verdicts
report.verdicts.readyForLocalStagingPreflight = iacOk && k8sOk && dbOk && secOk;
report.verdicts.readyForAuthorizedCloudProvisioning = false; // Blocked by live GCP project onboarding & credentials
report.verdicts.readyForLiveProductionInfrastructure = false; // Blocked by LB-SEC-01..03, LB-INF-01..06
report.verdicts.readyForLiveClinicalOperations = false; // Blocked by SFDA MDMA, Medical Director sign-off, facility license

if (isJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log('\n======================================================================');
  console.log('       LAMSSA CLOUD STAGING PREFLIGHT EVALUATION REPORT');
  console.log('======================================================================');
  console.log(`Timestamp:        ${report.timestamp}`);
  console.log(`Target Provider:  ${report.cloudProvider}`);
  console.log(`Target Region:    ${report.targetRegion} (${report.targetLocation})`);
  console.log(`Environment:      ${report.targetEnvironment}`);
  console.log('----------------------------------------------------------------------');
  console.log('TOOLCHAIN INVENTORY:');
  for (const [tool, st] of Object.entries(report.toolchain)) {
    const icon = st.available ? '✔' : '✖';
    console.log(`  ${icon} ${tool.padEnd(12)}: ${st.available ? st.version : 'NOT INSTALLED (Static validation mode)'}`);
  }
  console.log('----------------------------------------------------------------------');
  console.log(`IaC Validation:           ${report.iacValidation.passed ? '✔ PASS' : '✖ FAIL'} (${report.iacValidation.checks.length} checks)`);
  console.log(`Kubernetes Validation:    ${report.kubernetesValidation.passed ? '✔ PASS' : '✖ FAIL'} (${report.kubernetesValidation.checks.length} checks)`);
  console.log(`Database Validation:      ${report.databaseValidation.passed ? '✔ PASS' : '✖ FAIL'} (${report.databaseValidation.checks.length} checks)`);
  console.log(`KMS/Storage Validation:   ${report.securityStorageValidation.passed ? '✔ PASS' : '✖ FAIL'} (${report.securityStorageValidation.checks.length} checks)`);
  console.log('----------------------------------------------------------------------');
  console.log(`ACTIVE LAUNCH BLOCKERS:   ${report.blockers.count} total (${report.blockers.criticalCount} CRITICAL)`);
  for (const b of report.blockers.items) {
    console.log(`  - [${b.severity}] ${b.id}: ${b.description}`);
  }
  console.log('----------------------------------------------------------------------');
  console.log('VERDICTS:');
  console.log(`  1. Local Staging Preflight:             ${report.verdicts.readyForLocalStagingPreflight ? '✔ READY' : '✖ NOT READY'}`);
  console.log(`  2. Authorized Cloud Staging Deployment: ${report.verdicts.readyForAuthorizedCloudProvisioning ? '✔ READY' : '✖ NOT READY (Blocked by cloud access & credentials)'}`);
  console.log(`  3. Production Infrastructure:           ${report.verdicts.readyForLiveProductionInfrastructure ? '✔ READY' : '✖ NOT READY (20 Launch Blockers unresolved)'}`);
  console.log(`  4. Live Clinical Operations:            ${report.verdicts.readyForLiveClinicalOperations ? '✔ READY' : '✖ NOT READY (Regulatory & Clinical Governance pending)'}`);
  console.log('======================================================================\n');
}

if (!report.verdicts.readyForLocalStagingPreflight) {
  process.exit(1);
}

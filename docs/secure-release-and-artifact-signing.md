# Lamssa — Secure Release Automation, SBOM & Container Image Signing

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Audience:** DevSecOps Engineers, Release Engineers, Security Compliance Officers

---

## 1. Overview & Supply Chain Security Objectives

Lamssa enforces software supply chain integrity from source code commit through container deployment, adhering to SLSA (Supply-chain Levels for Software Artifacts) framework principles:

- **Hermetic & Reproducible Builds:** Multi-stage Docker builds pinned to explicit immutable base digests (`node:24.21.0-bookworm-slim`, `nginx-unprivileged:1.28.0-alpine`).
- **Software Bill of Materials (SBOM):** Standard CycloneDX JSON document (`docs/sbom.cyclonedx.json`) generated for every release artifact.
- **Cryptographic Image Signing:** Container image manifests signed using Cosign (ECDSA P-256) with public key verification before deployment.
- **Migration Safety Gate:** Prisma schema migrations verified linearly (001–047) without destructive `DROP` operations.

---

## 2. Release Pipeline Verification (`.github/workflows/release-verification.yml`)

The automated release verification pipeline executes:

1. **Boundary & Dependency Audit:**
   ```bash
   npm audit --omit=dev --audit-level=high
   npm run check:boundaries
   npm run check:deployment
   ```
2. **Database Migration Verification:**
   Validates all 47 migrations sequentially against fresh PostgreSQL instances.
3. **Disaster Recovery Drill:**
   Executes `scripts/dr-restore.mjs --drill` and `scripts/verify-recovery-consistency.mjs`.
4. **Supply Chain Provenance Verification:**
   Executes `scripts/verify-image-signature.mjs` to authenticate container image digests and CycloneDX SBOM components.

---

## 3. Image Verification Tool (`scripts/verify-image-signature.mjs`)

The standalone verification tool verifies container artifacts:

```bash
node scripts/verify-image-signature.mjs \
  --image="ghcr.io/lamssa/api:v0.1.0" \
  --digest="sha256:25049bbb5c223d3e9f6b0e6c4cd45a3e77f44221eb873fa9983914afb14bf33b" \
  --sig="<ecdsa-signature-hex>" \
  --pubkey="deploy/cosign/cosign.pub" \
  --sbom="docs/sbom.cyclonedx.json"
```

### Verification Criteria:
- **Digest Format:** Must begin with valid `sha256:` prefix.
- **ECDSA Verification:** Verifies payload `${imageRef}@${imageDigest}` against public key.
- **SBOM Validation:** Validates CycloneDX / SPDX format and checks dependency component inventory.

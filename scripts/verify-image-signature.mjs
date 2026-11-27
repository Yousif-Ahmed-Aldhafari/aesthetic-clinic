#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createVerify, createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '..');

export function verifyImageSignature(input) {
  const issues = [];
  let signatureVerified = false;
  let sbomVerified = false;
  let sbomComponentCount = 0;

  // 1. Verify image digest format
  if (!input.imageDigest || !input.imageDigest.startsWith('sha256:')) {
    issues.push('Invalid image digest format: must start with sha256:');
  }

  // 2. Cryptographic signature check
  if (input.signatureHex && input.publicKeyPem) {
    try {
      const verifier = createVerify('SHA256');
      verifier.update(`${input.imageRef}@${input.imageDigest}`);
      verifier.end();
      const bufSig = Buffer.from(input.signatureHex, 'hex');
      const verified = verifier.verify(input.publicKeyPem, bufSig);
      if (verified) {
        signatureVerified = true;
      } else {
        issues.push('Cosign ECDSA signature verification failed against public key');
      }
    } catch (err) {
      issues.push(`Signature verification exception: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else if (!input.signatureHex) {
    issues.push('Cosign image signature not provided');
  }

  // 3. SBOM verification
  if (input.sbomPath) {
    const fullSbomPath = resolve(root, input.sbomPath);
    if (!existsSync(fullSbomPath)) {
      issues.push(`Declared SBOM file missing at path: ${input.sbomPath}`);
    } else {
      try {
        const rawSbom = readFileSync(fullSbomPath, 'utf8');
        const sbom = JSON.parse(rawSbom);
        if (sbom.bomFormat === 'CycloneDX' || sbom.spdxVersion) {
          sbomVerified = true;
          sbomComponentCount = sbom.components?.length || sbom.packages?.length || 0;
        } else {
          issues.push('Unrecognized SBOM format: must be CycloneDX or SPDX JSON');
        }
      } catch (err) {
        issues.push(`Corrupt SBOM JSON: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } else {
    issues.push('SBOM path not specified');
  }

  return {
    isValid: issues.length === 0,
    imageRef: input.imageRef,
    imageDigest: input.imageDigest,
    signatureVerified,
    sbomVerified,
    sbomComponentCount,
    issues,
    verifiedAt: new Date().toISOString(),
  };
}

export function parseArgs(args = process.argv.slice(2)) {
  const options = {
    imageRef: 'ghcr.io/lamssa/api:latest',
    imageDigest: '',
    signatureHex: '',
    publicKeyPem: '',
    sbomPath: '',
  };

  for (const arg of args) {
    if (arg.startsWith('--image=')) options.imageRef = arg.slice(8);
    else if (arg.startsWith('--digest=')) options.imageDigest = arg.slice(9);
    else if (arg.startsWith('--sig=')) options.signatureHex = arg.slice(6);
    else if (arg.startsWith('--pubkey=')) options.publicKeyPem = readFileSync(resolve(root, arg.slice(9)), 'utf8');
    else if (arg.startsWith('--sbom=')) options.sbomPath = arg.slice(7);
  }
  return options;
}

if (process.argv[1] && process.argv[1].endsWith('verify-image-signature.mjs')) {
  const options = parseArgs();
  const res = verifyImageSignature(options);
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.isValid ? 0 : 1);
}

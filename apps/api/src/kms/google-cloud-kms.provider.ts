import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { Environment } from '../config/environment.js';
import type { KeyWrappingResult, KmsHealthReport, KmsProvider } from './kms.types.js';

export class GoogleKmsError extends Error {
  constructor(message: string, public readonly status?: number, public readonly cause?: unknown) {
    super(message);
    this.name = 'GoogleKmsError';
  }
}

export class KmsKeyDisabledError extends GoogleKmsError {
  constructor(keyName: string) {
    super(`Google Cloud KMS key is DISABLED: ${keyName}`, 400);
    this.name = 'KmsKeyDisabledError';
  }
}

export class KmsKeyRevokedError extends GoogleKmsError {
  constructor(keyName: string) {
    super(`Google Cloud KMS key is DESTROYED/REVOKED: ${keyName}`, 400);
    this.name = 'KmsKeyRevokedError';
  }
}

export class KmsPermissionDeniedError extends GoogleKmsError {
  constructor(keyName: string) {
    super(`Permission denied accessing Google Cloud KMS key: ${keyName}`, 403);
    this.name = 'KmsPermissionDeniedError';
  }
}

export class KmsNotFoundError extends GoogleKmsError {
  constructor(keyName: string) {
    super(`Google Cloud KMS key not found: ${keyName}`, 404);
    this.name = 'KmsNotFoundError';
  }
}

// CRC32C (Castagnoli polynomial 0x82F63B78) lookup table
const CRC32C_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0x82f63b78 ^ (c >>> 1) : c >>> 1;
  }
  CRC32C_TABLE[i] = c >>> 0;
}

export function computeCrc32c(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32C_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface GoogleKmsTransport {
  encrypt(keyName: string, plaintext: Buffer, aad?: Buffer): Promise<{ ciphertext: Buffer; keyVersion?: string }>;
  decrypt(keyName: string, ciphertext: Buffer, aad?: Buffer): Promise<{ plaintext: Buffer; keyVersion?: string }>;
  getKeyStatus(keyName: string): Promise<{ state: string; protectionLevel: string }>;
}

@Injectable()
export class GoogleCloudKmsProvider implements KmsProvider {
  public readonly providerName = 'google-cloud-kms';

  private readonly projectId: string;
  private readonly location: string;
  private readonly keyRing: string;
  private readonly defaultCryptoKey: string;
  private readonly endpoint: string;
  private customTransport?: GoogleKmsTransport;

  constructor(private readonly config: ConfigService<Environment, true>) {
    this.projectId =
      this.config.get('GCP_PROJECT_ID', { infer: true }) ||
      process.env.GCP_PROJECT_ID ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      'lamssa-cloud';
    this.location =
      this.config.get('GCP_KMS_LOCATION', { infer: true }) ||
      process.env.GCP_KMS_LOCATION ||
      'me-central2';
    this.keyRing =
      this.config.get('GCP_KMS_KEY_RING', { infer: true }) ||
      process.env.GCP_KMS_KEY_RING ||
      'production-lamssa-keyring';
    this.defaultCryptoKey =
      this.config.get('GCP_KMS_CRYPTO_KEY', { infer: true }) ||
      process.env.GCP_KMS_CRYPTO_KEY ||
      'production-lamssa-database-kek';
    this.endpoint =
      this.config.get('GCP_KMS_ENDPOINT', { infer: true }) ||
      process.env.GCP_KMS_ENDPOINT ||
      'https://cloudkms.googleapis.com';
  }

  setTransport(transport: GoogleKmsTransport): void {
    this.customTransport = transport;
  }

  canonicalKeyName(keyId: string): string {
    if (keyId.startsWith('projects/')) {
      return keyId;
    }
    const cleanKey = keyId.replace(/^lamssa\//, '').replace(/\//g, '-');
    return `projects/${this.projectId}/locations/${this.location}/keyRings/${this.keyRing}/cryptoKeys/${cleanKey || this.defaultCryptoKey}`;
  }

  private parseGoogleKmsError(keyName: string, status: number, errorText: string): Error {
    let message = errorText;
    let googleStatus = '';
    try {
      const parsed = JSON.parse(errorText);
      if (parsed.error) {
        message = parsed.error.message || errorText;
        googleStatus = parsed.error.status || '';
      }
    } catch {
      // Non-JSON error text
    }

    if (status === 403 || googleStatus === 'PERMISSION_DENIED') {
      return new KmsPermissionDeniedError(keyName);
    }
    if (status === 404 || googleStatus === 'NOT_FOUND') {
      return new KmsNotFoundError(keyName);
    }
    if (
      status === 400 &&
      (googleStatus === 'FAILED_PRECONDITION' ||
        message.includes('DISABLED') ||
        message.includes('not enabled'))
    ) {
      return new KmsKeyDisabledError(keyName);
    }
    if (
      status === 400 &&
      (message.includes('DESTROYED') ||
        message.includes('REVOKED') ||
        message.includes('DESTROY_SCHEDULED'))
    ) {
      return new KmsKeyRevokedError(keyName);
    }
    if (googleStatus === 'INVALID_ARGUMENT') {
      return new GoogleKmsError(`Invalid argument for KMS key ${keyName}: ${message}`, 400);
    }
    return new GoogleKmsError(`Cloud KMS failed: HTTP ${status} - ${message}`, status);
  }

  async wrapKey(keyId: string, plaintextDek: Buffer): Promise<KeyWrappingResult> {
    if (!plaintextDek || plaintextDek.length !== 32) {
      throw new GoogleKmsError('Plaintext DEK must be exactly 32 bytes (256-bit)');
    }

    const keyName = this.canonicalKeyName(keyId);
    const aad = Buffer.from(keyName, 'utf8');

    try {
      if (this.customTransport) {
        const result = await this.customTransport.encrypt(keyName, plaintextDek, aad);
        return {
          keyId,
          wrappedKey: result.ciphertext.toString('base64'),
          algorithm: 'AES_256_GCM',
        };
      }

      // Check if simulated emulator mode is active
      const isSimulated = process.env.KMS_GCP_SIMULATE === 'true' || this.endpoint.includes('localhost') || this.endpoint.includes('127.0.0.1');
      if (isSimulated) {
        const simKek = Buffer.from(hkdfSync('sha256', Buffer.from(keyName, 'utf8'), 'salt-sim', 'gcp-kms-sim', 32));
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', simKek, iv);
        cipher.setAAD(aad);
        const ciphertext = Buffer.concat([cipher.update(plaintextDek), cipher.final()]);
        const tag = cipher.getAuthTag();
        simKek.fill(0);
        return {
          keyId,
          wrappedKey: ciphertext.toString('base64'),
          algorithm: 'AES_256_GCM',
          iv: iv.toString('hex'),
          tag: tag.toString('hex'),
        };
      }

      // Live Google Cloud KMS HTTP call with CRC32C verification
      const plaintextCrc32c = computeCrc32c(plaintextDek);
      const url = `${this.endpoint}/v1/${keyName}:encrypt`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-User-Project': this.projectId,
        },
        body: JSON.stringify({
          plaintext: plaintextDek.toString('base64'),
          additionalAuthenticatedData: aad.toString('base64'),
          plaintextCrc32c: { value: String(plaintextCrc32c) },
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw this.parseGoogleKmsError(keyName, response.status, errorText);
      }

      const body = (await response.json()) as {
        name?: string;
        ciphertext: string;
        ciphertextCrc32c?: { value: string };
        verifiedPlaintextCrc32c?: boolean;
      };

      if (body.verifiedPlaintextCrc32c === false) {
        throw new GoogleKmsError('Google Cloud KMS indicated plaintext CRC32C checksum mismatch');
      }

      const ciphertextBuffer = Buffer.from(body.ciphertext, 'base64');
      if (body.ciphertextCrc32c?.value) {
        const computedCiphertextCrc = computeCrc32c(ciphertextBuffer);
        if (computedCiphertextCrc !== Number(body.ciphertextCrc32c.value)) {
          throw new GoogleKmsError('Google Cloud KMS ciphertext CRC32C checksum mismatch');
        }
      }

      return {
        keyId,
        wrappedKey: body.ciphertext,
        algorithm: 'AES_256_GCM',
      };
    } catch (err) {
      if (err instanceof GoogleKmsError) throw err;
      throw new GoogleKmsError(`Cloud KMS wrap failed: ${err instanceof Error ? err.message : String(err)}`, 500, err);
    }
  }

  async unwrapKey(keyId: string, wrapping: KeyWrappingResult): Promise<Buffer> {
    if (!wrapping.wrappedKey) {
      throw new GoogleKmsError('Malformed key wrapping result: missing wrappedKey ciphertext');
    }

    const keyName = this.canonicalKeyName(keyId);
    const aad = Buffer.from(keyName, 'utf8');

    try {
      if (this.customTransport) {
        const result = await this.customTransport.decrypt(keyName, Buffer.from(wrapping.wrappedKey, 'base64'), aad);
        return result.plaintext;
      }

      const isSimulated = process.env.KMS_GCP_SIMULATE === 'true' || this.endpoint.includes('localhost') || this.endpoint.includes('127.0.0.1');
      if (isSimulated) {
        if (!wrapping.iv || !wrapping.tag) {
          throw new GoogleKmsError('Simulated wrap missing IV or auth tag');
        }
        const simKek = Buffer.from(hkdfSync('sha256', Buffer.from(keyName, 'utf8'), 'salt-sim', 'gcp-kms-sim', 32));
        const decipher = createDecipheriv('aes-256-gcm', simKek, Buffer.from(wrapping.iv, 'hex'));
        decipher.setAAD(aad);
        decipher.setAuthTag(Buffer.from(wrapping.tag, 'hex'));
        const plaintext = Buffer.concat([decipher.update(Buffer.from(wrapping.wrappedKey, 'base64')), decipher.final()]);
        simKek.fill(0);
        return plaintext;
      }

      const ciphertextBuffer = Buffer.from(wrapping.wrappedKey, 'base64');
      const ciphertextCrc32c = computeCrc32c(ciphertextBuffer);

      const url = `${this.endpoint}/v1/${keyName}:decrypt`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-User-Project': this.projectId,
        },
        body: JSON.stringify({
          ciphertext: wrapping.wrappedKey,
          additionalAuthenticatedData: aad.toString('base64'),
          ciphertextCrc32c: { value: String(ciphertextCrc32c) },
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw this.parseGoogleKmsError(keyName, response.status, errorText);
      }

      const body = (await response.json()) as {
        plaintext: string;
        plaintextCrc32c?: { value: string };
      };

      const plaintextBuffer = Buffer.from(body.plaintext, 'base64');
      if (body.plaintextCrc32c?.value) {
        const computedPlaintextCrc = computeCrc32c(plaintextBuffer);
        if (computedPlaintextCrc !== Number(body.plaintextCrc32c.value)) {
          throw new GoogleKmsError('Google Cloud KMS plaintext CRC32C checksum mismatch during unwrap');
        }
      }

      return plaintextBuffer;
    } catch (err) {
      if (err instanceof GoogleKmsError) throw err;
      throw new GoogleKmsError(`Cloud KMS unwrap failed: ${err instanceof Error ? err.message : String(err)}`, 500, err);
    }
  }

  async healthCheck(): Promise<KmsHealthReport> {
    const start = performance.now();
    const keyName = this.canonicalKeyName(this.defaultCryptoKey);

    try {
      if (this.customTransport) {
        const status = await this.customTransport.getKeyStatus(keyName);
        return {
          ok: status.state === 'ENABLED',
          provider: this.providerName,
          activeKeyId: keyName,
          activeKeyVersion: 1,
          activeKeyState: status.state === 'ENABLED' ? 'ACTIVE' : 'DISABLED',
          latencyMs: Math.round((performance.now() - start) * 100) / 100,
          details: { protectionLevel: status.protectionLevel },
        };
      }

      // Quick roundtrip verification using a temporary 32-byte DEK
      const testDek = randomBytes(32);
      const wrapped = await this.wrapKey(keyName, testDek);
      const unwrapped = await this.unwrapKey(keyName, wrapped);
      const matches = testDek.equals(unwrapped);
      testDek.fill(0);
      unwrapped.fill(0);

      const latencyMs = Math.round((performance.now() - start) * 100) / 100;
      return {
        ok: matches,
        provider: this.providerName,
        activeKeyId: keyName,
        activeKeyVersion: 1,
        activeKeyState: matches ? 'ACTIVE' : 'DISABLED',
        latencyMs,
        details: { region: this.location },
      };
    } catch (err) {
      const latencyMs = Math.round((performance.now() - start) * 100) / 100;
      return {
        ok: false,
        provider: this.providerName,
        activeKeyId: keyName,
        activeKeyVersion: null,
        activeKeyState: null,
        latencyMs,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}

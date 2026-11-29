/**
 * ZATCA E-Invoicing Phase 2 Cryptographic Engine
 * Implements:
 * 1. SHA-256 canonical invoice hashing
 * 2. ECDSA signature with secp256k1 curve
 * 3. Tag-Length-Value (TLV) QR code generator (Tags 1–9)
 * 4. Previous Invoice Hash (PIH) sequential chaining
 */

import {
  createHash,
  createSign,
  createVerify,
  generateKeyPairSync,
} from 'node:crypto';
import type { ZatcaCanonicalInvoice, ZatcaTlvTags } from './zatca-ubl21.types.js';

export class ZatcaCryptoService {
  /**
   * Seed PIH value for the very first invoice in a clinic ledger (ICV = 1).
   * ZATCA defines this as the Base64 representation of SHA-256 hash of '0'.
   */
  public static readonly INITIAL_PIH_SEED = createHash('sha256').update('0', 'utf8').digest('base64');

  /**
   * Deterministically orders and serializes a canonical invoice structure
   */
  static canonicalize(invoice: ZatcaCanonicalInvoice): string {
    const canonicalStringify = (val: unknown): string => {
      if (val === null || typeof val !== 'object') return JSON.stringify(val);
      if (Array.isArray(val)) return `[${val.map(canonicalStringify).join(',')}]`;
      const sortedKeys = Object.keys(val as Record<string, unknown>).sort();
      return `{${sortedKeys.map((k) => `${JSON.stringify(k)}:${canonicalStringify((val as Record<string, unknown>)[k])}`).join(',')}}`;
    };
    return canonicalStringify(invoice);
  }

  /**
   * Computes the Base64 SHA-256 hash of the canonical invoice
   */
  static computeInvoiceHash(invoice: ZatcaCanonicalInvoice): string {
    const canonical = this.canonicalize(invoice);
    return createHash('sha256').update(canonical, 'utf8').digest('base64');
  }

  /**
   * Generates a compliant ECDSA secp256k1 keypair for Phase 2 CSID onboarded signing
   */
  static generateSecp256k1KeyPair(): { privateKeyPem: string; publicKeyPem: string; publicKeyRawBase64: string } {
    const { privateKey, publicKey } = generateKeyPairSync('ec', {
      namedCurve: 'secp256k1',
    });

    const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    const publicKeyDer = publicKey.export({ type: 'spki', format: 'der' });
    const publicKeyRawBase64 = publicKeyDer.toString('base64');

    return { privateKeyPem, publicKeyPem, publicKeyRawBase64 };
  }

  /**
   * Signs the invoice hash with an ECDSA secp256k1 private key
   * Returns Base64-encoded digital signature
   */
  static signHash(hashBase64: string, privateKeyPem: string): string {
    const signer = createSign('SHA256');
    signer.update(hashBase64, 'utf8');
    signer.end();
    return signer.sign(privateKeyPem, 'base64');
  }

  /**
   * Verifies an ECDSA digital signature over an invoice hash
   */
  static verifySignature(hashBase64: string, signatureBase64: string, publicKeyPem: string): boolean {
    try {
      const verifier = createVerify('SHA256');
      verifier.update(hashBase64, 'utf8');
      verifier.end();
      return verifier.verify(publicKeyPem, signatureBase64, 'base64');
    } catch {
      return false;
    }
  }

  /**
   * Encodes TLV (Tag-Length-Value) structure as specified in ZATCA E-Invoicing Standard
   * Tag 1: Seller's Name (UTF-8)
   * Tag 2: Seller's VAT Number (UTF-8)
   * Tag 3: Timestamp (UTF-8)
   * Tag 4: Invoice Total with VAT (UTF-8)
   * Tag 5: VAT Total (UTF-8)
   * Tag 6: Invoice Hash (Base64 or Raw bytes)
   * Tag 7: ECDSA Signature (Base64 or Raw bytes)
   * Tag 8: ECDSA Public Key (Base64 or Raw bytes)
   * Tag 9: Certificate Stamp Signature (Base64 or Raw bytes)
   */
  static encodeTlv(tags: Partial<ZatcaTlvTags>): string {
    const buffers: Buffer[] = [];

    const sortedTagKeys = Object.keys(tags)
      .map(Number)
      .sort((a, b) => a - b);

    for (const tagNum of sortedTagKeys) {
      const val = tags[tagNum as keyof ZatcaTlvTags];
      if (val === undefined || val === null) continue;

      let valBuf: Buffer;
      if (Buffer.isBuffer(val)) {
        valBuf = val;
      } else if (typeof val === 'string') {
        valBuf = Buffer.from(val, 'utf8');
      } else {
        valBuf = Buffer.from(String(val), 'utf8');
      }

      // Tag: 1 byte
      const tagBuf = Buffer.from([tagNum]);
      // Length: 1 or 2 bytes per ASN.1 / TLV (values < 128 use 1 byte, values >= 128 use multibyte length)
      let lenBuf: Buffer;
      if (valBuf.length < 128) {
        lenBuf = Buffer.from([valBuf.length]);
      } else if (valBuf.length <= 255) {
        lenBuf = Buffer.from([0x81, valBuf.length]);
      } else {
        lenBuf = Buffer.from([0x82, (valBuf.length >> 8) & 0xff, valBuf.length & 0xff]);
      }

      buffers.push(tagBuf, lenBuf, valBuf);
    }

    const fullBuffer = Buffer.concat(buffers);
    return fullBuffer.toString('base64');
  }

  /**
   * Decodes a TLV Base64 payload into tag-value pairs
   */
  static decodeTlv(tlvBase64: string): Record<number, string> {
    const buf = Buffer.from(tlvBase64, 'base64');
    const result: Record<number, string> = {};
    let offset = 0;

    while (offset < buf.length) {
      const tag = buf.readUInt8(offset);
      offset += 1;

      let len = buf.readUInt8(offset);
      offset += 1;

      if (len === 0x81) {
        len = buf.readUInt8(offset);
        offset += 1;
      } else if (len === 0x82) {
        len = (buf.readUInt8(offset) << 8) | buf.readUInt8(offset + 1);
        offset += 2;
      }

      const val = buf.subarray(offset, offset + len).toString('utf8');
      result[tag] = val;
      offset += len;
    }

    return result;
  }

  /**
   * Verifies the cryptographic chaining between two consecutive invoices
   */
  static verifyChaining(
    previousInvoice: ZatcaCanonicalInvoice,
    currentInvoice: ZatcaCanonicalInvoice
  ): { valid: boolean; error?: string } {
    if (currentInvoice.icv !== previousInvoice.icv + 1) {
      return {
        valid: false,
        error: `ICV sequence break: previous was ${previousInvoice.icv}, current is ${currentInvoice.icv} (must be +1)`,
      };
    }

    const expectedPih = this.computeInvoiceHash(previousInvoice);
    if (currentInvoice.pih !== expectedPih) {
      return {
        valid: false,
        error: `PIH mismatch: current invoice PIH does not match SHA-256 hash of previous invoice`,
      };
    }

    return { valid: true };
  }
}

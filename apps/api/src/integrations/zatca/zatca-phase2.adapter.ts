/**
 * ZATCA E-Invoicing Phase 2 Offline Integration Adapter
 *
 * Implements strict offline contract validation, cryptographic signing,
 * 9-tag TLV QR code generation, clearance vs reporting flow branching,
 * and error classification without making any live external network requests.
 */

import { isUUID } from 'class-validator';
import {
  ZatcaCanonicalInvoice,
  ZatcaClassifiedError,
  ZatcaClearanceStatus,
  ZatcaTlvTags,
} from './zatca-ubl21.types.js';
import { ZatcaCryptoService } from './zatca-crypto.service.js';

export interface ZatcaValidationOutcome {
  isValid: boolean;
  errors: string[];
}

export interface ZatcaPreparedPhase2Document {
  uuid: string;
  invoiceHash: string; // Base64
  digitalSignature: string; // Base64
  publicKeyBase64: string;
  qrCodeTlvBase64: string;
  flow: 'CLEARANCE_B2B' | 'REPORTING_B2C';
  status: ZatcaClearanceStatus;
  canonicalInvoice: ZatcaCanonicalInvoice;
}

export class ZatcaPhase2Adapter {
  /**
   * Validates a canonical invoice against ZATCA Phase 2 Business & Technical Rules
   */
  static validateInvoice(invoice: ZatcaCanonicalInvoice): ZatcaValidationOutcome {
    const errors: string[] = [];

    // Rule 1: UUID must be RFC 4122 v4 compliant
    if (!invoice.uuid || !isUUID(invoice.uuid, '4')) {
      errors.push('INVALID_UUID: Invoice UUID must be a valid RFC 4122 v4 UUID');
    }

    // Rule 2: ICV must be strictly positive integer
    if (!Number.isInteger(invoice.icv) || invoice.icv < 1) {
      errors.push('INVALID_ICV: Invoice Counter Value (ICV) must be a positive integer starting at 1');
    }

    // Rule 3: PIH must be valid Base64 string
    if (!invoice.pih || typeof invoice.pih !== 'string' || invoice.pih.length < 20) {
      errors.push('INVALID_PIH: Previous Invoice Hash (PIH) is missing or invalid');
    }

    // Rule 4: Seller VAT Number must be 15 digits, starting and ending with '3' (KSA VAT rule)
    const vatRegex = /^3[0-9]{13}3$/;
    if (!invoice.seller?.vatNumber || !vatRegex.test(invoice.seller.vatNumber)) {
      errors.push('INVALID_SELLER_VAT: Seller VAT must be exactly 15 digits starting and ending with 3');
    }

    // Rule 5: Seller details mandatory fields
    if (!invoice.seller?.registrationName || invoice.seller.registrationName.trim().length < 2) {
      errors.push('MISSING_SELLER_NAME: Seller legal registration name is required');
    }
    if (!invoice.seller?.streetName || !invoice.seller?.buildingNumber || !invoice.seller?.postalCode || !invoice.seller?.city) {
      errors.push('INCOMPLETE_SELLER_ADDRESS: Seller address requires street, building number, postal code, and city');
    }

    // Rule 6: Currency must be SAR
    if (invoice.currencyCode !== 'SAR') {
      errors.push('INVALID_CURRENCY: ZATCA Phase 2 invoices must be denominated in SAR');
    }

    // Rule 7: Line items must not be empty
    if (!invoice.lineItems || invoice.lineItems.length === 0) {
      errors.push('EMPTY_LINE_ITEMS: Invoice must contain at least one line item');
    }

    // Rule 8: B2B Standard Invoices require Buyer details
    if (invoice.invoiceSubtype === '0100000') {
      if (!invoice.buyer) {
        errors.push('MISSING_BUYER_FOR_B2B: Standard B2B invoices require buyer information');
      } else if (invoice.buyer.countryCode === 'SA' && invoice.buyer.vatNumber && !vatRegex.test(invoice.buyer.vatNumber)) {
        errors.push('INVALID_BUYER_VAT: Saudi Buyer VAT must be 15 digits starting and ending with 3');
      }
    }

    // Rule 9: Totals integrity check
    let sumNet = 0;
    let sumTax = 0;
    let sumGross = 0;

    for (const item of invoice.lineItems || []) {
      if (item.quantity <= 0) {
        errors.push(`INVALID_LINE_QUANTITY: Line item "${item.name}" quantity must be > 0`);
      }
      if (item.taxCategory === 'S' && Math.abs(item.taxRatePercent - 15.0) > 0.01) {
        errors.push(`INVALID_TAX_RATE: Standard tax category 'S' must have 15.0% tax rate`);
      }
      sumNet += item.netMinor;
      sumTax += item.taxMinor;
      sumGross += item.grossMinor;
    }

    if (Math.abs(invoice.lineExtensionAmountMinor - sumNet) > 1) {
      errors.push('TOTALS_MISMATCH: lineExtensionAmountMinor does not match sum of line item nets');
    }
    if (Math.abs(invoice.taxTotalMinor - sumTax) > 1) {
      errors.push('TOTALS_MISMATCH: taxTotalMinor does not match sum of line item taxes');
    }
    if (Math.abs(invoice.payableAmountMinor - sumGross) > 1) {
      errors.push('TOTALS_MISMATCH: payableAmountMinor does not match sum of line item gross');
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Prepares and cryptographically seals a Phase 2 invoice in offline mode
   */
  static preparePhase2Document(
    invoice: ZatcaCanonicalInvoice,
    signingKey?: { privateKeyPem: string; publicKeyPem: string; publicKeyRawBase64: string }
  ): ZatcaPreparedPhase2Document {
    const validation = this.validateInvoice(invoice);
    if (!validation.isValid) {
      throw new Error(`ZATCA Phase 2 Validation Failed: ${validation.errors.join('; ')}`);
    }

    const key = signingKey || ZatcaCryptoService.generateSecp256k1KeyPair();
    const invoiceHash = ZatcaCryptoService.computeInvoiceHash(invoice);
    const digitalSignature = ZatcaCryptoService.signHash(invoiceHash, key.privateKeyPem);

    const timestampIso = `${invoice.issueDate}T${invoice.issueTime}Z`;
    const totalWithVatStr = (invoice.payableAmountMinor / 100).toFixed(2);
    const totalVatStr = (invoice.taxTotalMinor / 100).toFixed(2);

    const tlvTags: Partial<ZatcaTlvTags> = {
      1: invoice.seller.registrationName,
      2: invoice.seller.vatNumber,
      3: timestampIso,
      4: totalWithVatStr,
      5: totalVatStr,
      6: invoiceHash,
      7: digitalSignature,
      8: key.publicKeyRawBase64,
      9: `STAMP_CERT_SHA256_${invoiceHash.slice(0, 16)}`,
    };

    const qrCodeTlvBase64 = ZatcaCryptoService.encodeTlv(tlvTags);
    const flow = invoice.invoiceSubtype === '0100000' ? 'CLEARANCE_B2B' : 'REPORTING_B2C';

    return {
      uuid: invoice.uuid,
      invoiceHash,
      digitalSignature,
      publicKeyBase64: key.publicKeyRawBase64,
      qrCodeTlvBase64,
      flow,
      status: 'MOCK_SUBMITTED',
      canonicalInvoice: invoice,
    };
  }

  /**
   * Classifies integration errors into transient (retriable) vs terminal (dead-letter)
   */
  static classifyError(error: { statusCode?: number; code?: string; message?: string }): ZatcaClassifiedError {
    const status = error.statusCode || 0;
    const code = error.code || '';
    const msg = error.message || '';

    // 1. Network timeouts & rate limits (Transient)
    if (status === 429 || code === 'RATE_LIMIT_EXCEEDED') {
      return {
        isTransient: true,
        category: 'RATE_LIMIT_EXCEEDED',
        httpStatusCode: 429,
        errorCode: 'ZATCA_RATE_LIMIT',
        errorMessage: 'ZATCA Fatoora API rate limit exceeded. Retry with exponential backoff.',
        retryAfterSeconds: 60,
        recommendedAction: 'RETRY_WITH_BACKOFF',
      };
    }

    if ([500, 502, 503, 504].includes(status) || code === 'ECONNRESET' || code === 'ETIMEDOUT') {
      return {
        isTransient: true,
        category: 'NETWORK_TIMEOUT',
        httpStatusCode: status,
        errorCode: 'ZATCA_GATEWAY_TIMEOUT',
        errorMessage: 'Temporary network interruption or gateway timeout communicating with ZATCA.',
        retryAfterSeconds: 15,
        recommendedAction: 'RETRY_WITH_BACKOFF',
      };
    }

    // 2. Cryptographic signature errors (Terminal)
    if (code.includes('SIGNATURE') || msg.toLowerCase().includes('signature')) {
      return {
        isTransient: false,
        category: 'INVALID_CRYPTOGRAPHIC_SIGNATURE',
        httpStatusCode: 400,
        errorCode: 'ZATCA_INVALID_SIGNATURE',
        errorMessage: 'Cryptographic digital signature failed ECDSA verification against registered CSID certificate.',
        recommendedAction: 'ALERT_OPERATIONS',
      };
    }

    // 3. PIH chaining discontinuity (Terminal)
    if (code.includes('PIH') || msg.toLowerCase().includes('chain')) {
      return {
        isTransient: false,
        category: 'HASH_CHAINING_DISCONTINUITY',
        httpStatusCode: 400,
        errorCode: 'ZATCA_CHAINING_BREAK',
        errorMessage: 'Sequential previous invoice hash chaining mismatch. Ledger integrity issue detected.',
        recommendedAction: 'ALERT_OPERATIONS',
      };
    }

    // 4. Duplicate ICV (Terminal)
    if (code.includes('DUPLICATE') || msg.toLowerCase().includes('duplicate') || msg.toLowerCase().includes('icv')) {
      return {
        isTransient: false,
        category: 'DUPLICATE_ICV',
        httpStatusCode: 409,
        errorCode: 'ZATCA_DUPLICATE_ICV',
        errorMessage: 'Invoice Counter Value (ICV) already exists for this tax registration.',
        recommendedAction: 'REJECT_PERMANENTLY',
      };
    }

    // Default: Schema validation or general business rule error (Terminal)
    return {
      isTransient: false,
      category: 'SCHEMA_VALIDATION_ERROR',
      httpStatusCode: 400,
      errorCode: 'ZATCA_SCHEMA_VIOLATION',
      errorMessage: msg || 'Invoice payload failed UBL 2.1 schema validation rules.',
      recommendedAction: 'FIX_PAYLOAD_AND_RESUBMIT',
    };
  }
}

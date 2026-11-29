/**
 * ZATCA E-Invoicing Phase 2 (Fatoora) Types and Contract Definitions
 * Standards: UBL 2.1 (Universal Business Language), ZATCA E-Invoicing Resolution & XML Profile
 */

export type ZatcaInvoiceType = 'TAX_INVOICE' | 'SIMPLIFIED_TAX_INVOICE';
export type ZatcaInvoiceSubtype = '0100000' | '0200000'; // 01: Standard (B2B), 02: Simplified (B2C)
export type ZatcaTransactionType = 'INVOICE' | 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'PREPAYMENT';

export type ZatcaTaxCategory = 'S' | 'Z' | 'E' | 'O'; // S: Standard 15%, Z: Zero-rated, E: Exempt, O: Out of scope

export interface ZatcaLineItem {
  id: string;
  name: string;
  quantity: number;
  unitCode: string; // e.g. 'PCE' or 'HUR'
  unitPriceMinor: number;
  discountMinor: number;
  netMinor: number;
  taxCategory: ZatcaTaxCategory;
  taxRatePercent: number; // e.g. 15.0
  taxMinor: number;
  grossMinor: number;
}

export interface ZatcaParty {
  registrationName: string;
  vatNumber: string; // 15 digits, starts and ends with 3
  identificationNumber?: string; // CR number or National ID
  identificationType?: 'CRN' | 'NAT' | 'IQA' | 'PAS' | 'MOM';
  streetName: string;
  buildingNumber: string;
  postalCode: string;
  city: string;
  district: string;
  countryCode: 'SA';
}

export interface ZatcaCanonicalInvoice {
  uuid: string; // RFC 4122 v4 UUID
  invoiceNumber: string; // Internal human-readable reference e.g. INV-2026-0001
  icv: number; // Invoice Counter Value (strictly monotonic 1, 2, 3...)
  pih: string; // Previous Invoice Hash (Base64 SHA-256 of previous invoice, or seed hash for ICV 1)
  invoiceType: ZatcaInvoiceType;
  invoiceSubtype: ZatcaInvoiceSubtype;
  transactionType: ZatcaTransactionType;
  issueDate: string; // YYYY-MM-DD
  issueTime: string; // HH:mm:ss
  currencyCode: 'SAR';
  seller: ZatcaParty;
  buyer?: ZatcaParty;
  lineItems: ZatcaLineItem[];
  lineExtensionAmountMinor: number; // Total net
  taxExclusiveAmountMinor: number;
  taxInclusiveAmountMinor: number;
  allowanceTotalAmountMinor: number;
  taxTotalMinor: number;
  payableAmountMinor: number;
}

export interface ZatcaTlvTags {
  1: string; // Seller's name
  2: string; // Seller's VAT number
  3: string; // Invoice timestamp (ISO 8601)
  4: string; // Invoice total (with VAT) formatted string e.g. "115.00"
  5: string; // VAT total formatted string e.g. "15.00"
  6: string; // Cryptographic hash of the invoice (Base64)
  7: string; // ECDSA Digital signature (Base64)
  8: string; // ECDSA Public Key (Base64)
  9: string; // Cryptographic stamp signature of X.509 certificate
}

export type ZatcaClearanceStatus = 'NOT_CONFIGURED' | 'CLEARED' | 'REPORTED' | 'REJECTED' | 'MOCK_SUBMITTED';

export type ZatcaErrorCategory =
  | 'NETWORK_TIMEOUT'
  | 'GATEWAY_ERROR'
  | 'RATE_LIMIT_EXCEEDED'
  | 'SCHEMA_VALIDATION_ERROR'
  | 'INVALID_CRYPTOGRAPHIC_SIGNATURE'
  | 'HASH_CHAINING_DISCONTINUITY'
  | 'DUPLICATE_ICV'
  | 'BUSINESS_RULE_VIOLATION';

export interface ZatcaClassifiedError {
  isTransient: boolean; // Retriable vs Dead-letter
  category: ZatcaErrorCategory;
  httpStatusCode?: number;
  errorCode: string;
  errorMessage: string;
  retryAfterSeconds?: number;
  recommendedAction: 'RETRY_WITH_BACKOFF' | 'ALERT_OPERATIONS' | 'FIX_PAYLOAD_AND_RESUBMIT' | 'REJECT_PERMANENTLY';
}

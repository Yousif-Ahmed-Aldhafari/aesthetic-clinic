/**
 * HL7 FHIR Release 4 (R4) Type Definitions for Lamssa Interoperability Readiness
 * Standard: HL7 FHIR R4 (v4.0.1)
 */

export interface FhirCoding {
  system?: string;
  version?: string;
  code?: string;
  display?: string;
  userSelected?: boolean;
}

export interface FhirCodeableConcept {
  coding?: FhirCoding[];
  text?: string;
}

export interface FhirIdentifier {
  use?: 'usual' | 'official' | 'temp' | 'secondary' | 'old';
  type?: FhirCodeableConcept;
  system?: string;
  value?: string;
  period?: { start?: string; end?: string };
  assigner?: FhirReference;
}

export interface FhirReference {
  reference?: string;
  type?: string;
  identifier?: FhirIdentifier;
  display?: string;
}

export interface FhirPeriod {
  start?: string;
  end?: string;
}

export interface FhirHumanName {
  use?: 'usual' | 'official' | 'temp' | 'nickname' | 'anonymous' | 'old' | 'maiden';
  text?: string;
  family?: string;
  given?: string[];
  prefix?: string[];
  suffix?: string[];
}

export interface FhirContactPoint {
  system?: 'phone' | 'fax' | 'email' | 'pager' | 'url' | 'sms' | 'other';
  value?: string;
  use?: 'home' | 'work' | 'temp' | 'old' | 'mobile';
  rank?: number;
}

export interface FhirAddress {
  use?: 'home' | 'work' | 'temp' | 'old' | 'billing';
  type?: 'postal' | 'physical' | 'both';
  text?: string;
  line?: string[];
  city?: string;
  district?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface FhirQuantity {
  value?: number;
  comparator?: '<' | '<=' | '>=' | '>';
  unit?: string;
  system?: string;
  code?: string;
}

export interface FhirResourceBase {
  resourceType: string;
  id?: string;
  meta?: {
    versionId?: string;
    lastUpdated?: string;
    profile?: string[];
    security?: FhirCoding[];
    tag?: FhirCoding[];
  };
  language?: string;
}

// 1. Patient
export interface FhirPatient extends FhirResourceBase {
  resourceType: 'Patient';
  identifier?: FhirIdentifier[];
  active?: boolean;
  name?: FhirHumanName[];
  telecom?: FhirContactPoint[];
  gender?: 'male' | 'female' | 'other' | 'unknown';
  birthDate?: string;
  address?: Array<{
    use?: 'home' | 'work' | 'temp' | 'old' | 'billing';
    text?: string;
    line?: string[];
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  }>;
}

// 2. Practitioner
export interface FhirPractitioner extends FhirResourceBase {
  resourceType: 'Practitioner';
  identifier?: FhirIdentifier[];
  active?: boolean;
  name?: FhirHumanName[];
  qualification?: Array<{
    identifier?: FhirIdentifier[];
    code: FhirCodeableConcept;
    period?: FhirPeriod;
    issuer?: FhirReference;
  }>;
}

// 3. PractitionerRole
export interface FhirPractitionerRole extends FhirResourceBase {
  resourceType: 'PractitionerRole';
  identifier?: FhirIdentifier[];
  active?: boolean;
  practitioner?: FhirReference;
  organization?: FhirReference;
  code?: FhirCodeableConcept[];
  specialty?: FhirCodeableConcept[];
}

// 4. Encounter
export interface FhirEncounter extends FhirResourceBase {
  resourceType: 'Encounter';
  identifier?: FhirIdentifier[];
  status: 'planned' | 'arrived' | 'triaged' | 'in-progress' | 'onleave' | 'finished' | 'cancelled' | 'entered-in-error' | 'unknown';
  class: FhirCoding;
  type?: FhirCodeableConcept[];
  subject?: FhirReference;
  participant?: Array<{
    type?: FhirCodeableConcept[];
    individual?: FhirReference;
  }>;
  period?: FhirPeriod;
  reasonCode?: FhirCodeableConcept[];
}

// 5. Observation
export interface FhirObservation extends FhirResourceBase {
  resourceType: 'Observation';
  identifier?: FhirIdentifier[];
  status: 'registered' | 'preliminary' | 'final' | 'amended' | 'corrected' | 'cancelled' | 'entered-in-error' | 'unknown';
  category?: FhirCodeableConcept[];
  code: FhirCodeableConcept;
  subject?: FhirReference;
  encounter?: FhirReference;
  effectiveDateTime?: string;
  issued?: string;
  performer?: FhirReference[];
  valueQuantity?: FhirQuantity;
  valueString?: string;
  note?: Array<{ text: string }>;
}

// 6. Condition (Diagnosis / Problem)
export interface FhirCondition extends FhirResourceBase {
  resourceType: 'Condition';
  identifier?: FhirIdentifier[];
  clinicalStatus?: FhirCodeableConcept;
  verificationStatus?: FhirCodeableConcept;
  category?: FhirCodeableConcept[];
  severity?: FhirCodeableConcept;
  code?: FhirCodeableConcept;
  subject: FhirReference;
  encounter?: FhirReference;
  recordedDate?: string;
  recorder?: FhirReference;
}

// 7. AllergyIntolerance
export interface FhirAllergyIntolerance extends FhirResourceBase {
  resourceType: 'AllergyIntolerance';
  identifier?: FhirIdentifier[];
  clinicalStatus?: FhirCodeableConcept;
  verificationStatus?: FhirCodeableConcept;
  type?: 'allergy' | 'intolerance';
  category?: Array<'food' | 'medication' | 'environment' | 'biologic'>;
  criticality?: 'low' | 'high' | 'unable-to-assess';
  code?: FhirCodeableConcept;
  patient: FhirReference;
  encounter?: FhirReference;
  recordedDate?: string;
  recorder?: FhirReference;
  reaction?: Array<{
    substance?: FhirCodeableConcept;
    manifestation: FhirCodeableConcept[];
    severity?: 'mild' | 'moderate' | 'severe';
  }>;
}

// 8. MedicationRequest (Prescription)
export interface FhirMedicationRequest extends FhirResourceBase {
  resourceType: 'MedicationRequest';
  identifier?: FhirIdentifier[];
  status: 'active' | 'on-hold' | 'cancelled' | 'completed' | 'entered-in-error' | 'stopped' | 'draft' | 'unknown';
  intent: 'proposal' | 'plan' | 'order' | 'original-order' | 'reflex-order' | 'filler-order' | 'instance-order' | 'option';
  medicationCodeableConcept?: FhirCodeableConcept;
  subject: FhirReference;
  encounter?: FhirReference;
  authoredOn?: string;
  requester?: FhirReference;
  dosageInstruction?: Array<{
    text?: string;
    timing?: { code?: FhirCodeableConcept };
    route?: FhirCodeableConcept;
    doseAndRate?: Array<{
      doseQuantity?: FhirQuantity;
    }>;
  }>;
  dispenseRequest?: {
    numberOfRepeatsAllowed?: number;
    quantity?: FhirQuantity;
    expectedSupplyDuration?: FhirQuantity;
  };
}

// 9. ServiceRequest (Clinical Order)
export interface FhirServiceRequest extends FhirResourceBase {
  resourceType: 'ServiceRequest';
  identifier?: FhirIdentifier[];
  status: 'draft' | 'active' | 'on-hold' | 'revoked' | 'completed' | 'entered-in-error' | 'unknown';
  intent: 'proposal' | 'plan' | 'directive' | 'order' | 'original-order' | 'reflex-order' | 'filler-order' | 'instance-order' | 'option';
  category?: FhirCodeableConcept[];
  priority?: 'routine' | 'urgent' | 'asap' | 'stat';
  code?: FhirCodeableConcept;
  subject: FhirReference;
  encounter?: FhirReference;
  authoredOn?: string;
  requester?: FhirReference;
}

// 10. DiagnosticReport
export interface FhirDiagnosticReport extends FhirResourceBase {
  resourceType: 'DiagnosticReport';
  identifier?: FhirIdentifier[];
  basedOn?: FhirReference[];
  status: 'registered' | 'partial' | 'preliminary' | 'final' | 'amended' | 'corrected' | 'appended' | 'cancelled' | 'entered-in-error' | 'unknown';
  category?: FhirCodeableConcept[];
  code: FhirCodeableConcept;
  subject?: FhirReference;
  encounter?: FhirReference;
  effectiveDateTime?: string;
  issued?: string;
  performer?: FhirReference[];
  resultsInterpreter?: FhirReference[];
  conclusion?: string;
  presentedForm?: Array<{
    contentType?: string;
    data?: string;
    url?: string;
    title?: string;
  }>;
}

// 11. DocumentReference
export interface FhirDocumentReference extends FhirResourceBase {
  resourceType: 'DocumentReference';
  identifier?: FhirIdentifier[];
  status: 'current' | 'superseded' | 'entered-in-error';
  type?: FhirCodeableConcept;
  category?: FhirCodeableConcept[];
  subject?: FhirReference;
  date?: string;
  author?: FhirReference[];
  description?: string;
  content: Array<{
    attachment: {
      contentType?: string;
      language?: string;
      url?: string;
      size?: number;
      hash?: string;
      title?: string;
    };
  }>;
}

// 12. Consent
export interface FhirConsent extends FhirResourceBase {
  resourceType: 'Consent';
  identifier?: FhirIdentifier[];
  status: 'draft' | 'proposed' | 'active' | 'rejected' | 'inactive' | 'entered-in-error';
  scope: FhirCodeableConcept;
  category: FhirCodeableConcept[];
  patient?: FhirReference;
  dateTime?: string;
  performer?: FhirReference[];
  policyRule?: FhirCodeableConcept;
  provision?: {
    type?: 'deny' | 'permit';
    period?: FhirPeriod;
  };
}

// 13. Organization (Healthcare Provider / Clinic)
export interface FhirOrganization extends FhirResourceBase {
  resourceType: 'Organization';
  identifier?: FhirIdentifier[];
  active?: boolean;
  type?: FhirCodeableConcept[];
  name: string;
  telecom?: FhirContactPoint[];
  address?: FhirAddress[];
}

// 14. Location (Branch / Clinic Facility)
export interface FhirLocation extends FhirResourceBase {
  resourceType: 'Location';
  identifier?: FhirIdentifier[];
  status?: 'active' | 'suspended' | 'inactive';
  name: string;
  description?: string;
  mode?: 'instance' | 'kind';
  type?: FhirCodeableConcept[];
  telecom?: FhirContactPoint[];
  address?: FhirAddress;
  managingOrganization?: FhirReference;
}

// 15. Medication
export interface FhirMedication extends FhirResourceBase {
  resourceType: 'Medication';
  identifier?: FhirIdentifier[];
  code?: FhirCodeableConcept;
  status?: 'active' | 'inactive' | 'entered-in-error';
  form?: FhirCodeableConcept;
  amount?: { numerator?: FhirQuantity; denominator?: FhirQuantity };
}

// 16. Procedure (Aesthetic, Dental, Surgical, Physiotherapy)
export interface FhirProcedure extends FhirResourceBase {
  resourceType: 'Procedure';
  identifier?: FhirIdentifier[];
  status: 'preparation' | 'in-progress' | 'not-done' | 'on-hold' | 'stopped' | 'completed' | 'entered-in-error' | 'unknown';
  category?: FhirCodeableConcept;
  code?: FhirCodeableConcept;
  subject: FhirReference;
  encounter?: FhirReference;
  performedDateTime?: string;
  performer?: Array<{
    actor: FhirReference;
    role?: FhirCodeableConcept;
  }>;
  bodySite?: FhirCodeableConcept[];
  outcome?: FhirCodeableConcept;
}

// 17. Coverage (Health Insurance Policy - Nphies)
export interface FhirCoverage extends FhirResourceBase {
  resourceType: 'Coverage';
  identifier?: FhirIdentifier[];
  status: 'active' | 'cancelled' | 'draft' | 'entered-in-error';
  type?: FhirCodeableConcept;
  policyHolder?: FhirReference;
  subscriber?: FhirReference;
  subscriberId?: string;
  beneficiary: FhirReference;
  dependent?: string;
  relationship?: FhirCodeableConcept;
  period?: FhirPeriod;
  payor: FhirReference[];
  class?: Array<{
    type: FhirCodeableConcept;
    value: string;
    name?: string;
  }>;
}

// 18. Claim (Nphies Financial & Prior-Authorization Claim)
export interface FhirClaim extends FhirResourceBase {
  resourceType: 'Claim';
  identifier?: FhirIdentifier[];
  status: 'active' | 'cancelled' | 'draft' | 'entered-in-error';
  type: FhirCodeableConcept;
  subType?: FhirCodeableConcept;
  use: 'claim' | 'preauthorization' | 'predetermination';
  patient: FhirReference;
  billablePeriod?: FhirPeriod;
  created: string;
  enterer?: FhirReference;
  insurer: FhirReference;
  provider: FhirReference;
  priority?: FhirCodeableConcept;
  prescription?: FhirReference;
  insurance: Array<{
    sequence: number;
    focal: boolean;
    coverage: FhirReference;
    preAuthRef?: string[];
  }>;
  item: Array<{
    sequence: number;
    careTeamSequence?: number[];
    diagnosisSequence?: number[];
    productOrService: FhirCodeableConcept;
    servicedDate?: string;
    quantity?: FhirQuantity;
    unitPrice?: { value: number; currency: string };
    net?: { value: number; currency: string };
  }>;
  total?: { value: number; currency: string };
}

// 19. ClaimResponse (Nphies Adjudication Outcome)
export interface FhirClaimResponse extends FhirResourceBase {
  resourceType: 'ClaimResponse';
  identifier?: FhirIdentifier[];
  status: 'active' | 'cancelled' | 'draft' | 'entered-in-error';
  type: FhirCodeableConcept;
  use: 'claim' | 'preauthorization' | 'predetermination';
  patient: FhirReference;
  created: string;
  insurer: FhirReference;
  request?: FhirReference;
  outcome: 'queued' | 'complete' | 'error' | 'partial';
  disposition?: string;
  preAuthRef?: string;
  item?: Array<{
    itemSequence: number;
    adjudication: Array<{
      category: FhirCodeableConcept;
      amount?: { value: number; currency: string };
    }>;
  }>;
  total?: Array<{
    category: FhirCodeableConcept;
    amount: { value: number; currency: string };
  }>;
}

// 20. PaymentReconciliation
export interface FhirPaymentReconciliation extends FhirResourceBase {
  resourceType: 'PaymentReconciliation';
  identifier?: FhirIdentifier[];
  status: 'active' | 'cancelled' | 'draft' | 'entered-in-error';
  period?: FhirPeriod;
  created: string;
  paymentIssuer?: FhirReference;
  request?: FhirReference;
  outcome?: 'queued' | 'complete' | 'error' | 'partial';
  disposition?: string;
  paymentDate: string;
  paymentAmount: { value: number; currency: string };
  paymentIdentifier?: FhirIdentifier;
  detail?: Array<{
    identifier?: FhirIdentifier;
    type: FhirCodeableConcept;
    request?: FhirReference;
    amount?: { value: number; currency: string };
  }>;
}

// 21. Provenance (Cryptographic Signature & Audit Stamp)
export interface FhirProvenance extends FhirResourceBase {
  resourceType: 'Provenance';
  target: FhirReference[];
  recorded: string;
  reason?: FhirCodeableConcept[];
  activity?: FhirCodeableConcept;
  agent: Array<{
    type?: FhirCodeableConcept;
    role?: FhirCodeableConcept[];
    who: FhirReference;
    onBehalfOf?: FhirReference;
  }>;
  signature?: Array<{
    type: FhirCodeableConcept[];
    when: string;
    who: FhirReference;
    sigFormat: string;
    data: string;
  }>;
}

// 22. Bundle (Nphies Document & Message Bundles)
export interface FhirBundleEntry {
  fullUrl?: string;
  resource: FhirResourceBase;
}

export interface FhirBundle extends FhirResourceBase {
  resourceType: 'Bundle';
  identifier?: FhirIdentifier;
  type: 'document' | 'message' | 'transaction' | 'transaction-response' | 'batch' | 'batch-response' | 'history' | 'searchset' | 'collection';
  timestamp?: string;
  total?: number;
  entry?: FhirBundleEntry[];
  signature?: {
    type: FhirCodeableConcept[];
    when: string;
    who: FhirReference;
    data: string;
  };
}

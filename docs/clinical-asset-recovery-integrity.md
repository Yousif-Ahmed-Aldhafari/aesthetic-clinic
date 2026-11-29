# Clinical Asset Recovery Integrity & Envelope Decryption

## 1. Overview
Clinical assets in Lamssa (such as clinical photography, signed patient consents, operative diagrams, and radiological reports) represent sensitive Protected Health Information (PHI). Recovery of clinical assets requires not only byte-level preservation but also cryptographic continuity and strict multi-tenant boundary verification.

---

## 2. Envelope Encryption Architecture

Clinical assets are stored using envelope encryption:
- **Data Encryption Key (DEK):** A 256-bit symmetric key generated locally per asset or batch, used with `AES-256-GCM`.
- **Key Encryption Key (KEK):** Managed via Cloud KMS (or local software KMS emulator in development/testing).
- **Authenticated Additional Data (AAD):** Bound strictly to the `clinicId` (tenant UUID) and `patientId`. Any attempt to decrypt an asset using another clinic's identity fails immediately at the cryptographic AEAD layer before any plaintext is released.

```mermaid
flowchart LR
    subgraph EncryptFlow ["Asset Storage / Encryption"]
        Plaintext["Clinical Asset Bytes\n(Photo / Document)"]
        DEK["Data Encryption Key (DEK)"]
        AAD["Tenant AAD\n(clinicId)"]
        Ciphertext["Encrypted Ciphertext\n+ Auth Tag"]
    end

    subgraph DecryptFlow ["Recovery / Decryption"]
        Ciphertext --> Decipher["AES-256-GCM\nDecipher"]
        AAD --> Decipher
        DEK --> Decipher
        Decipher --> Output["Plaintext Verified\n(SHA-256 Match)"]
    end

    Plaintext --> Ciphertext
    DEK --> Ciphertext
    AAD --> Ciphertext
```

---

## 3. Disaster Recovery Integrity Controls

During a disaster recovery drill or genuine restoration:
1. **Archive Checksum Verification:** The asset archive file's SHA-256 checksum is compared against the value signed inside the HMAC-SHA256 recovery consistency manifest.
2. **Byte Integrity Check:** Each extracted asset file is checked against its individually recorded SHA-256 hash.
3. **Envelope Decryption Verification:** Random and boundary samples of restored encrypted clinical assets are decrypted using the active or versioned KMS key registry.
4. **Cross-Tenant Isolation Test:** The recovery drill attempts to decrypt assets with mismatched clinic AADs to verify that cross-tenant decryption fail-closed behavior is preserved post-restore.

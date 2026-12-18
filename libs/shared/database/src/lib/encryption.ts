import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';

/**
 * AES-256-GCM encryption for per-user Garmin OAuth refresh tokens.
 *
 * The Garmin refresh token (a long-lived secret) is the only sensitive thing we
 * store at rest (A2: no password). It is encrypted here with a 32-byte master
 * key resolved from SSM. The Garmin *password* is never persisted — only this
 * ciphertext (`DeviceCredential.garminTokenEnc`).
 *
 * On-disk format (base64url, compact & self-describing by fixed prefix lengths):
 *
 *     iv(12) || tag(16) || ciphertext
 *
 * GCM's 16-byte tag authenticates the ciphertext, so tampering is detected at
 * decrypt time (auth-tag mismatch throws).
 */

const IV_BYTES = 12;
const TAG_BYTES = 16;
const MASTER_KEY_BYTES = 32;

/** A 32-byte AES-256 master key. */
export type MasterKey = Buffer;

/**
 * Resolve the master key for encrypting/decrypting credentials.
 *
 * In Lambda this is loaded from SSM into `GARMIN_CREDENTIAL_KEY` by the worker
 * (phase 5). For tests and local runs, pass a key directly or set the env var.
 */
export function loadMasterKey(): MasterKey {
  const raw = process.env['GARMIN_CREDENTIAL_KEY']?.trim();
  if (!raw) {
    throw new Error(
      'GARMIN_CREDENTIAL_KEY is required for credential encryption. Seed a 32-byte key in SSM.',
    );
  }

  return Buffer.from(raw, 'base64url');
}

/** Generate a fresh random 32-byte master key, base64url-encoded. */
export function generateMasterKey(): string {
  return randomBytes(MASTER_KEY_BYTES).toString('base64url');
}

/** Encrypt `cleartext` under `key`; returns a base64url string. */
export function encrypt(cleartext: string, key: MasterKey): string {
  assertKeyLength(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(cleartext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString('base64url');
}

/** Decrypt a payload produced by {@link encrypt} under the same `key`. */
export function decrypt(payload: string, key: MasterKey): string {
  assertKeyLength(key);
  const buf = Buffer.from(payload, 'base64url');
  if (buf.length < IV_BYTES + TAG_BYTES) {
    throw new Error('Encrypted payload is too short');
  }
  const iv = buf.subarray(0, IV_BYTES);
  const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = buf.subarray(IV_BYTES + TAG_BYTES);

  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
    'utf8',
  );
}

function assertKeyLength(key: MasterKey): void {
  if (key.length !== MASTER_KEY_BYTES) {
    throw new Error(
      `Master key must be ${MASTER_KEY_BYTES} bytes, got ${key.length}`,
    );
  }
}

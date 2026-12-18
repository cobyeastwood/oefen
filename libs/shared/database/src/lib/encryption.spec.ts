import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  decrypt,
  encrypt,
  generateMasterKey,
  loadMasterKey,
  type MasterKey,
} from './encryption';

function key(): MasterKey {
  return randomBytes(32);
}

describe('generateMasterKey', () => {
  it('produces a 32-byte base64url key', () => {
    const k = generateMasterKey();
    expect(Buffer.from(k, 'base64url').length).toBe(32);
  });

  it('produces distinct keys each call', () => {
    expect(generateMasterKey()).not.toBe(generateMasterKey());
  });
});

describe('encrypt / decrypt round-trip', () => {
  it('recovers the plaintext for arbitrary secrets', () => {
    const k = key();
    const secret = 'garmin-token-🏃-with-unicode';
    const payload = encrypt(secret, k);
    expect(decrypt(payload, k)).toBe(secret);
  });

  it('never returns the plaintext inside the ciphertext', () => {
    const k = key();
    const secret = 'super-secret-refresh-token';
    expect(encrypt(secret, k)).not.toContain(secret);
  });

  it('uses a random IV so identical inputs differ', () => {
    const k = key();
    const a = encrypt('same', k);
    const b = encrypt('same', k);
    expect(a).not.toBe(b);
    expect(decrypt(a, k)).toBe('same');
    expect(decrypt(b, k)).toBe('same');
  });
});

describe('authentication', () => {
  it('throws when the ciphertext was tampered with', () => {
    const k = key();
    const payload = encrypt('token', k);
    const buf = Buffer.from(payload, 'base64url');
    // Flip a byte inside the ciphertext region.
    buf[buf.length - 1] = buf[buf.length - 1] ^ 0x01;
    expect(() => decrypt(buf.toString('base64url'), k)).toThrow();
  });

  it('throws when decrypted with the wrong key', () => {
    const payload = encrypt('token', key());
    expect(() => decrypt(payload, key())).toThrow();
  });
});

describe('rejects malformed input', () => {
  it('throws on a too-short payload', () => {
    expect(() => decrypt('AAAA', key())).toThrow(/too short/i);
  });

  it('throws on a wrong-length master key', () => {
    expect(() => encrypt('x', randomBytes(16))).toThrow(/32 bytes/i);
  });
});

describe('loadMasterKey', () => {
  it('reads the base64url key from GARMIN_CREDENTIAL_KEY', () => {
    process.env['GARMIN_CREDENTIAL_KEY'] = generateMasterKey();
    const k = loadMasterKey();
    expect(k.length).toBe(32);
    delete process.env['GARMIN_CREDENTIAL_KEY'];
  });

  it('throws when the key is missing', () => {
    delete process.env['GARMIN_CREDENTIAL_KEY'];
    expect(() => loadMasterKey()).toThrow(/GARMIN_CREDENTIAL_KEY/i);
  });
});

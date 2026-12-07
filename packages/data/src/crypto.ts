/**
 * End-to-end encryption for cloud sync.
 *
 * Every user has one random data key (AES-GCM 256). Records are encrypted with it on the
 * device before they leave. The server only ever stores two wrapped copies of that key:
 *  - wrapped with a key derived from the user's encryption passphrase (PBKDF2-SHA256), and
 *  - wrapped with a key derived from a one-time recovery code shown at setup.
 * Neither the server nor the admin can read records. Forgetting both means the cloud copy
 * cannot be recovered (the copy on the user's devices still works).
 *
 * Uses only WebCrypto, so it runs the same in browsers and in Node 22 tests.
 */

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const KDF_ITERATIONS = 600_000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

export interface WrappedKey { v: 1; kdf: 'PBKDF2-SHA256'; iter: number; salt: string; iv: string; ct: string }
export interface KeyBundle { v: 1; byPassphrase: WrappedKey; byRecovery: WrappedKey; createdAt: string }

export class CryptoError extends Error {
  constructor(public code: 'wrongSecret' | 'corrupt' | 'weakPassphrase') { super(code); }
}

export const b64 = {
  encode(bytes: Uint8Array): string { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); },
  decode(s: string): Uint8Array { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; },
};

const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

/** A fresh data key. Extractable only so it can be wrapped; callers keep a non-extractable copy. */
export async function generateDataKey(): Promise<CryptoKey> {
  return subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

/** "ABCD-EFGH-…" — 24 symbols from a 32-letter alphabet = 120 bits. */
export function generateRecoveryCode(): string {
  const bytes = random(24);
  const chars = [...bytes].map((b) => RECOVERY_ALPHABET[b % 32]);
  return chars.join('').match(/.{4}/g)!.join('-');
}

/** Case, spaces and dashes don't matter when the user types the code back. */
export const normalizeRecoveryCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function checkPassphrase(p: string): boolean {
  return p.length >= 10 && new Set(p).size >= 5;
}

async function deriveWrappingKey(secret: string, salt: Uint8Array, iter: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', enc.encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function wrapKey(dataKey: CryptoKey, secret: string, iter = KDF_ITERATIONS): Promise<WrappedKey> {
  const salt = random(16); const iv = random(12);
  const wk = await deriveWrappingKey(secret, salt, iter);
  const raw = new Uint8Array(await subtle().exportKey('raw', dataKey));
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, wk, raw));
  raw.fill(0);
  return { v: 1, kdf: 'PBKDF2-SHA256', iter, salt: b64.encode(salt), iv: b64.encode(iv), ct: b64.encode(ct) };
}

/** Returns a non-extractable key; throws CryptoError('wrongSecret') on a bad passphrase/code. */
export async function unwrapKey(w: WrappedKey, secret: string): Promise<CryptoKey> {
  if (!w || w.v !== 1 || w.kdf !== 'PBKDF2-SHA256') throw new CryptoError('corrupt');
  const wk = await deriveWrappingKey(secret, b64.decode(w.salt), w.iter);
  let raw: Uint8Array;
  try { raw = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: b64.decode(w.iv) as BufferSource }, wk, b64.decode(w.ct) as BufferSource)); }
  catch { throw new CryptoError('wrongSecret'); }
  const key = await subtle().importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  raw.fill(0);
  return key;
}

/** New user: data key + both wrapped copies + the recovery code to show once. */
export async function createKeyBundle(passphrase: string, iter = KDF_ITERATIONS): Promise<{ bundle: KeyBundle; key: CryptoKey; recoveryCode: string }> {
  if (!checkPassphrase(passphrase)) throw new CryptoError('weakPassphrase');
  const dataKey = await generateDataKey();
  const recoveryCode = generateRecoveryCode();
  const bundle: KeyBundle = {
    v: 1,
    byPassphrase: await wrapKey(dataKey, passphrase, iter),
    byRecovery: await wrapKey(dataKey, normalizeRecoveryCode(recoveryCode), iter),
    createdAt: new Date().toISOString(),
  };
  const raw = await subtle().exportKey('raw', dataKey);
  const key = await subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  return { bundle, key, recoveryCode };
}

export const unlockWithPassphrase = (b: KeyBundle, passphrase: string) => unwrapKey(b.byPassphrase, passphrase);
export const unlockWithRecovery = (b: KeyBundle, code: string) => unwrapKey(b.byRecovery, normalizeRecoveryCode(code));

/** After a recovery-code unlock (or a change), re-wrap the same data key under a new passphrase. */
export async function rewrapPassphrase(b: KeyBundle, unlockedExtractable: CryptoKey, newPassphrase: string, iter = KDF_ITERATIONS): Promise<KeyBundle> {
  if (!checkPassphrase(newPassphrase)) throw new CryptoError('weakPassphrase');
  return { ...b, byPassphrase: await wrapKey(unlockedExtractable, newPassphrase, iter) };
}

/** Like unwrapKey, but extractable — only for re-wrapping. Never store the result. */
export async function unwrapExtractable(w: WrappedKey, secret: string): Promise<CryptoKey> {
  const wk = await deriveWrappingKey(secret, b64.decode(w.salt), w.iter);
  let raw: ArrayBuffer;
  try { raw = await subtle().decrypt({ name: 'AES-GCM', iv: b64.decode(w.iv) as BufferSource }, wk, b64.decode(w.ct) as BufferSource); }
  catch { throw new CryptoError('wrongSecret'); }
  return subtle().importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}

/** The record id is bound as associated data, so a ciphertext can't be moved onto another record. */
export async function encryptJSON(key: CryptoKey, value: unknown, aad: string): Promise<string> {
  const iv = random(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(value))));
  const out = new Uint8Array(1 + iv.length + ct.length);
  out[0] = 1; out.set(iv, 1); out.set(ct, 13);
  return b64.encode(out);
}

export async function decryptJSON<T = unknown>(key: CryptoKey, blob: string, aad: string): Promise<T> {
  const bytes = b64.decode(blob);
  if (bytes[0] !== 1 || bytes.length < 29) throw new CryptoError('corrupt');
  try {
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: bytes.slice(1, 13), additionalData: enc.encode(aad) }, key, bytes.slice(13));
    return JSON.parse(dec.decode(pt)) as T;
  } catch { throw new CryptoError('corrupt'); }
}

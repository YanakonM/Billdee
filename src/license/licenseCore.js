// License key format and checks, shared by the app and scripts/license.mjs.
// Pure functions only (no Vite/browser globals) so Node can import it too.
//
// A license key looks like:  BD1.<payload>.<signature>
//   payload   = base64url(JSON)  e.g. {"v":1,"id":"BD-261205-7Q2M","n":"ร้านสมชาย",
//               "i":"2026-12-05","e":"2027-12-04","d":["ABCD-EFGH-JKMN-PQR5"]}
//   signature = base64url(Ed25519 signature over the ASCII text "BD1.<payload>")
//
// Only the holder of the private key (the seller) can make a valid key; the
// app ships with the matching public key(s) in ./publicKey.js.
import * as ed from '@noble/ed25519';
import { sha256, sha512 } from '@noble/hashes/sha2.js';

ed.hashes.sha512 = sha512;

export const TOKEN_PREFIX = 'BD1';
export const LICENSE_VERSION = 1;

// ── base64url / utf-8 ───────────────────────────────────────────────────────

const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) {
    throw new Error('bad base64url');
  }
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ── dates ───────────────────────────────────────────────────────────────────

/** Local calendar date as YYYY-MM-DD (expiry is a whole local day). */
export function localDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from, to) {
  const toUtc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((toUtc(to) - toUtc(from)) / 86400000);
}

// ── device codes ────────────────────────────────────────────────────────────
// 16 Crockford base32 characters shown as XXXX-XXXX-XXXX-XXXX: 15 come from a
// hash of the machine id, the last is a check character so a mistyped code is
// caught when the key is issued instead of producing a key that never works.

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DEVICE_SALT = 'billdee-device-v1:';

function checkChar(chars) {
  let sum = 0;
  for (let i = 0; i < chars.length; i++) sum += B32.indexOf(chars[i]) * (i + 1);
  return B32[sum % 31];
}

function formatGroups(code16) {
  return code16.match(/.{4}/g).join('-');
}

/** Device code for a raw machine/install id. */
export function deviceCodeFromId(rawId) {
  const digest = sha256(utf8.encode(DEVICE_SALT + String(rawId)));
  let bits = 0;
  let acc = 0;
  let chars = '';
  for (let i = 0; chars.length < 15; i++) {
    acc = (acc << 8) | digest[i];
    bits += 8;
    while (bits >= 5 && chars.length < 15) {
      bits -= 5;
      chars += B32[(acc >> bits) & 31];
    }
    acc &= (1 << bits) - 1;
  }
  return formatGroups(chars + checkChar(chars));
}

/**
 * Canonical form (XXXX-XXXX-XXXX-XXXX) of a device code typed or pasted by a
 * person, or null when it is not a valid code. Accepts lower case, spaces,
 * missing dashes and the usual look-alikes (O→0, I/L→1).
 */
export function normalizeDeviceCode(input) {
  if (typeof input !== 'string') return null;
  const raw = input.toUpperCase().replace(/[\s_-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (raw.length !== 16) return null;
  for (const ch of raw) if (!B32.includes(ch)) return null;
  if (checkChar(raw.slice(0, 15)) !== raw[15]) return null;
  return formatGroups(raw);
}

// ── payload ─────────────────────────────────────────────────────────────────

/**
 * Validate and normalise license fields. Returns { ok: true, payload } or
 * { ok: false, error } with a Thai message (used by the issuing script).
 */
export function buildPayload({ id, name, devices = [], issued, expires = null, plan = '' }) {
  const n = String(name ?? '').trim();
  if (!n) return { ok: false, error: 'ต้องใส่ชื่อลูกค้า (--name)' };
  if (n.length > 200) return { ok: false, error: 'ชื่อลูกค้ายาวเกิน 200 ตัวอักษร' };
  const licenseId = String(id ?? '').trim();
  if (!licenseId || licenseId.length > 64) return { ok: false, error: 'เลขที่ license ต้องยาว 1–64 ตัวอักษร' };
  if (!isIsoDate(issued)) return { ok: false, error: 'วันที่ออกต้องเป็นรูปแบบ YYYY-MM-DD' };
  if (expires != null && !isIsoDate(expires)) return { ok: false, error: 'วันหมดอายุต้องเป็นรูปแบบ YYYY-MM-DD เช่น 2027-12-31' };
  if (expires != null && expires < issued) return { ok: false, error: 'วันหมดอายุต้องไม่ก่อนวันที่ออก' };
  const codes = [];
  for (const d of devices) {
    const code = normalizeDeviceCode(d);
    if (!code) return { ok: false, error: `รหัสเครื่องไม่ถูกต้อง: ${d} (ตรวจว่าพิมพ์ครบ 16 ตัวและไม่ผิด)` };
    if (!codes.includes(code)) codes.push(code);
  }
  if (codes.length > 50) return { ok: false, error: 'ผูกได้สูงสุด 50 เครื่องต่อ key' };
  const payload = { v: LICENSE_VERSION, id: licenseId, n, i: issued };
  if (expires != null) payload.e = expires;
  if (codes.length) payload.d = codes;
  const p = String(plan ?? '').trim();
  if (p) payload.p = p.slice(0, 32);
  return { ok: true, payload };
}

function validPayload(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
  if (typeof p.id !== 'string' || !p.id || p.id.length > 64) return false;
  if (typeof p.n !== 'string' || !p.n.trim() || p.n.length > 200) return false;
  if (!isIsoDate(p.i)) return false;
  if (p.e !== undefined && !isIsoDate(p.e)) return false;
  if (p.d !== undefined) {
    if (!Array.isArray(p.d) || p.d.length === 0 || p.d.length > 50) return false;
    if (!p.d.every(code => normalizeDeviceCode(code) === code)) return false;
  }
  if (p.p !== undefined && typeof p.p !== 'string') return false;
  return true;
}

// ── token ───────────────────────────────────────────────────────────────────

/** Remove whitespace/line breaks a chat app may have inserted into a key. */
export function normalizeToken(input) {
  return String(input ?? '').replace(/\s+/g, '');
}

/** The exact text that gets signed for a payload. */
export function signingInput(payload) {
  return `${TOKEN_PREFIX}.${bytesToBase64Url(utf8.encode(JSON.stringify(payload)))}`;
}

export function assembleToken(signedText, signatureBytes) {
  return `${signedText}.${bytesToBase64Url(signatureBytes)}`;
}

/** Split a key into its parts without checking the signature. */
export function decodeToken(input) {
  const token = normalizeToken(input);
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) return null;
  try {
    const signature = base64UrlToBytes(parts[2]);
    if (signature.length !== 64) return null;
    const payload = JSON.parse(utf8Decoder.decode(base64UrlToBytes(parts[1])));
    return { token, payload, signedText: `${parts[0]}.${parts[1]}`, signature };
  } catch {
    return null;
  }
}

export function parsePublicKey(text) {
  const bytes = base64UrlToBytes(String(text).trim());
  if (bytes.length !== 32) throw new Error('public key must be 32 bytes');
  return bytes;
}

function signatureMatches(decoded, publicKeys) {
  const message = utf8.encode(decoded.signedText);
  for (const key of publicKeys) {
    try {
      if (ed.verify(decoded.signature, message, parsePublicKey(key))) return true;
    } catch { /* malformed key or point — try the next one */ }
  }
  return false;
}

/**
 * Check a license key.
 *   publicKeys  trusted public keys (base64url, 32 bytes each)
 *   deviceCode  this machine's code (canonical form)
 *   today       YYYY-MM-DD, defaults to the local date
 * Returns { status, license?, token? } where status is one of
 *   'valid' | 'missing' | 'invalid' | 'unsupported' | 'wrong-device' |
 *   'expired' | 'not-configured'
 * `license` (the decoded payload) is included whenever the signature is good,
 * so the UI can say e.g. which date a key expired on.
 */
export function verifyLicense(input, { publicKeys = [], deviceCode = '', today = localDateString() } = {}) {
  if (!publicKeys.length) return { status: 'not-configured' };
  if (!normalizeToken(input)) return { status: 'missing' };
  const decoded = decodeToken(input);
  if (!decoded || !signatureMatches(decoded, publicKeys)) return { status: 'invalid' };
  const license = decoded.payload;
  const token = decoded.token;
  if (license?.v !== LICENSE_VERSION || !validPayload(license)) return { status: 'unsupported', license, token };
  if (license.d && !license.d.includes(normalizeDeviceCode(deviceCode) || '')) {
    return { status: 'wrong-device', license, token };
  }
  if (license.e && today > license.e) return { status: 'expired', license, token };
  return { status: 'valid', license, token };
}

/** Days until the key stops working (0 = last day), or null if it never expires. */
export function daysRemaining(license, today = localDateString()) {
  if (!license?.e) return null;
  return daysBetween(today, license.e);
}

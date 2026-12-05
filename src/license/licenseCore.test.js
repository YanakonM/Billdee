import { describe, it, expect } from 'vitest';
import { generateKeyPairSync, createPrivateKey, sign } from 'node:crypto';
import {
  buildPayload, signingInput, assembleToken, verifyLicense, decodeToken,
  deviceCodeFromId, normalizeDeviceCode, daysRemaining, daysBetween, isIsoDate,
  localDateString, bytesToBase64Url, base64UrlToBytes, normalizeToken,
} from './licenseCore.js';
import { TEST_PUBLIC_KEY, DEV_TEST_TOKEN } from './testKey.js';
import { TEST_PRIVATE_KEY_PEM } from '../../e2e/fixtures/licenseTestKey.js';

function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privateKey, publicKey: publicKey.export({ format: 'jwk' }).x };
}

function signWith(privateKey, payload) {
  const text = signingInput(payload);
  return assembleToken(text, sign(null, Buffer.from(text), privateKey));
}

const seller = keyPair();
const DEVICE = deviceCodeFromId('machine:test-1');
const OTHER_DEVICE = deviceCodeFromId('machine:test-2');

function issue(fields = {}) {
  const res = buildPayload({ id: 'BD-1', name: 'ร้านสมชาย', issued: '2026-12-01', devices: [DEVICE], ...fields });
  if (!res.ok) throw new Error(res.error);
  return signWith(seller.privateKey, res.payload);
}

const opts = (extra = {}) => ({ publicKeys: [seller.publicKey], deviceCode: DEVICE, today: '2026-12-05', ...extra });

describe('device codes', () => {
  it('are stable, grouped 4-4-4-4 and differ per machine', () => {
    expect(DEVICE).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    expect(deviceCodeFromId('machine:test-1')).toBe(DEVICE);
    expect(OTHER_DEVICE).not.toBe(DEVICE);
  });

  it('normalise what people type (case, spaces, missing dashes, O/I/L look-alikes)', () => {
    const plain = DEVICE.replace(/-/g, '');
    expect(normalizeDeviceCode(plain.toLowerCase())).toBe(DEVICE);
    expect(normalizeDeviceCode(` ${DEVICE.replace(/-/g, ' ')} `)).toBe(DEVICE);
    const withLookAlikes = DEVICE.replace(/0/g, 'O').replace(/1/g, 'l');
    expect(normalizeDeviceCode(withLookAlikes)).toBe(DEVICE);
  });

  it('reject typos via the check character', () => {
    const chars = DEVICE.replace(/-/g, '').split('');
    // change one character
    chars[3] = chars[3] === 'A' ? 'B' : 'A';
    expect(normalizeDeviceCode(chars.join(''))).toBeNull();
    // swap two neighbours that differ
    const swapped = DEVICE.replace(/-/g, '').split('');
    const i = swapped.findIndex((c, k) => k < 14 && c !== swapped[k + 1]);
    [swapped[i], swapped[i + 1]] = [swapped[i + 1], swapped[i]];
    expect(normalizeDeviceCode(swapped.join(''))).toBeNull();
    expect(normalizeDeviceCode('ABCD-EFGH')).toBeNull();
    expect(normalizeDeviceCode('UUUU-UUUU-UUUU-UUUU')).toBeNull();
    expect(normalizeDeviceCode(null)).toBeNull();
  });
});

describe('verifyLicense', () => {
  it('accepts a key signed for this device', () => {
    const res = verifyLicense(issue({ expires: '2027-12-01', plan: 'pro' }), opts());
    expect(res.status).toBe('valid');
    expect(res.license).toMatchObject({ id: 'BD-1', n: 'ร้านสมชาย', e: '2027-12-01', d: [DEVICE], p: 'pro' });
  });

  it('tolerates whitespace and line breaks a chat app adds', () => {
    const token = issue();
    const broken = `  ${token.slice(0, 40)}\n${token.slice(40, 90)} \r\n${token.slice(90)}  `;
    expect(verifyLicense(broken, opts()).status).toBe('valid');
    expect(normalizeToken(broken)).toBe(token);
  });

  it('rejects a key for another device', () => {
    expect(verifyLicense(issue(), opts({ deviceCode: OTHER_DEVICE })).status).toBe('wrong-device');
  });

  it('accepts any device when the key is not bound', () => {
    expect(verifyLicense(issue({ devices: [] }), opts({ deviceCode: OTHER_DEVICE })).status).toBe('valid');
  });

  it('accepts any of several bound devices', () => {
    const token = issue({ devices: [OTHER_DEVICE, DEVICE] });
    expect(verifyLicense(token, opts()).status).toBe('valid');
    expect(verifyLicense(token, opts({ deviceCode: OTHER_DEVICE })).status).toBe('valid');
  });

  it('works through the last day and expires the day after', () => {
    const token = issue({ expires: '2026-12-31' });
    expect(verifyLicense(token, opts({ today: '2026-12-31' })).status).toBe('valid');
    const res = verifyLicense(token, opts({ today: '2027-01-01' }));
    expect(res.status).toBe('expired');
    expect(res.license.e).toBe('2026-12-31');
  });

  it('rejects edited payloads, foreign keys and garbage', () => {
    const token = issue({ expires: '2026-12-31' });
    const decoded = decodeToken(token);
    const forged = { ...decoded.payload, e: '2099-12-31' };
    const forgedToken = `${signingInput(forged)}.${token.split('.')[2]}`;
    expect(verifyLicense(forgedToken, opts()).status).toBe('invalid');

    const stranger = keyPair();
    const res = buildPayload({ id: 'X', name: 'ปลอม', issued: '2026-12-01' });
    expect(verifyLicense(signWith(stranger.privateKey, res.payload), opts()).status).toBe('invalid');

    for (const bad of ['hello', 'BD1.abc', 'BD2.a.b', 'BD1.!!!.???', `${token}x`, token.replace('BD1.', 'BD1..')]) {
      expect(verifyLicense(bad, opts()).status).toBe('invalid');
    }
  });

  it('reports missing / not-configured', () => {
    expect(verifyLicense('', opts()).status).toBe('missing');
    expect(verifyLicense('   ', opts()).status).toBe('missing');
    expect(verifyLicense(issue(), opts({ publicKeys: [] })).status).toBe('not-configured');
  });

  it('marks validly signed keys with an unknown version as unsupported', () => {
    const text = signingInput({ v: 2, id: 'X', n: 'ร้าน', i: '2026-12-01' });
    const token = assembleToken(text, sign(null, Buffer.from(text), seller.privateKey));
    expect(verifyLicense(token, opts()).status).toBe('unsupported');
  });

  it('trusts every key in the list (key rotation)', () => {
    const newSeller = keyPair();
    const res = buildPayload({ id: 'N', name: 'ร้านใหม่', issued: '2026-12-01' });
    const token = signWith(newSeller.privateKey, res.payload);
    expect(verifyLicense(token, opts({ publicKeys: [seller.publicKey, newSeller.publicKey] })).status).toBe('valid');
    expect(verifyLicense(issue(), opts({ publicKeys: ['not-a-key', newSeller.publicKey, seller.publicKey] })).status).toBe('valid');
  });

  it('the committed dev token is signed by the committed test key pair', () => {
    expect(verifyLicense(DEV_TEST_TOKEN, opts({ publicKeys: [TEST_PUBLIC_KEY] })).status).toBe('valid');
    const res = buildPayload({ id: 'T', name: 'test', issued: '2026-12-01' });
    const token = signWith(createPrivateKey(TEST_PRIVATE_KEY_PEM), res.payload);
    expect(verifyLicense(token, opts({ publicKeys: [TEST_PUBLIC_KEY] })).status).toBe('valid');
  });
});

describe('buildPayload', () => {
  it('normalises device codes and drops duplicates', () => {
    const res = buildPayload({ id: 'A', name: ' ร้าน ', issued: '2026-12-01', devices: [DEVICE.toLowerCase(), DEVICE] });
    expect(res).toEqual({ ok: true, payload: { v: 1, id: 'A', n: 'ร้าน', i: '2026-12-01', d: [DEVICE] } });
  });

  it('explains bad input in Thai', () => {
    expect(buildPayload({ id: 'A', name: '', issued: '2026-12-01' }).error).toMatch('ชื่อลูกค้า');
    expect(buildPayload({ id: 'A', name: 'x', issued: '2026-12-01', expires: '2026-02-30' }).error).toMatch('YYYY-MM-DD');
    expect(buildPayload({ id: 'A', name: 'x', issued: '2026-12-01', expires: '2026-11-30' }).error).toMatch('ไม่ก่อนวันที่ออก');
    expect(buildPayload({ id: 'A', name: 'x', issued: '2026-12-01', devices: ['1234'] }).error).toMatch('รหัสเครื่องไม่ถูกต้อง');
  });
});

describe('helpers', () => {
  it('base64url round-trips bytes', () => {
    const bytes = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255, 62, 63]);
    expect(base64UrlToBytes(bytesToBase64Url(bytes))).toEqual(bytes);
    expect(bytesToBase64Url(bytes)).not.toMatch(/[+/=]/);
    expect(() => base64UrlToBytes('a+b')).toThrow();
  });

  it('date helpers', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysRemaining({ e: '2026-12-15' }, '2026-12-05')).toBe(10);
    expect(daysRemaining({ e: '2026-12-15' }, '2026-12-16')).toBe(-1);
    expect(daysRemaining({}, '2026-12-05')).toBeNull();
    expect(localDateString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

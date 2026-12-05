// Tests for the seller's key tool (scripts/license.mjs): its keys must be
// accepted by the app's checker, and it must refuse risky/ambiguous input.
import { describe, it, expect } from 'vitest';
import {
  generateKeyPair, publicKeyFromPrivatePem, signLicense, payloadFromOptions,
  readPublicKeysFromSource, addPublicKeyToSource, addDays, parseArgs, newLicenseId,
  issuedLogLine, defaultKeyDir,
} from '../../scripts/license.mjs';
import { verifyLicense, deviceCodeFromId } from './licenseCore.js';

const DEVICE = deviceCodeFromId('machine:shop-pc');
const TODAY = '2026-12-05';

describe('scripts/license.mjs', () => {
  it('issues keys the app accepts, bound to the given device', () => {
    const { privatePem, publicKey } = generateKeyPair();
    expect(publicKeyFromPrivatePem(privatePem)).toBe(publicKey);
    const res = payloadFromOptions({ name: 'ร้านสมชาย', device: [DEVICE.toLowerCase()], days: '365' }, TODAY);
    expect(res.ok).toBe(true);
    const token = signLicense(privatePem, res.payload);
    const check = verifyLicense(token, { publicKeys: [publicKey], deviceCode: DEVICE, today: TODAY });
    expect(check.status).toBe('valid');
    expect(check.license).toMatchObject({ n: 'ร้านสมชาย', i: TODAY, e: '2027-12-05', d: [DEVICE] });
    expect(verifyLicense(token, { publicKeys: [publicKey], deviceCode: deviceCodeFromId('machine:x'), today: TODAY }).status)
      .toBe('wrong-device');
  });

  it('requires an explicit device choice and expiry', () => {
    expect(payloadFromOptions({ name: 'ร้าน', device: [], days: '30' }, TODAY).error).toMatch('--device');
    expect(payloadFromOptions({ name: 'ร้าน', device: [DEVICE] }, TODAY).error).toMatch('--lifetime');
    expect(payloadFromOptions({ name: 'ร้าน', device: [DEVICE], days: '30', lifetime: true }, TODAY).ok).toBe(false);
    expect(payloadFromOptions({ name: 'ร้าน', device: [DEVICE], 'any-device': true, lifetime: true }, TODAY).ok).toBe(false);
    expect(payloadFromOptions({ name: 'ร้าน', device: [DEVICE], days: '0' }, TODAY).ok).toBe(false);
    expect(payloadFromOptions({ name: 'ร้าน', device: [DEVICE], days: '1.5' }, TODAY).ok).toBe(false);
    expect(payloadFromOptions({ name: 'ร้าน', device: ['ABCD-EFGH-JKMN-PQR5'], days: '30' }, TODAY).error).toMatch('รหัสเครื่องไม่ถูกต้อง');

    const lifetime = payloadFromOptions({ name: 'ร้าน', 'any-device': true, lifetime: true }, TODAY);
    expect(lifetime.ok).toBe(true);
    expect(lifetime.payload.e).toBeUndefined();
    expect(lifetime.payload.d).toBeUndefined();
    const fixed = payloadFromOptions({ name: 'ร้าน', device: [DEVICE], expires: '2027-06-30', plan: 'pro', id: 'MY-1' }, TODAY);
    expect(fixed.payload).toMatchObject({ id: 'MY-1', e: '2027-06-30', p: 'pro' });
  });

  it('adds public keys to publicKey.js without duplicates and keeps old keys', () => {
    const source = "// note 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'\nexport const LICENSE_PUBLIC_KEYS = [\n];\n";
    expect(readPublicKeysFromSource(source)).toEqual([]);
    const k1 = generateKeyPair().publicKey;
    const k2 = generateKeyPair().publicKey;
    const once = addPublicKeyToSource(source, k1, 'สร้างเมื่อ 2026-12-05');
    expect(readPublicKeysFromSource(once)).toEqual([k1]);
    expect(addPublicKeyToSource(once, k1)).toBe(once);
    const twice = addPublicKeyToSource(once, k2);
    expect(readPublicKeysFromSource(twice)).toEqual([k1, k2]);
    // Windows checkout (CRLF) keeps its line endings.
    const crlf = addPublicKeyToSource(source.replace(/\n/g, '\r\n'), k1);
    expect(readPublicKeysFromSource(crlf)).toEqual([k1]);
    expect(crlf.replace(/\r\n/g, '')).not.toMatch(/\n/);
    // commented-out keys are ignored
    expect(readPublicKeysFromSource(`export const LICENSE_PUBLIC_KEYS = [\n  // '${k1}',\n];`)).toEqual([]);
  });

  it('parses CLI arguments', () => {
    expect(parseArgs(['issue', '--name', 'ร้าน ก', '--device', 'A', '--device=B,C', '--days', '30', '--no-copy']))
      .toEqual({ _: ['issue'], device: ['A', 'B', 'C'], name: 'ร้าน ก', days: '30', 'no-copy': true });
    expect(() => parseArgs(['issue', '--name'])).toThrow();
  });

  it('small helpers', () => {
    expect(addDays('2026-12-05', 365)).toBe('2027-12-05');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(newLicenseId(TODAY)).toMatch(/^BD-261205-[2-9A-HJ-NP-Z]{4}$/);
    expect(defaultKeyDir({ BILLDEE_LICENSE_DIR: '/keys' })).toBe('/keys');
    const line = issuedLogLine({ i: TODAY, id: 'A', n: 'ร้าน "ดี", สาขา 1', d: [DEVICE] }, 'BD1.x.y');
    expect(line).toBe(`${TODAY},A,"ร้าน ""ดี"", สาขา 1",${DEVICE},ไม่หมดอายุ,,BD1.x.y`);
  });
});

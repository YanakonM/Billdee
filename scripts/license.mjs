#!/usr/bin/env node
// Billdee license key tool (for the seller, not for customers).
//
//   npm run license -- keygen                    สร้างคู่กุญแจ (ทำครั้งเดียว)
//   npm run license -- issue --name "ร้านสมชาย" --device XXXX-XXXX-XXXX-XXXX --days 365
//   npm run license -- verify <key> [--device XXXX-XXXX-XXXX-XXXX]
//   npm run license -- pubkey                    แสดง public key จาก private key
//
// The private key stays in ~/.billdee-license (or --dir / BILLDEE_LICENSE_DIR),
// outside the repository. See README-LICENSE.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  buildPayload, signingInput, assembleToken, verifyLicense, decodeToken,
  normalizeDeviceCode, localDateString, isIsoDate,
} from '../src/license/licenseCore.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_KEY_FILE = path.join(REPO_ROOT, 'src', 'license', 'publicKey.js');
export const PRIVATE_KEY_NAME = 'billdee-license-private.pem';
export const ISSUED_LOG_NAME = 'issued-licenses.csv';

// ── pure helpers (unit-tested) ──────────────────────────────────────────────

export function defaultKeyDir(env = process.env) {
  return env.BILLDEE_LICENSE_DIR || path.join(os.homedir(), '.billdee-license');
}

export function generateKeyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    publicKey: publicKey.export({ format: 'jwk' }).x,
  };
}

export function publicKeyFromPrivatePem(pem) {
  return createPublicKey(createPrivateKey(pem)).export({ format: 'jwk' }).x;
}

/** Sign a payload (from buildPayload) and return the license key text. */
export function signLicense(privatePem, payload) {
  const text = signingInput(payload);
  return assembleToken(text, sign(null, Buffer.from(text, 'utf8'), createPrivateKey(privatePem)));
}

const KEY_LIST_RE = /(LICENSE_PUBLIC_KEYS\s*=\s*\[)([\s\S]*?)(\];)/;

export function readPublicKeysFromSource(source) {
  const m = KEY_LIST_RE.exec(source);
  if (!m) throw new Error('ไม่พบ LICENSE_PUBLIC_KEYS ใน src/license/publicKey.js');
  const body = m[2].split(/\r?\n/).map(line => line.replace(/\/\/.*$/, '')).join('\n');
  return [...body.matchAll(/['"`]([A-Za-z0-9_-]{43})['"`]/g)].map(x => x[1]);
}

/** Source text with `key` added to LICENSE_PUBLIC_KEYS (no-op if present). */
export function addPublicKeyToSource(source, key, note = '') {
  if (readPublicKeysFromSource(source).includes(key)) return source;
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  return source.replace(KEY_LIST_RE, (_all, open, body, close) => {
    const trimmed = body.replace(/\s*$/, '');
    const comment = note ? ` // ${note}` : '';
    return `${open}${trimmed}${eol}  '${key}',${comment}${eol}${close}`;
  });
}

export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function newLicenseId(today = localDateString()) {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  const rand = [...randomBytes(4)].map(b => alphabet[b % alphabet.length]).join('');
  return `BD-${today.slice(2).replace(/-/g, '')}-${rand}`;
}

/** Minimal argv parser: --flag value, --flag=value, repeatable --device. */
export function parseArgs(argv) {
  const out = { _: [], device: [] };
  const booleans = new Set(['any-device', 'lifetime', 'force', 'no-log', 'no-copy', 'help']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    let [name, value] = arg.slice(2).split(/=(.*)/s, 2);
    if (booleans.has(name)) { out[name] = true; continue; }
    if (value === undefined) {
      value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`--${name} ต้องตามด้วยค่า`);
      i++;
    }
    if (name === 'device') out.device.push(...value.split(',').map(s => s.trim()).filter(Boolean));
    else out[name] = value;
  }
  return out;
}

/**
 * Turn issue options into a payload. Requires an explicit device choice
 * (--device or --any-device) and an explicit expiry (--days, --expires or
 * --lifetime) so a key is never unbound or lifetime by accident.
 */
export function payloadFromOptions(opts, today = localDateString()) {
  const devices = opts.device || [];
  if (devices.length && opts['any-device']) return { ok: false, error: 'ใช้ --device กับ --any-device พร้อมกันไม่ได้' };
  if (!devices.length && !opts['any-device']) {
    return { ok: false, error: 'ต้องระบุ --device <รหัสเครื่อง> (หรือ --any-device ถ้าตั้งใจให้ใช้ได้ทุกเครื่อง)' };
  }
  const expiryFlags = ['days', 'expires', 'lifetime'].filter(k => opts[k] !== undefined);
  if (expiryFlags.length !== 1) {
    return { ok: false, error: 'ต้องเลือกอย่างใดอย่างหนึ่ง: --days <จำนวนวัน>, --expires <YYYY-MM-DD> หรือ --lifetime' };
  }
  let expires = null;
  if (opts.days !== undefined) {
    const n = Number(opts.days);
    if (!Number.isInteger(n) || n < 1 || n > 36500) return { ok: false, error: '--days ต้องเป็นจำนวนเต็ม 1–36500' };
    expires = addDays(today, n);
  } else if (opts.expires !== undefined) {
    if (!isIsoDate(opts.expires)) return { ok: false, error: '--expires ต้องเป็นรูปแบบ YYYY-MM-DD เช่น 2027-12-31' };
    expires = opts.expires;
  }
  return buildPayload({
    id: opts.id || newLicenseId(today),
    name: opts.name,
    devices,
    issued: today,
    expires,
    plan: opts.plan || '',
  });
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function issuedLogLine(payload, token) {
  return [payload.i, payload.id, payload.n, (payload.d || ['ทุกเครื่อง']).join(' '), payload.e || 'ไม่หมดอายุ', payload.p || '', token]
    .map(csvCell).join(',');
}

// ── CLI ─────────────────────────────────────────────────────────────────────

const HELP = `
Billdee license tool — สำหรับผู้ขาย ใช้ออก key ให้ลูกค้า

  npm run license -- keygen [--dir <โฟลเดอร์>] [--force]
      สร้างคู่กุญแจครั้งแรก: private key เก็บนอก repo, public key ใส่ใน src/license/publicKey.js

  npm run license -- issue --name "<ชื่อลูกค้า>" --device <รหัสเครื่อง> (--days 365 | --expires 2027-12-31 | --lifetime)
      [--device <รหัสเครื่องที่ 2> ...] [--any-device] [--plan <ชื่อแพ็กเกจ>] [--id <เลขที่>] [--key <ไฟล์ private key>]
      ออก key ให้ลูกค้า (ลูกค้าดูรหัสเครื่องได้จากหน้าเปิดใช้งานในโปรแกรม)

  npm run license -- verify "<key>" [--device <รหัสเครื่อง>]
      ตรวจ key ว่าถูกต้องไหม ออกให้ใคร หมดอายุเมื่อไหร่

  npm run license -- pubkey [--key <ไฟล์ private key>]
      แสดง public key ของ private key (ใช้ตอนกู้คืน)

private key อยู่ที่ ${path.join('~', '.billdee-license', PRIVATE_KEY_NAME)} (เปลี่ยนได้ด้วย --dir หรือ BILLDEE_LICENSE_DIR)
`;

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function readPrivateKey(opts) {
  const file = opts.key || path.join(opts.dir || defaultKeyDir(), PRIVATE_KEY_NAME);
  if (!fs.existsSync(file)) fail(`ไม่พบ private key ที่ ${file}\n  ถ้ายังไม่เคยสร้าง ให้รัน: npm run license -- keygen`);
  return { file, pem: fs.readFileSync(file, 'utf8') };
}

function copyToClipboard(text) {
  const cmd = process.platform === 'win32' ? ['clip', []]
    : process.platform === 'darwin' ? ['pbcopy', []]
    : ['xclip', ['-selection', 'clipboard']];
  try {
    const res = spawnSync(cmd[0], cmd[1], { input: text, stdio: ['pipe', 'ignore', 'ignore'], timeout: 3000 });
    return res.status === 0;
  } catch {
    return false;
  }
}

function cmdKeygen(opts) {
  const dir = opts.dir || defaultKeyDir();
  const file = path.join(dir, PRIVATE_KEY_NAME);
  if (fs.existsSync(file) && !opts.force) {
    fail(`มี private key อยู่แล้วที่ ${file}\n  ถ้าสร้างใหม่ key ที่เคยออกไปจะยังใช้ได้ (เก็บ public key เดิมไว้) แต่ต้องใช้ key ใหม่ออก key ต่อจากนี้\n  ถ้าแน่ใจ ให้รันซ้ำพร้อม --force`);
  }
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(file)) {
    const backup = path.join(dir, `billdee-license-private-${Date.now()}.pem.bak`);
    fs.copyFileSync(file, backup);
    console.log(`สำรอง private key เดิมไว้ที่ ${backup}`);
  }
  const { privatePem, publicKey } = generateKeyPair();
  fs.writeFileSync(file, privatePem, { mode: 0o600 });
  fs.writeFileSync(path.join(dir, 'README.txt'),
    'โฟลเดอร์นี้มี private key สำหรับออก license ของ Billdee\r\n' +
    '- ห้ามส่งไฟล์ .pem ให้ใคร และห้ามใส่ใน git\r\n' +
    '- สำรองไฟล์ไว้ที่ปลอดภัย (เช่น USB หรือ password manager) ถ้าหาย จะออก key ให้ลูกค้าเดิมไม่ได้\r\n' +
    `- ${ISSUED_LOG_NAME} คือรายการ key ที่ออกไปแล้ว\r\n`);

  const source = fs.readFileSync(PUBLIC_KEY_FILE, 'utf8');
  fs.writeFileSync(PUBLIC_KEY_FILE, addPublicKeyToSource(source, publicKey, `สร้างเมื่อ ${localDateString()}`));

  console.log(`
✓ สร้างคู่กุญแจแล้ว
  private key: ${file}
  public key : ${publicKey} (ใส่ใน src/license/publicKey.js แล้ว)

ขั้นต่อไป:
  1. สำรองไฟล์ private key ไว้ที่ปลอดภัย ห้ามส่งให้ใครและห้าม commit
  2. commit ไฟล์ src/license/publicKey.js แล้ว build/ออกเวอร์ชันใหม่
  3. ออก key ให้ลูกค้า: npm run license -- issue --name "ชื่อร้าน" --device <รหัสเครื่อง> --days 365
`);
}

function cmdIssue(opts) {
  const result = payloadFromOptions(opts);
  if (!result.ok) fail(result.error);
  const { file, pem } = readPrivateKey(opts);
  let publicKey;
  try { publicKey = publicKeyFromPrivatePem(pem); } catch { fail(`อ่าน private key ไม่ได้: ${file}`); }

  const token = signLicense(pem, result.payload);
  const check = verifyLicense(token, { publicKeys: [publicKey], deviceCode: result.payload.d?.[0] || '' });
  if (check.status !== 'valid') fail(`ตรวจ key ที่เพิ่งออกไม่ผ่าน (${check.status})`);

  const trusted = readPublicKeysFromSource(fs.readFileSync(PUBLIC_KEY_FILE, 'utf8'));
  const p = result.payload;
  let logFile = null;
  if (!opts['no-log']) {
    logFile = path.join(opts.dir || path.dirname(file), ISSUED_LOG_NAME);
    if (!fs.existsSync(logFile)) {
      fs.writeFileSync(logFile, '﻿วันที่ออก,เลขที่,ลูกค้า,รหัสเครื่อง,หมดอายุ,แพ็กเกจ,key\r\n');
    }
    fs.appendFileSync(logFile, issuedLogLine(p, token) + '\r\n');
  }
  const copied = !opts['no-copy'] && copyToClipboard(token);

  console.log(`
✓ ออก key แล้ว
  เลขที่   : ${p.id}
  ลูกค้า   : ${p.n}${p.p ? `\n  แพ็กเกจ  : ${p.p}` : ''}
  เครื่อง  : ${p.d ? p.d.join(', ') : 'ใช้ได้ทุกเครื่อง'}
  หมดอายุ  : ${p.e || 'ไม่มีวันหมดอายุ'}${logFile ? `\n  บันทึกใน: ${logFile}` : ''}
${trusted.includes(publicKey) ? '' : `
⚠ public key ของ private key นี้ไม่อยู่ใน src/license/publicKey.js
  โปรแกรมที่ build จาก repo นี้จะไม่รับ key นี้ (ตรวจว่าใช้ private key ถูกไฟล์)
`}
ส่ง key นี้ให้ลูกค้า${copied ? ' (คัดลอกไว้ในคลิปบอร์ดแล้ว)' : ''}:

${token}
`);
}

function cmdVerify(opts) {
  const token = opts._[1];
  if (!token) fail('ใส่ key ที่จะตรวจ: npm run license -- verify "BD1...."');
  const decoded = decodeToken(token);
  if (!decoded) fail('รูปแบบ key ไม่ถูกต้อง (ต้องเป็น BD1.xxxxx.yyyyy)');
  const trusted = readPublicKeysFromSource(fs.readFileSync(PUBLIC_KEY_FILE, 'utf8'));
  const deviceCode = opts.device[0] ? normalizeDeviceCode(opts.device[0]) : null;
  if (opts.device[0] && !deviceCode) fail(`รหัสเครื่องไม่ถูกต้อง: ${opts.device[0]}`);
  const res = verifyLicense(token, { publicKeys: trusted, deviceCode: deviceCode || decoded.payload?.d?.[0] || '' });
  const p = decoded.payload || {};
  const statusText = {
    valid: '✓ ใช้ได้',
    invalid: '✗ ลายเซ็นไม่ถูกต้อง (ไม่ได้ออกด้วย key ของเรา หรือถูกแก้ไข)',
    unsupported: '✗ รูปแบบข้อมูลใน key ไม่รองรับ',
    'wrong-device': '✗ ไม่ได้ออกให้เครื่องนี้',
    expired: '✗ หมดอายุแล้ว',
    'not-configured': '✗ ยังไม่มี public key ใน src/license/publicKey.js (รัน keygen ก่อน)',
  }[res.status] || res.status;
  console.log(`
สถานะ   : ${statusText}
เลขที่   : ${p.id ?? '-'}
ลูกค้า   : ${p.n ?? '-'}
วันที่ออก: ${p.i ?? '-'}
หมดอายุ  : ${p.e || 'ไม่มีวันหมดอายุ'}
เครื่อง  : ${p.d ? p.d.join(', ') : 'ใช้ได้ทุกเครื่อง'}${p.p ? `\nแพ็กเกจ  : ${p.p}` : ''}
`);
  if (res.status !== 'valid') process.exitCode = 1;
}

function cmdPubkey(opts) {
  const { pem } = readPrivateKey(opts);
  console.log(publicKeyFromPrivatePem(pem));
}

export function main(argv = process.argv.slice(2)) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { fail(e.message); }
  const command = opts._[0];
  if (!command || opts.help || command === 'help') { console.log(HELP); return; }
  if (command === 'keygen') return cmdKeygen(opts);
  if (command === 'issue') return cmdIssue(opts);
  if (command === 'verify') return cmdVerify(opts);
  if (command === 'pubkey') return cmdPubkey(opts);
  fail(`ไม่รู้จักคำสั่ง "${command}"\n${HELP}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}

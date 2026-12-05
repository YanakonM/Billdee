import { test, expect } from '@playwright/test';
import { generateKeyPairSync, sign } from 'node:crypto';
import { expectToast, signTestLicense, isoDaysFromNow } from './helpers.js';
import { buildPayload, signingInput, assembleToken, deviceCodeFromId } from '../src/license/licenseCore.js';

// Start without a license (the config gives every other test one).
test.use({ storageState: { cookies: [], origins: [] } });

const DEVICE_CODE = /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/;

async function openLocked(page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'เปิดใช้งาน Billdee' })).toBeVisible();
  const code = (await page.getByTestId('device-code').textContent()).trim();
  expect(code).toMatch(DEVICE_CODE);
  return code;
}

async function enterKey(page, key) {
  await page.getByLabel('License key').fill(key);
  await page.getByRole('button', { name: 'เปิดใช้งาน', exact: true }).click();
}

test.describe('ระบบ key', () => {
  test('ยังไม่มี key → เข้าแอปไม่ได้ เห็นรหัสเครื่อง และรหัสเดิมหลังรีโหลด', async ({ page }) => {
    const code = await openLocked(page);
    await expect(page.locator('.sidebar')).toHaveCount(0);
    await expect(page.locator('.page-title')).toHaveCount(0);
    // Deep links are locked too.
    await page.goto('/invoices');
    await expect(page.getByRole('heading', { name: 'เปิดใช้งาน Billdee' })).toBeVisible();
    await expect(page.getByTestId('device-code')).toHaveText(code);
    await expect(page.getByRole('button', { name: 'เปิดใช้งาน', exact: true })).toBeDisabled();
  });

  test('key ผิดรูปแบบ / ถูกแก้ / ออกด้วยกุญแจอื่น → ไม่ผ่าน', async ({ page }) => {
    await openLocked(page);
    const alert = page.getByRole('alert');

    await enterKey(page, 'สวัสดี-123');
    await expect(alert).toContainText('key ไม่ถูกต้อง');

    // Signed by a key the app doesn't trust.
    const { privateKey } = generateKeyPairSync('ed25519');
    const { payload } = buildPayload({ id: 'FAKE', name: 'ปลอม', issued: '2026-01-01' });
    const text = signingInput(payload);
    await enterKey(page, assembleToken(text, sign(null, Buffer.from(text), privateKey)));
    await expect(alert).toContainText('key ไม่ถูกต้อง');

    // A real key with its expiry edited (signature no longer matches).
    const real = signTestLicense({ expires: '2026-01-31' });
    const [, , sig] = real.split('.');
    const edited = `${signingInput({ v: 1, id: 'E2E-1', n: 'ร้านทดสอบ e2e', i: '2026-01-01', e: '2099-12-31' })}.${sig}`;
    await enterKey(page, edited);
    await expect(alert).toContainText('key ไม่ถูกต้อง');
    await expect(page.locator('.sidebar')).toHaveCount(0);
  });

  test('key ของเครื่องอื่น / หมดอายุ → ไม่ผ่าน พร้อมบอกเหตุผล', async ({ page }) => {
    const code = await openLocked(page);
    const alert = page.getByRole('alert');

    await enterKey(page, signTestLicense({ devices: [deviceCodeFromId('install:another-pc')] }));
    await expect(alert).toContainText('ออกให้เครื่องอื่น');

    await enterKey(page, signTestLicense({ devices: [code], expires: isoDaysFromNow(-1) }));
    await expect(alert).toContainText('หมดอายุแล้ว');
    await expect(page.locator('.sidebar')).toHaveCount(0);
  });

  test('key ถูกต้องของเครื่องนี้ → เปิดใช้ได้ จำไว้หลังรีโหลด เตือนก่อนหมดอายุ และเปลี่ยน key ได้', async ({ page }) => {
    const code = await openLocked(page);
    // Pasted from a chat app: wrapped onto several lines.
    const key = signTestLicense({ name: 'ร้านสมชายการค้า', devices: [code], expires: isoDaysFromNow(10), id: 'BD-E2E-0001' });
    await enterKey(page, `${key.slice(0, 60)}\n${key.slice(60, 150)}\n${key.slice(150)}`);
    await expect(page.locator('.page-title')).toHaveText('แดชบอร์ด');

    const banner = page.getByTestId('license-expiry-banner');
    await expect(banner).toContainText('license จะหมดอายุในอีก 10 วัน');

    await page.reload();
    await expect(page.locator('.page-title')).toHaveText('แดชบอร์ด');

    // Banner button → Settings → license tab.
    await banner.getByRole('button', { name: 'ใส่ key ใหม่' }).click();
    await expect(page.locator('.page-title')).toHaveText('ตั้งค่า');
    const details = page.getByTestId('license-details');
    await expect(details).toContainText('ร้านสมชายการค้า');
    await expect(details).toContainText('BD-E2E-0001');
    await expect(details).toContainText('อีก 10 วัน');
    await expect(details).toContainText('เครื่องนี้เท่านั้น');
    await expect(page.getByTestId('device-code')).toHaveText(code);

    // A bad new key is refused and the app stays unlocked.
    await page.getByLabel('เปลี่ยน / ต่ออายุ key').fill(signTestLicense({ devices: [deviceCodeFromId('install:x')] }));
    await page.getByRole('button', { name: 'ใช้ key ใหม่' }).click();
    await expect(page.getByRole('alert')).toContainText('ออกให้เครื่องอื่น');
    await expect(details).toContainText('ร้านสมชายการค้า');

    // Renew with a key that never expires.
    await page.getByLabel('เปลี่ยน / ต่ออายุ key').fill(signTestLicense({ name: 'ร้านสมชายการค้า', devices: [code], id: 'BD-E2E-0002' }));
    await page.getByRole('button', { name: 'ใช้ key ใหม่' }).click();
    await expectToast(page, 'ใช้ key ใหม่เรียบร้อยแล้ว');
    await expect(details).toContainText('BD-E2E-0002');
    await expect(details).toContainText('ไม่มีวันหมดอายุ');

    await page.locator('a[href="/"]').click();
    await expect(page.locator('.page-title')).toHaveText('แดชบอร์ด');
    await expect(page.getByTestId('license-expiry-banner')).toHaveCount(0);
  });

  test('key หมดอายุระหว่างที่บันทึกไว้ → เปิดครั้งต่อไปถูกล็อก แต่ใส่ key ใหม่ได้', async ({ page }) => {
    const code = await openLocked(page);
    // Simulate a key that was valid when entered but has since expired.
    await page.evaluate((k) => localStorage.setItem('billdee.license', k),
      signTestLicense({ devices: [code], expires: isoDaysFromNow(-3) }));
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('หมดอายุแล้ว');
    await enterKey(page, signTestLicense({ devices: [code], expires: isoDaysFromNow(365) }));
    await expect(page.locator('.page-title')).toHaveText('แดชบอร์ด');
    await expect(page.getByTestId('license-expiry-banner')).toHaveCount(0);
  });
});

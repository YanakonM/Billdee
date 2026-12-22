// Shared actions for the Billdee E2E suite. Kept small on purpose — each
// helper wraps one user-visible action and waits on visible outcomes
// (headers, toasts), never on fixed timeouts.
import fs from 'node:fs';
import path from 'node:path';
import { createPrivateKey, sign } from 'node:crypto';
import { expect } from '@playwright/test';
import { buildPayload, signingInput, assembleToken } from '../src/license/licenseCore.js';
import { TEST_PRIVATE_KEY_PEM } from './fixtures/licenseTestKey.js';

/** A license key signed with the test key (accepted by the e2e build only). */
export function signTestLicense({ name = 'ร้านทดสอบ e2e', devices = [], issued = '2026-01-01', expires = null, id = 'E2E-1' } = {}) {
  const res = buildPayload({ id, name, devices, issued, expires });
  if (!res.ok) throw new Error(res.error);
  const text = signingInput(res.payload);
  return assembleToken(text, sign(null, Buffer.from(text), createPrivateKey(TEST_PRIVATE_KEY_PEM)));
}

/** YYYY-MM-DD for today + n days (local time, like the app). */
export function isoDaysFromNow(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Open the app and wait until the dashboard has rendered. */
export async function openApp(page) {
  await page.goto('/');
  await expect(page.locator('.page-title')).toHaveText('แดชบอร์ด');
}

/** Navigate via the sidebar and wait for the destination page title. */
export async function goTo(page, href, expectedTitle) {
  await page.locator(`a[href="${href}"]`).click();
  await expect(page.locator('.page-title')).toHaveText(expectedTitle);
}

/** Assert a toast containing the given text appears. */
export async function expectToast(page, text) {
  await expect(page.locator('.toast', { hasText: text }).first()).toBeVisible();
}

/** Add a product via the Products modal. stock '' = not tracked. */
export async function addProduct(page, { name, price, costPrice = '', stock = '', barcode = '' }) {
  await page.getByRole('button', { name: 'เพิ่มสินค้า', exact: true }).click();
  const modal = page.locator('.modal');
  await expect(modal).toBeVisible();
  // Wait for the auto-generated product code — the form is ready then.
  await expect(modal.locator('input[type="text"]').first()).toHaveValue(/^P-/);
  if (barcode) await modal.locator('input[type="text"]').nth(1).fill(barcode);
  await modal.locator('input[type="text"]').nth(2).fill(name);
  if (costPrice !== '') await modal.locator('input[type="number"]').nth(0).fill(String(costPrice));
  await modal.locator('input[type="number"]').nth(1).fill(String(price));
  if (stock !== '') await modal.locator('input[type="number"]').nth(2).fill(String(stock));
  await modal.getByRole('button', { name: 'เพิ่มสินค้า', exact: true }).click();
  // Success closes the modal and the new row appears (validation failures
  // keep the modal open — a much clearer failure signal than a missed toast).
  await expect(modal).toBeHidden();
  await expect(page.locator('.data-table tbody tr', { hasText: name })).toBeVisible();
}

/** On the create-invoice page: add a free-text line item to the first empty row. */
export async function fillManualItem(page, { description, qty = 1, price, discount }) {
  const row = page.locator('.data-table tbody tr').first();
  await row.getByPlaceholder('ชื่อสินค้า / บริการ').fill(description);
  await row.locator('input[type="number"]').nth(0).fill(String(qty));
  await row.locator('input[type="number"]').nth(1).fill(String(price));
  if (discount !== undefined) await row.locator('input[type="number"]').nth(2).fill(String(discount));
}

/** Pick a saved product into the bill via the product quick-search. */
export async function pickProduct(page, query) {
  await page.locator('input[placeholder^="ค้นหาสินค้า"]').fill(query);
  const option = page.locator('.autocomplete-item', { hasText: query }).first();
  await expect(option).toBeVisible();
  await option.click();
}

/** Headless Chrome can't show the native "save as" dialog — make the app use
 *  its download fallback so PDFs arrive as Playwright downloads. Call before
 *  openApp(). */
export async function useDownloadFallback(page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true, writable: true });
  });
}

/** Click a "PDF" button and read the downloaded file: page count, page
 *  sizes in points, number of page images. Set PDF_OUT=<dir> to keep copies. */
export async function downloadPdf(page, button, label = '') {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const file = await download.path();
  const buf = fs.readFileSync(file);
  const text = buf.toString('latin1');
  const boxes = [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m => [parseFloat(m[1]), parseFloat(m[2])]);
  if (process.env.PDF_OUT) {
    fs.mkdirSync(process.env.PDF_OUT, { recursive: true });
    fs.copyFileSync(file, path.join(process.env.PDF_OUT, `${label}${label ? '-' : ''}${download.suggestedFilename()}`));
  }
  return {
    name: download.suggestedFilename(),
    header: text.slice(0, 8),
    eof: text.trimEnd().endsWith('%%EOF'),
    pages: boxes.length,
    boxes,
    images: (text.match(/\/Subtype \/Image/g) || []).length,
    bytes: buf.length,
  };
}

/** Points → millimetres (rounded to 0.1). */
export const ptToMm = pt => Math.round((pt * 25.4 / 72) * 10) / 10;

/** Wait for the newest print iframe to be laid out (sheets split by
 *  autoPaginatePrintPages, or a receipt slip) and return that frame. The
 *  preview shown in the print window is skipped: only the document sent to
 *  the printer counts. */
export async function waitForPrintFrame(page) {
  let frame;
  await expect.poll(async () => {
    const frames = page.frames().filter(f => f !== page.mainFrame()).reverse();
    for (const f of frames) {
      const el = await f.frameElement().catch(() => null);
      if (!el || (await el.getAttribute('data-print-preview')) !== null) continue;
      const n = await f.evaluate(() => (document.querySelector('[data-autopaginate]')
        ? -1
        : document.querySelectorAll('.print-page, [data-receipt-root]').length)).catch(() => -1);
      if (n > 0) { frame = f; return n; }
    }
    return -1;
  }, { timeout: 10000 }).toBeGreaterThan(0);
  return frame;
}

/** For every printed sheet: how far content sticks out past the printable
 *  area (px, ≤ 1 is fine), and which sections it holds. */
export async function measureSheets(frame) {
  return frame.evaluate(() => [...document.querySelectorAll('.print-page')].map(p => {
    const cs = getComputedStyle(p);
    const pr = p.getBoundingClientRect();
    const bottom = pr.bottom - parseFloat(cs.paddingBottom);
    const right = pr.right - parseFloat(cs.paddingRight);
    let maxBottom = 0; let maxRight = 0;
    p.querySelectorAll('.print-page-inner *').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      maxBottom = Math.max(maxBottom, r.bottom);
      maxRight = Math.max(maxRight, r.right);
    });
    return {
      overflowY: Math.round(maxBottom - bottom),
      overflowX: Math.round(maxRight - right),
      hasHeader: !!p.querySelector('[data-print-section="header"]'),
      hasTotals: !!p.querySelector('[data-print-footer]'),
      label: p.querySelector('[data-page-label]')?.textContent || '',
      text: p.innerText,
    };
  }));
}

/** The sheets shown in the open print window (the preview iframe). */
export function printPreview(page) {
  return page.frameLocator('.modal iframe[data-print-preview]');
}

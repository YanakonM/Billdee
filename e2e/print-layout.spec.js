import { test, expect } from '@playwright/test';
import { openApp, goTo, waitForPrintFrame, measureSheets, printPreview } from './helpers.js';

// Fill the bill with `count` rows; `name(i)` gives each description.
async function fillRows(page, count, name, price = '123456.75') {
  const addRow = page.getByRole('button', { name: 'เพิ่มรายการ' });
  // The form is locked until its settings are loaded.
  await expect(addRow).toBeEnabled();
  for (let i = 1; i < count; i++) {
    await addRow.dispatchEvent('click');
  }
  const rows = page.locator('.data-table tbody tr');
  await expect(rows).toHaveCount(count);
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    await row.getByPlaceholder('ชื่อสินค้า / บริการ').fill(name(i));
    await row.locator('input[type="number"]').nth(1).fill(price);
  }
}

// Regression test for "text overflowing the paper": an invoice with many
// long line items must print as whole sheets — nothing taller or wider than
// the page, the header repeated on each sheet, and the totals only once —
// at full text size (pages are split, never shrunk).
test('พิมพ์บิลรายการเยอะ ชื่อสินค้ายาว → ทุกหน้าอยู่ในกระดาษ ไม่ล้น', async ({ page }) => {
  await openApp(page);
  await goTo(page, '/create-invoice', 'สร้างใบเสร็จ');

  const longName = 'ปูนซีเมนต์ปอร์ตแลนด์ประเภทหนึ่งสำหรับงานโครงสร้างคอนกรีตเสริมเหล็กขนาดบรรจุห้าสิบกิโลกรัม SKU-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  await fillRows(page, 18, i => (i % 2 ? `สินค้า ${i + 1}` : `${i + 1} ${longName}`));

  // "Print" opens the print window (text size + preview); its button prints.
  await page.getByTitle('พิมพ์ตามขนาดที่เลือก').dispatchEvent('click');
  await page.locator('.modal').getByRole('button', { name: 'พิมพ์ (A4)' }).click();

  // The print document lives in a hidden iframe; wait until it has been split
  // into sheets (autoPaginatePrintPages removes data-autopaginate).
  const frame = await waitForPrintFrame(page);

  const sheets = await frame.evaluate(() => [...document.querySelectorAll('.print-page')].map(p => {
    const cs = getComputedStyle(p);
    const pr = p.getBoundingClientRect();
    const top = pr.top + parseFloat(cs.paddingTop);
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
      zoom: p.querySelector('.print-page-inner').style.zoom || '1',
      fontSize: getComputedStyle(p.querySelector('tbody td') || p).fontSize,
      overflowY: Math.round(maxBottom - bottom),
      overflowX: Math.round(maxRight - right),
      hasHeader: !!p.querySelector('[data-print-section="header"]'),
      hasTotals: !!p.querySelector('[data-print-footer]'),
      label: p.querySelector('[data-page-label]')?.textContent || '',
      top,
    };
  }));

  for (const s of sheets) {
    // fits by splitting pages, not by shrinking the text
    expect(s.zoom).toBe('1');
    expect(s.fontSize).toBe('13px');
    expect(s.overflowY).toBeLessThanOrEqual(1);
    expect(s.overflowX).toBeLessThanOrEqual(1);
    expect(s.hasHeader).toBe(true);
  }
  expect(sheets.filter(s => s.hasTotals)).toHaveLength(1);
  expect(sheets[sheets.length - 1].hasTotals).toBe(true);
  expect(sheets[0].label).toBe(`หน้า 1/${sheets.length}`);
});

// The text size is picked in the print window: the preview shows the sheets
// as they will print, a smaller size fits more rows on a sheet, the printout
// uses the size shown, and the choice is remembered for that paper.
test('เลือกขนาดตัวอักษรก่อนพิมพ์ → ตัวอย่างกระดาษเปลี่ยนตาม พิมพ์ตามที่เลือก และจำค่าไว้', async ({ page }) => {
  await openApp(page);
  await goTo(page, '/create-invoice', 'สร้างใบเสร็จ');
  await fillRows(page, 25, i => `สินค้า ${i + 1}`, '100');

  await page.getByTitle('พิมพ์ตามขนาดที่เลือก').dispatchEvent('click');
  const modal = page.locator('.modal');
  const count = modal.getByTestId('print-sheet-count');
  const size = modal.locator('.print-font-value');
  await expect(size).toHaveText('13 px');
  await expect(count).toHaveText(/^พิมพ์ 2 แผ่น/);
  await expect(printPreview(page).locator('.print-page')).toHaveCount(2);

  // 12px: all 25 rows and the totals on one A4 sheet.
  await modal.getByRole('button', { name: 'ตัวอักษรเล็กลง' }).click();
  await modal.getByRole('button', { name: 'ตัวอักษรเล็กลง' }).click();
  await expect(size).toHaveText('12 px');
  await expect(count).toHaveText('พิมพ์ 1 แผ่น');
  await expect(printPreview(page).locator('.print-page')).toHaveCount(1);
  await expect(printPreview(page).locator('.print-page tbody tr')).toHaveCount(25);

  await modal.getByRole('button', { name: 'พิมพ์ (A4)' }).click();
  const frame = await waitForPrintFrame(page);
  const sheets = await measureSheets(frame);
  expect(sheets).toHaveLength(1);
  expect(sheets[0].hasTotals).toBe(true);
  expect(sheets[0].overflowY).toBeLessThanOrEqual(1);
  expect(sheets[0].overflowX).toBeLessThanOrEqual(1);
  const printed = await frame.evaluate(() => ({
    rows: document.querySelectorAll('tbody tr').length,
    fontSize: getComputedStyle(document.querySelector('tbody td')).fontSize,
    zoom: document.querySelector('.print-page-inner').style.zoom || '1',
  }));
  expect(printed).toEqual({ rows: 25, fontSize: '12px', zoom: '1' });

  // Remembered for A4 the next time the window opens.
  await modal.getByRole('button', { name: 'ปิด' }).click();
  await page.getByTitle('พิมพ์ตามขนาดที่เลือก').dispatchEvent('click');
  await expect(modal.locator('.print-font-value')).toHaveText('12 px');
  await expect(modal.getByRole('button', { name: 'ขนาดปกติ' })).toBeVisible();
});

import { test, expect } from '@playwright/test';
import { openApp, goTo } from './helpers.js';

// Regression test for "text overflowing the paper": an invoice with many
// long line items must print as whole sheets — nothing taller or wider than
// the page, the header repeated on each sheet, and the totals only once —
// at full text size (pages are split, never shrunk).
test('พิมพ์บิลรายการเยอะ ชื่อสินค้ายาว → ทุกหน้าอยู่ในกระดาษ ไม่ล้น', async ({ page }) => {
  await openApp(page);
  await goTo(page, '/create-invoice', 'สร้างใบเสร็จ');

  const longName = 'ปูนซีเมนต์ปอร์ตแลนด์ประเภทหนึ่งสำหรับงานโครงสร้างคอนกรีตเสริมเหล็กขนาดบรรจุห้าสิบกิโลกรัม SKU-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const count = 18;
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
    await row.getByPlaceholder('ชื่อสินค้า / บริการ').fill(i % 2 ? `สินค้า ${i + 1}` : `${i + 1} ${longName}`);
    await row.locator('input[type="number"]').nth(1).fill('123456.75');
  }

  await page.getByTitle('พิมพ์ตามขนาดที่เลือก').dispatchEvent('click');

  // The print document lives in a hidden iframe; wait until it has been split
  // into sheets (autoPaginatePrintPages removes data-autopaginate).
  let frame;
  await expect.poll(async () => {
    frame = page.frames().find(f => f !== page.mainFrame());
    if (!frame) return -1;
    return frame.evaluate(() => (document.querySelector('[data-autopaginate]') ? -1 : document.querySelectorAll('.print-page').length)).catch(() => -1);
  }, { timeout: 10000 }).toBeGreaterThan(1);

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

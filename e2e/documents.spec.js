import { test, expect } from '@playwright/test';
import {
  openApp, goTo, fillManualItem, expectToast, useDownloadFallback,
  downloadPdf, ptToMm, waitForPrintFrame, measureSheets, printPreview,
} from './helpers.js';

const LONG_NAME = 'ปูนซีเมนต์ปอร์ตแลนด์ประเภทหนึ่งสำหรับงานโครงสร้างคอนกรีตเสริมเหล็กขนาดบรรจุห้าสิบกิโลกรัม SKU-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

test.beforeEach(async ({ page }) => {
  await useDownloadFallback(page);
});

test.describe('บันทึก PDF / ใบเสร็จความร้อน', () => {
  test('ใบเสร็จ A4 → ปุ่ม PDF ได้ไฟล์ PDF ขนาด A4 ชื่อไฟล์ตามเลขที่', async ({ page }) => {
    await openApp(page);
    await goTo(page, '/create-invoice', 'สร้างใบเสร็จ');
    await fillManualItem(page, { description: LONG_NAME, qty: 3, price: 1234.5 });

    const pdf = await downloadPdf(page, page.getByTitle('บันทึกเป็นไฟล์ PDF'), 'invoice-a4');
    expect(pdf.name).toBe('ใบเสร็จรับเงิน INV-000001.pdf');
    expect(pdf.header).toBe('%PDF-1.4');
    expect(pdf.eof).toBe(true);
    expect(pdf.pages).toBe(1);
    expect(pdf.images).toBe(1);
    expect(ptToMm(pdf.boxes[0][0])).toBe(210);
    expect(ptToMm(pdf.boxes[0][1])).toBe(297);
    await expectToast(page, 'ดาวน์โหลด PDF แล้ว');
  });

  test('ใบเสร็จ 80mm → พิมพ์ไม่ล้นขอบที่หัวพิมพ์ถึง และ PDF กว้าง 80mm', async ({ page }) => {
    await openApp(page);
    await goTo(page, '/create-invoice', 'สร้างใบเสร็จ');
    await fillManualItem(page, { description: LONG_NAME, qty: 2, price: 1234567.89 });
    await page.getByLabel('ขนาดกระดาษสำหรับพิมพ์').selectOption('80mm');

    // Preview shows the slip, not an A4 sheet.
    await page.getByRole('button', { name: 'ดูตัวอย่าง' }).click();
    await expect(printPreview(page).locator('[data-receipt-root]')).toBeVisible();
    await page.locator('.modal').getByRole('button', { name: 'ปิด' }).click();

    // "Print" opens the same window first; its print button prints.
    await page.getByTitle('พิมพ์ตามขนาดที่เลือก').click();
    await page.locator('.modal').getByRole('button', { name: 'พิมพ์ (80mm)' }).click();
    const frame = await waitForPrintFrame(page);
    const slip = await frame.evaluate(() => {
      const root = document.querySelector('[data-receipt-root]');
      const cs = getComputedStyle(root);
      const r = root.getBoundingClientRect();
      const left = r.left + parseFloat(cs.paddingLeft);
      const right = r.right - parseFloat(cs.paddingRight);
      let outside = 0;
      root.querySelectorAll('*').forEach(el => {
        const b = el.getBoundingClientRect();
        if (!b.width) return;
        if (b.left < left - 1 || b.right > right + 1) outside++;
      });
      return { widthMm: Math.round(r.width * 25.4 / 96), outside, text: root.innerText };
    });
    expect(slip.widthMm).toBe(80);
    expect(slip.outside).toBe(0);
    expect(slip.text).toContain('1,234,567.89');
    expect(slip.text).toContain('2,469,135.78');

    await page.locator('.modal').getByRole('button', { name: 'ปิด' }).click();
    const pdf = await downloadPdf(page, page.getByTitle('บันทึกเป็นไฟล์ PDF'), 'thermal-80');
    expect(pdf.pages).toBe(1);
    expect(ptToMm(pdf.boxes[0][0])).toBe(80);
    expect(pdf.boxes[0][1]).toBeGreaterThan(pdf.boxes[0][0]);
  });
});

test.describe('ใบเสนอราคา', () => {
  async function createQuotation(page, { customer = 'ร้านทดสอบ', rows }) {
    await goTo(page, '/quotations', 'ใบเสนอราคา');
    await page.getByRole('button', { name: 'สร้างใบเสนอราคา' }).click();
    await expect(page.locator('.page-title')).toHaveText('สร้างใบเสนอราคาใหม่');
    await page.getByPlaceholder('พิมพ์ชื่อลูกค้า, ชื่อร้าน, หรือเบอร์โทร...').fill(customer);
    for (let i = 0; i < rows.length; i++) {
      if (i > 0) await page.getByRole('button', { name: 'เพิ่มรายการ' }).click();
      const row = page.locator('.data-table tbody tr').nth(i);
      await row.getByPlaceholder('ชื่อสินค้า / บริการ').fill(rows[i].description);
      await row.locator('input[type="number"]').nth(0).fill(String(rows[i].qty ?? 1));
      if (rows[i].unit) await row.getByPlaceholder('ชิ้น').fill(rows[i].unit);
      await row.locator('input[type="number"]').nth(1).fill(String(rows[i].price));
    }
    await page.getByRole('button', { name: 'บันทึก', exact: true }).click();
    await expectToast(page, 'บันทึกใบเสนอราคาสำเร็จ');
    await expect(page.locator('.page-title')).toHaveText('ใบเสนอราคา');
  }

  test('สร้าง → แก้ไขแล้วหน่วยไม่หาย → พิมพ์ A5 หัวกระดาษเต็ม ไม่ล้น → PDF ขนาด A5', async ({ page }) => {
    await openApp(page);
    await createQuotation(page, {
      rows: [
        { description: 'งานติดตั้งระบบไฟ', qty: 2, unit: 'จุด', price: 1500 },
        { description: 'ค่าเดินทาง', qty: 1, price: 300 },
      ],
    });
    const row = page.locator('.data-table tbody tr').first();
    await expect(row).toContainText('QT-000001');
    await expect(row).toContainText('3,300.00');

    // Edit keeps the unit (it used to be dropped).
    await row.getByTitle('แก้ไข').click();
    await expect(page.locator('.page-title')).toHaveText('แก้ไขใบเสนอราคา');
    await expect(page.locator('.data-table tbody tr').first().getByPlaceholder('ชิ้น')).toHaveValue('จุด');
    await page.getByRole('button', { name: 'ยกเลิก' }).click();

    // Preview → A5 → print.
    await page.locator('.data-table tbody tr').first().getByTitle('ดู / PDF').click();
    const modal = page.locator('.modal');
    await expect(printPreview(page).locator('[data-print-section="header"]')).toContainText('ใบเสนอราคา');
    await modal.getByLabel('ขนาดกระดาษสำหรับพิมพ์').selectOption('A5');
    // Receipt-printer sizes are not offered for quotations.
    await expect(modal.getByLabel('ขนาดกระดาษสำหรับพิมพ์').locator('option[value="80mm"]')).toHaveCount(0);

    const pdf = await downloadPdf(page, modal.getByRole('button', { name: 'บันทึก PDF' }), 'quotation-a5');
    expect(pdf.name).toBe('ใบเสนอราคา QT-000001.pdf');
    expect(pdf.pages).toBe(1);
    expect(ptToMm(pdf.boxes[0][0])).toBe(148);
    expect(ptToMm(pdf.boxes[0][1])).toBe(210);

    await modal.getByRole('button', { name: 'พิมพ์ (A5)' }).click();
    const frame = await waitForPrintFrame(page);
    const sheets = await measureSheets(frame);
    expect(sheets).toHaveLength(1);
    const [sheet] = sheets;
    expect(sheet.overflowY).toBeLessThanOrEqual(1);
    expect(sheet.overflowX).toBeLessThanOrEqual(1);
    expect(sheet.hasHeader).toBe(true);
    expect(sheet.hasTotals).toBe(true);
    expect(sheet.text).toContain('บริษัท ตัวอย่าง จำกัด');
    expect(sheet.text).toContain('ร้านทดสอบ');
    expect(sheet.text).toContain('จุด');
    expect(sheet.text).toContain('3,300.00');
    expect(sheet.text).toContain('ใช้ได้ถึง');
  });

  test('รายการเยอะ ชื่อยาว → พิมพ์ A4 หลายหน้า หัวกระดาษทุกหน้า ยอดรวมหน้าสุดท้าย ไม่ล้น', async ({ page }) => {
    await openApp(page);
    const rows = Array.from({ length: 16 }, (_, i) => ({
      description: i % 2 ? `รายการ ${i + 1}` : `${i + 1} ${LONG_NAME}`,
      qty: 1,
      price: 99999.99,
    }));
    await createQuotation(page, { rows });
    await page.locator('.data-table tbody tr').first().getByTitle('พิมพ์').click();
    await page.locator('.modal').getByRole('button', { name: 'พิมพ์ (A4)' }).click();
    const frame = await waitForPrintFrame(page);
    const sheets = await measureSheets(frame);
    expect(sheets.length).toBeGreaterThan(1);
    for (const s of sheets) {
      expect(s.overflowY).toBeLessThanOrEqual(1);
      expect(s.overflowX).toBeLessThanOrEqual(1);
      expect(s.hasHeader).toBe(true);
    }
    expect(sheets.filter(s => s.hasTotals)).toHaveLength(1);
    expect(sheets[sheets.length - 1].hasTotals).toBe(true);
    expect(sheets[0].label).toBe(`หน้า 1/${sheets.length}`);
  });

  test('แปลงเป็นใบเสร็จต้องยืนยันก่อน และได้ใบเสร็จใบเดียว', async ({ page }) => {
    await openApp(page);
    await createQuotation(page, { rows: [{ description: 'ชุดโต๊ะทำงาน', qty: 1, price: 4500 }] });

    const row = page.locator('.data-table tbody tr').first();
    await row.getByTitle('แปลงเป็นใบเสร็จ').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('QT-000001');
    // Cancel → nothing happens.
    await dialog.getByRole('button', { name: 'ยกเลิก' }).click();
    await expect(row).toContainText('รอตอบรับ');

    await row.getByTitle('แปลงเป็นใบเสร็จ').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'แปลงเป็นใบเสร็จ' }).click();
    await expectToast(page, 'แปลงเป็นใบเสร็จ INV-000001 สำเร็จ');
    await expect(row).toContainText('แปลงเป็นใบเสร็จแล้ว');
    await expect(row.getByTitle('แปลงเป็นใบเสร็จ')).toHaveCount(0);

    await goTo(page, '/invoices', 'ประวัติใบเสร็จ');
    const invoices = page.locator('.data-table tbody tr');
    await expect(invoices).toHaveCount(1);
    await expect(invoices.first()).toContainText('INV-000001');
    await expect(invoices.first()).toContainText('จาก QT-000001');
    await expect(invoices.first()).toContainText('4,500.00');
  });
});

test.describe('ใบลดหนี้ / ใบเพิ่มหนี้', () => {
  test('ลดหนี้ครั้งที่สองนับยอดที่ลดไปแล้ว → เกินยอดคงเหลือถูกบล็อก → พิมพ์/PDF มีข้อมูลครบ', async ({ page }) => {
    await openApp(page);
    await goTo(page, '/create-invoice', 'สร้างใบเสร็จ');
    await fillManualItem(page, { description: 'สินค้าทดสอบลดหนี้', qty: 5, price: 100 });
    await page.getByRole('button', { name: 'บันทึก', exact: true }).click();
    await expectToast(page, 'บันทึกใบเสร็จสำเร็จ');

    await goTo(page, '/credit-notes', 'ใบลดหนี้ / ใบเพิ่มหนี้');

    async function newCreditNote(amount, reason) {
      await page.getByRole('button', { name: 'ใบลดหนี้', exact: true }).click();
      const modal = page.locator('.modal');
      await expect(modal.locator('.modal-title')).toHaveText('สร้างใบลดหนี้');
      await modal.getByLabel('อ้างอิงใบเสร็จ').selectOption({ index: 1 });
      await modal.getByPlaceholder(/สินค้าชำรุด/).fill(reason);
      await modal.getByPlaceholder('0.00').fill(String(amount));
      return modal;
    }

    let modal = await newCreditNote(300, 'คืนสินค้า 3 ชิ้น');
    await modal.getByRole('button', { name: 'บันทึก', exact: true }).click();
    await expectToast(page, 'บันทึกใบลดหนี้สำเร็จ');
    await expect(modal).toBeHidden();

    // Only 200 is left on the bill now.
    modal = await newCreditNote(300, 'คืนเพิ่ม');
    await expect(modal.getByTestId('note-invoice-summary')).toContainText('200.00');
    await modal.getByRole('button', { name: 'บันทึก', exact: true }).click();
    await expectToast(page, 'ลดหนี้ได้ไม่เกินยอดคงเหลือของบิล (200.00 บาท)');
    await modal.getByPlaceholder('0.00').fill('200');
    await modal.getByRole('button', { name: 'บันทึก', exact: true }).click();
    await expectToast(page, 'บันทึกใบลดหนี้สำเร็จ');
    await expect(page.locator('.data-table tbody tr')).toHaveCount(2);

    // Newest note first: it shows the earlier adjustment and a 0.00 balance.
    await page.locator('.data-table tbody tr').first().getByTitle('ดู / PDF').click();
    const preview = page.locator('.modal');
    await expect(preview).toContainText('ใบลดหนี้');
    const sheet0 = printPreview(page).locator('.print-page').first();
    await expect(sheet0).toContainText('ปรับปรุงจากใบลดหนี้/ใบเพิ่มหนี้ก่อนหน้า');
    await expect(sheet0).toContainText('INV-000001');

    const pdf = await downloadPdf(page, preview.getByRole('button', { name: 'บันทึก PDF' }), 'credit-note');
    expect(pdf.name).toBe('ใบลดหนี้ CN-000002.pdf');
    expect(pdf.pages).toBe(1);
    expect(ptToMm(pdf.boxes[0][0])).toBe(210);

    await preview.getByRole('button', { name: /^พิมพ์/ }).click();
    const frame = await waitForPrintFrame(page);
    const [sheet] = await measureSheets(frame);
    expect(sheet.overflowY).toBeLessThanOrEqual(1);
    expect(sheet.overflowX).toBeLessThanOrEqual(1);
    expect(sheet.text).toContain('บริษัท ตัวอย่าง จำกัด');
    expect(sheet.text).toContain('คืนเพิ่ม');
    expect(sheet.text).toMatch(/มูลค่าที่ถูกต้อง[\s\S]*0\.00/);
  });
});

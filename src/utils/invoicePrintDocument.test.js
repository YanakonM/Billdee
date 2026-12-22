import { describe, it, expect } from 'vitest';
import {
  buildInvoicePrintHtml, buildThermalReceiptHtml, buildInvoiceHtmlForPaper,
  buildQuotationPrintHtml, buildCreditNotePrintHtml,
  quotationToPrintData, creditNoteToPrintData, invoiceRecordToPrintData, pdfFileName,
} from './invoicePrintDocument.jsx';

const company = { name: 'บริษัท ตัวอย่าง จำกัด', address: 'กรุงเทพฯ', taxId: '0105536000014', branchCode: '00000' };
const invoice = {
  invoiceNumber: 'INV-000009', invoiceDate: '2026-12-05', docType: 'receipt',
  customer: { name: 'ลูกค้า <script>alert(1)</script>' },
  items: [{ id: 1, description: 'สินค้า', quantity: 2, unit: 'ชิ้น', unitPrice: 50, discount: 0, total: 100 }],
  subtotal: 100, grandTotal: 100, paymentMethod: 'cash', company, bank: {},
};

describe('ใบเสร็จ/ใบกำกับภาษี', () => {
  it('ใบกำกับภาษีพิมพ์ต้นฉบับ + สำเนา ยกเว้นตอนขอเฉพาะต้นฉบับ (PDF) และกระดาษต่อเนื่อง', () => {
    const tax = { ...invoice, docType: 'tax_invoice', vatRate: 7, vatAmount: 7, grandTotal: 107 };
    const both = buildInvoicePrintHtml({ data: tax, paperSize: 'A4' });
    expect(both).toContain('>ต้นฉบับ<');
    expect(both).toContain('>สำเนา<');
    expect(buildInvoicePrintHtml({ data: tax, paperSize: 'A4', withCopy: false })).not.toContain('>สำเนา<');
    expect(buildInvoicePrintHtml({ data: tax, paperSize: '9x11' })).not.toContain('>สำเนา<');
  });

  it('ไม่พิมพ์ส่วนที่ไม่จำเป็น: ชื่อเอกสารภาษาอังกฤษ ชื่อบริษัทภาษาอังกฤษ และช่องที่ว่าง', () => {
    const html = buildInvoicePrintHtml({
      data: { ...invoice, docType: 'tax_invoice', company: { ...company, nameEn: 'Example Co., Ltd.', email: '' }, preparedBy: '' },
      paperSize: 'A4',
    });
    for (const text of ['Tax Invoice', 'Example Co., Ltd.', 'อีเมล', 'ผู้จัดทำ', 'ที่อยู่: -', 'ผู้ออก:']) {
      expect(html).not.toContain(text);
    }
    // the seller's details are printed once, in the header
    expect(html.split('0105536000014').length - 1).toBe(2); // original + copy
  });

  it('บอกขนาดกระดาษไว้ให้ตัวทำ PDF และ escape ข้อความผู้ใช้', () => {
    const html = buildInvoicePrintHtml({ data: invoice, paperSize: 'A5' });
    expect(html).toContain('<meta name="billdee-paper" content="148x210">');
    expect(html).toContain('<title>INV-000009</title>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('ใช้ขนาดตัวอักษรที่เลือกก่อนพิมพ์ ทั้งใบเสร็จ ใบเสนอราคา และใบลดหนี้', () => {
    const pageFont = html => html.match(/class="invoice-paper print-page"[^>]*style="font-size:([\d.]+)px/)?.[1];
    expect(pageFont(buildInvoicePrintHtml({ data: invoice, paperSize: 'A4' }))).toBe('13');
    expect(pageFont(buildInvoiceHtmlForPaper(invoice, 'A4', { fontPx: 11.5 }))).toBe('11.5');
    expect(pageFont(buildInvoiceHtmlForPaper(invoice, '9x11', { fontPx: 21 }))).toBe('21');
    expect(pageFont(buildQuotationPrintHtml({ data: quotationToPrintData({ items: invoice.items, company }), paperSize: 'A5', fontPx: 14 }))).toBe('14');
    expect(pageFont(buildCreditNotePrintHtml({ data: creditNoteToPrintData({ company }), paperSize: 'A4', fontPx: 15 }))).toBe('15');
    // Out of range → the paper's largest size; slips keep their own sizes.
    expect(pageFont(buildInvoiceHtmlForPaper(invoice, 'A4', { fontPx: 40 }))).toBe('19');
    expect(buildInvoiceHtmlForPaper(invoice, '80mm', { fontPx: 20 })).toContain('data-receipt-root');
  });

  it('กระดาษ 58/80mm ได้สลิปใบเสร็จ ไม่ใช่หน้ากระดาษเต็ม', () => {
    const html = buildInvoiceHtmlForPaper(invoice, '58mm');
    expect(html).toContain('data-receipt-root');
    expect(html).toContain('size:58mm auto');
    expect(html).toContain('width:58mm');
    expect(html).not.toContain('billdee-paper');
    expect(html).not.toContain('print-page');
    expect(buildThermalReceiptHtml({ data: invoice, widthMm: 80, cancelled: true })).toContain('(ยกเลิก)');
    // same text sizes on both rolls: items 11px, notes 10px, never smaller
    for (const w of [58, 80]) {
      const slip = buildThermalReceiptHtml({ data: invoice, widthMm: w });
      expect(slip).toContain('font-size:11px');
      expect(slip).toMatch(/font-size:14px/);
      expect(slip).not.toMatch(/font-size:[0-9]px|font-size:[0-9]\.[0-9]+px/);
    }
  });
});

describe('ใบเสนอราคา', () => {
  const qt = {
    quotationNumber: 'QT-000003', date: '2026-12-05', validUntil: '2027-01-04',
    customerName: 'ร้านทดสอบ', customerTaxId: '0105536000014', customerBranchCode: '00001',
    items: invoice.items, subtotal: 100, grandTotal: 100, company,
  };

  it('หัวกระดาษเต็ม ข้อมูลลูกค้า/ผู้ขาย วันหมดอายุ และขนาดกระดาษที่เลือก', () => {
    const html = buildQuotationPrintHtml({ data: quotationToPrintData(qt, { bank: { bankName: 'กสิกรไทย', accountNumber: '123' } }), paperSize: 'A5' });
    expect(html).toContain('ใบเสนอราคา');
    expect(html).toContain('0105536000014');
    expect(html).toContain('ร้านทดสอบ');
    expect(html).toContain('ใช้ได้ถึง');
    expect(html).toContain('กสิกรไทย');
    expect(html).toContain('data-autopaginate');
    expect(html).toContain('content="148x210"');
  });

  it('ขนาดใบเสร็จย่อไม่ใช้กับใบเสนอราคา → ใช้ A4', () => {
    const html = buildQuotationPrintHtml({ data: quotationToPrintData(qt), paperSize: '80mm' });
    expect(html).toContain('content="210x297"');
  });
});

describe('ใบลดหนี้/ใบเพิ่มหนี้', () => {
  it('ใบรุ่นเก่าที่ไม่ได้เก็บเลขภาษีลูกค้า → ดึงจากใบเสร็จอ้างอิง', () => {
    const note = { type: 'credit', noteNumber: 'CN-000001', refInvoiceNumber: 'INV-000009', customerName: 'ลูกค้า', adjustAmount: 50, originalAmount: 100, newAmount: 50 };
    const inv = { invoiceNumber: 'INV-000009', date: '2026-12-01', customerTaxId: '0105536000014', customerBranchCode: '00002', customerAddress: 'เชียงใหม่' };
    const data = creditNoteToPrintData(note, { invoice: inv });
    expect(data.customer).toMatchObject({ name: 'ลูกค้า', taxId: '0105536000014', branchCode: '00002', address: 'เชียงใหม่' });
    expect(data.refInvoiceDate).toBe('2026-12-01');
    const html = buildCreditNotePrintHtml({ data, paperSize: 'A4' });
    expect(html).toContain('ใบลดหนี้');
    expect(html).toContain('INV-000009');
    expect(html).toContain('มูลค่าที่ถูกต้อง');
  });

  it('แสดงยอดที่ปรับจากใบก่อนหน้า', () => {
    const data = creditNoteToPrintData({ type: 'credit', noteNumber: 'CN-2', originalAmount: 500, priorAdjustment: -300, amountBefore: 200, adjustAmount: 200, newAmount: 0 });
    const html = buildCreditNotePrintHtml({ data });
    expect(html).toContain('ปรับปรุงจากใบลดหนี้/ใบเพิ่มหนี้ก่อนหน้า');
    expect(html).toContain('มูลค่าก่อนปรับครั้งนี้');
  });
});

describe('ตัวช่วยอื่นๆ', () => {
  it('invoiceRecordToPrintData แปลงใบที่บันทึกแล้ว', () => {
    const data = invoiceRecordToPrintData({ invoiceNumber: 'INV-1', date: '2026-12-05', type: 'tax_invoice', customerName: 'ก', customerTaxId: '1', items: [] });
    expect(data).toMatchObject({ invoiceNumber: 'INV-1', invoiceDate: '2026-12-05', docType: 'tax_invoice', customer: { name: 'ก', taxId: '1' } });
  });

  it('pdfFileName ตัดอักขระที่ใช้ในชื่อไฟล์ไม่ได้', () => {
    expect(pdfFileName('ใบเสร็จรับเงิน', 'INV-000001')).toBe('ใบเสร็จรับเงิน INV-000001.pdf');
    expect(pdfFileName('ใบเสนอราคา', 'QT/2026:01')).toBe('ใบเสนอราคา QT-2026-01.pdf');
    expect(pdfFileName('', undefined)).toBe('document.pdf');
  });
});

import { describe, expect, it } from 'vitest';
import {
  PRINT_ITEMS_PER_PAGE, paginatePrintItems, paginateInvoiceItems,
  estimateLines, visualLength, getInvoiceColumns, estimateItemRowPx, getInvoiceLayoutMetrics,
} from './print.js';

const item = (description, extra = {}) => ({ description, quantity: 1, unit: 'ชิ้น', unitPrice: 10, discount: 0, total: 10, ...extra });
const flat = pages => pages.flat();

describe('paginatePrintItems (legacy fixed count)', () => {
  it('uses 25 line items per chunk', () => {
    const items = Array.from({ length: 51 }, (_, index) => ({ id: index + 1 }));
    const pages = paginatePrintItems(items);
    expect(PRINT_ITEMS_PER_PAGE).toBe(25);
    expect(pages.map(page => page.length)).toEqual([25, 25, 1]);
  });

  it('still returns one page for an empty invoice', () => {
    expect(paginatePrintItems([])).toEqual([[]]);
  });
});

describe('type sizes', () => {
  it('are large enough to read on paper — never below 12px for items, largest on dot-matrix forms', () => {
    expect(getInvoiceLayoutMetrics('A4')).toMatchObject({ fontPx: 13, smallPx: 13, titlePx: 22, companyPx: 20, totalPx: 17 });
    expect(getInvoiceLayoutMetrics('Letter')).toMatchObject({ fontPx: 13, smallPx: 13 });
    expect(getInvoiceLayoutMetrics('A5')).toMatchObject({ fontPx: 12, smallPx: 12, titlePx: 20, companyPx: 18 });
    // 9x11" continuous form (LQ-310): 10.5px printed too small and faint,
    // and 15px was still asked to be bigger.
    expect(getInvoiceLayoutMetrics('9x11')).toMatchObject({ fontPx: 17, smallPx: 16, titlePx: 26, companyPx: 24, totalPx: 20, fontWeight: 500 });
    expect(getInvoiceLayoutMetrics('9x5.5')).toMatchObject({ fontPx: 13, smallPx: 12, titlePx: 18, companyPx: 18, fontWeight: 500 });
    for (const size of ['A4', 'A5', 'Letter', '9x5.5', '9x11']) {
      expect(getInvoiceLayoutMetrics(size).fontPx).toBeGreaterThanOrEqual(12);
    }
  });
});

describe('text measurement helpers', () => {
  it('ignores Thai vowel/tone marks that take no width', () => {
    expect(visualLength('ที่')).toBe(1);
    expect(visualLength('น้ำ')).toBe(2);
    expect(visualLength('abc')).toBe(3);
  });

  it('estimates more lines for longer text and counts explicit newlines', () => {
    expect(estimateLines('', 200, 12)).toBe(1);
    expect(estimateLines('สั้น', 200, 12)).toBe(1);
    expect(estimateLines('ก'.repeat(200), 200, 12)).toBeGreaterThan(3);
    expect(estimateLines('a\nb\nc', 200, 12)).toBe(3);
  });

  it('column widths add up to 100% and drop the discount column when unused', () => {
    for (const size of ['A4', 'A5', 'Letter', '9x5.5', '9x11', '80mm']) {
      for (const showDiscount of [true, false]) {
        const c = getInvoiceColumns(size, { showDiscount });
        expect(c.no + c.description + c.qty + c.unit + c.price + c.discount + c.total).toBe(100);
        if (!showDiscount) expect(c.discount).toBe(0);
      }
    }
  });

  it('a long description makes a taller row', () => {
    expect(estimateItemRowPx(item('ก'.repeat(300)), 'A4')).toBeGreaterThan(estimateItemRowPx(item('สั้น'), 'A4') * 3);
  });
});

describe('paginateInvoiceItems (height based)', () => {
  it('keeps a small invoice on one page', () => {
    expect(paginateInvoiceItems([item('a'), item('b')], 'A4')).toHaveLength(1);
    expect(paginateInvoiceItems([], 'A4')).toEqual([[]]);
  });

  it('never loses or reorders items', () => {
    const items = Array.from({ length: 73 }, (_, i) => item(i % 3 ? `สินค้า ${i}` : 'ยาวมาก '.repeat(30), { id: i }));
    for (const size of ['A4', 'A5', 'Letter', '9x5.5', '9x11']) {
      expect(flat(paginateInvoiceItems(items, size)).map(i => i.id)).toEqual(items.map(i => i.id));
    }
  });

  it('fits fewer rows per page when descriptions are long', () => {
    const short = Array.from({ length: 40 }, (_, i) => item(`สินค้า ${i}`));
    const long = Array.from({ length: 40 }, () => item('ปูนซีเมนต์ปอร์ตแลนด์ประเภทหนึ่งสำหรับงานโครงสร้าง '.repeat(4)));
    expect(paginateInvoiceItems(long, 'A4').length).toBeGreaterThan(paginateInvoiceItems(short, 'A4').length);
  });

  it('fits fewer rows on smaller paper', () => {
    const items = Array.from({ length: 40 }, (_, i) => item(`สินค้า ${i}`));
    expect(paginateInvoiceItems(items, 'A5').length).toBeGreaterThan(paginateInvoiceItems(items, 'A4').length);
    expect(paginateInvoiceItems(items, '9x5.5').length).toBeGreaterThan(paginateInvoiceItems(items, '9x11').length);
  });

  it('reserves room for the totals block on the last page', () => {
    // 25 rows used to be crammed onto one A4 page together with the totals,
    // payment info and signatures — which overflowed the sheet.
    const items = Array.from({ length: 25 }, (_, i) => item(`สินค้า ${i}`));
    const pages = paginateInvoiceItems(items, 'A4', { docType: 'tax_invoice', paymentMethod: 'transfer', bank: { promptPayId: '0812345678', bankName: 'x' } });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[pages.length - 1].length).toBeLessThan(pages[0].length);
  });
});

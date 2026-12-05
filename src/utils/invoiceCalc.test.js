import { describe, expect, it } from 'vitest';
import {
  roundMoney, calcLineTotal, calculateInvoiceTotals, calculateNoteAmounts,
  findItemProblem, itemProblemMessage, documentItems, isBlankItem, sumNoteAdjustments,
} from './invoiceCalc.js';

const line = (description, quantity, unitPrice, discount = 0) => ({ description, quantity, unitPrice, discount });

describe('roundMoney', () => {
  it('rounds half away from zero to satang', () => {
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(1.004)).toBe(1);
    expect(roundMoney(-1.005)).toBe(-1.01);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(123456.785)).toBe(123456.79);
    expect(roundMoney(2.675)).toBe(2.68);
  });

  it('handles junk input and never returns -0', () => {
    expect(roundMoney('')).toBe(0);
    expect(roundMoney(undefined)).toBe(0);
    expect(roundMoney('abc')).toBe(0);
    expect(Object.is(roundMoney(-0.001), 0)).toBe(true);
    expect(roundMoney('12.345')).toBe(12.35);
  });
});

describe('calcLineTotal', () => {
  it('multiplies, subtracts the discount and rounds', () => {
    expect(calcLineTotal(line('a', 3, 33.33))).toBe(99.99);
    expect(calcLineTotal(line('a', 1.5, 33.33))).toBe(50); // 49.995 → 50.00
    expect(calcLineTotal(line('a', '2', '10.10', '0.20'))).toBe(20);
    expect(calcLineTotal({})).toBe(0);
  });
});

describe('calculateInvoiceTotals', () => {
  it('receipt without VAT', () => {
    const t = calculateInvoiceTotals({ items: [line('a', 2, 100), line('b', 1, 50.5)] });
    expect(t.subtotal).toBe(250.5);
    expect(t.vatAmount).toBe(0);
    expect(t.grandTotal).toBe(250.5);
    expect(t.payable).toBe(250.5);
  });

  it('tax invoice, VAT added on top', () => {
    const t = calculateInvoiceTotals({ items: [line('a', 1, 100)], docType: 'tax_invoice', vatRate: 7 });
    expect(t.vatAmount).toBe(7);
    expect(t.preVatAmount).toBe(100);
    expect(t.grandTotal).toBe(107);
  });

  it('tax invoice, VAT included in the prices', () => {
    const t = calculateInvoiceTotals({ items: [line('a', 1, 107)], docType: 'tax_invoice', vatRate: 7, includeVat: true });
    expect(t.vatIncluded).toBe(true);
    expect(t.vatAmount).toBe(7);
    expect(t.preVatAmount).toBe(100);
    expect(t.grandTotal).toBe(107);
  });

  it('printed figures always add up (net + VAT = total)', () => {
    for (let cents = 1; cents < 2000; cents += 7) {
      const t = calculateInvoiceTotals({ items: [line('a', 1, cents / 100)], docType: 'tax_invoice', vatRate: 7 });
      expect(roundMoney(t.preVatAmount + t.vatAmount)).toBe(t.grandTotal);
      const inc = calculateInvoiceTotals({ items: [line('a', 1, cents / 100)], docType: 'tax_invoice', vatRate: 7, includeVat: true });
      expect(roundMoney(inc.preVatAmount + inc.vatAmount)).toBe(inc.grandTotal);
    }
  });

  it('VAT rate 0 in settings falls back to 7% on tax invoices only', () => {
    expect(calculateInvoiceTotals({ items: [line('a', 1, 100)], docType: 'tax_invoice', vatRate: 0 }).vatRate).toBe(7);
    expect(calculateInvoiceTotals({ items: [line('a', 1, 100)], docType: 'receipt', vatRate: 7 }).vatRate).toBe(0);
  });

  it('bill discount is clamped between 0 and the subtotal', () => {
    expect(calculateInvoiceTotals({ items: [line('a', 1, 100)], billDiscount: 30 }).grandTotal).toBe(70);
    expect(calculateInvoiceTotals({ items: [line('a', 1, 100)], billDiscount: 500 }).grandTotal).toBe(0);
    expect(calculateInvoiceTotals({ items: [line('a', 1, 100)], billDiscount: -50 }).grandTotal).toBe(100);
    expect(calculateInvoiceTotals({ items: [line('a', 1, 100)], billDiscount: '' }).grandTotal).toBe(100);
  });

  it('withholding tax is taken from the pre-VAT amount', () => {
    const t = calculateInvoiceTotals({
      items: [line('a', 1, 1000)], docType: 'tax_invoice', vatRate: 7, whtEnabled: true, whtRate: 3,
    });
    expect(t.grandTotal).toBe(1070);
    expect(t.whtAmount).toBe(30);
    expect(t.netPayable).toBe(1040);
    expect(t.payable).toBe(1040);
  });

  it('cash change is computed against what the customer actually pays', () => {
    const t = calculateInvoiceTotals({ items: [line('a', 1, 85.5)], cashReceived: '100' });
    expect(t.changeDue).toBe(14.5);
    expect(calculateInvoiceTotals({ items: [line('a', 1, 85.5)], cashReceived: '' }).changeDue).toBe(0);
    expect(calculateInvoiceTotals({ items: [line('a', 1, 85.5)], cashReceived: 50 }).changeDue).toBe(-35.5);
  });

  it('ignores untouched blank rows', () => {
    const t = calculateInvoiceTotals({ items: [line('a', 1, 10), { description: '', quantity: 1, unitPrice: 0, discount: 0 }] });
    expect(t.subtotal).toBe(10);
  });
});

describe('item validation', () => {
  it('needs at least one named row', () => {
    expect(findItemProblem([{ description: '', quantity: 1, unitPrice: 0 }]).type).toBe('empty');
    expect(itemProblemMessage({ type: 'empty' })).toContain('อย่างน้อย 1 รายการ');
  });

  it('blocks a row that has an amount but no name (it would vanish on save)', () => {
    const p = findItemProblem([line('a', 1, 10), line('', 1, 99)]);
    expect(p.type).toBe('noDescription');
    expect(p.row).toBe(2);
    expect(itemProblemMessage(p)).toContain('รายการที่ 2');
  });

  it('blocks a discount larger than the line amount', () => {
    const p = findItemProblem([line('สินค้าลดเกิน', 1, 100, 500)]);
    expect(p.type).toBe('discount');
    expect(itemProblemMessage(p)).toContain('มากกว่ายอดของรายการ');
  });

  it('blocks negative numbers', () => {
    expect(findItemProblem([line('a', -1, 100)]).type).toBe('negative');
    expect(findItemProblem([line('a', 1, 100, -5)]).type).toBe('negative');
  });

  it('accepts a valid list', () => {
    expect(findItemProblem([line('a', 2, 50, 10), { description: '', quantity: 1, unitPrice: 0, discount: 0 }])).toBeNull();
  });

  it('documentItems keeps only named rows with recomputed totals', () => {
    const out = documentItems([line('a', 3, 0.1), line('', 1, 0)]);
    expect(out).toHaveLength(1);
    expect(out[0].total).toBe(0.3);
    expect(isBlankItem(line('', 1, 0))).toBe(true);
  });
});

describe('credit / debit notes', () => {
  it('credit note on a VAT invoice splits the VAT out of the adjustment', () => {
    const n = calculateNoteAmounts({ type: 'credit', invoiceTotal: 1070, adjust: 107, vatRate: 7 });
    expect(n.adjustVatAmount).toBe(7);
    expect(n.adjustExVat).toBe(100);
    expect(n.newAmount).toBe(963);
  });

  it('takes earlier notes on the same invoice into account', () => {
    const notes = [
      { invoiceId: 5, type: 'credit', adjustAmount: 100 },
      { invoiceId: 5, type: 'debit', adjustAmount: 30 },
      { invoiceId: 6, type: 'credit', adjustAmount: 999 },
    ];
    const prior = sumNoteAdjustments(notes, '5');
    expect(prior).toBe(-70);
    const n = calculateNoteAmounts({ type: 'credit', invoiceTotal: 1000, priorAdjustment: prior, adjust: 50 });
    expect(n.amountBefore).toBe(930);
    expect(n.newAmount).toBe(880);
  });

  it('debit note adds to the amount, no VAT on a non-VAT bill', () => {
    const n = calculateNoteAmounts({ type: 'debit', invoiceTotal: 500, adjust: 50 });
    expect(n.adjustVatAmount).toBe(0);
    expect(n.adjustExVat).toBe(50);
    expect(n.newAmount).toBe(550);
  });
});

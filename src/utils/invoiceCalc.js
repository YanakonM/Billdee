// Money math for invoices, quotations and credit/debit notes.
//
// Every amount that is shown on a document is rounded to satang (2 decimals,
// half away from zero) *before* it is used in the next step, so the printed
// figures always add up: line totals → subtotal → VAT → grand total → WHT.
// Plain float math used to leave values like 0.30000000000000004 in saved
// documents and could make "net + VAT" differ from the grand total by 0.01.

export function toNumber(value) {
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

export function roundMoney(value) {
  const n = toNumber(value);
  if (n === 0) return 0;
  const abs = Math.abs(n);
  if (abs < 0.000001) return 0;
  const text = String(abs);
  // Shift the decimal point in the *string* form so 1.005 rounds to 1.01
  // (1.005 * 100 is 100.49999… in binary floating point).
  const rounded = text.includes('e')
    ? Math.round(abs * 100) / 100
    : Number(`${Math.round(Number(`${text}e2`))}e-2`);
  if (rounded === 0) return 0;
  return n < 0 ? -rounded : rounded;
}

export function calcLineTotal(item = {}) {
  return roundMoney(toNumber(item.quantity) * toNumber(item.unitPrice) - toNumber(item.discount));
}

export function hasDescription(item) {
  return String(item?.description ?? '').trim() !== '';
}

// A row the user never touched (no name and no amount) — safe to drop.
export function isBlankItem(item) {
  return !hasDescription(item) && toNumber(item?.unitPrice) === 0 && toNumber(item?.discount) === 0;
}

// The rows that end up on the saved document.
export function documentItems(items = []) {
  return (Array.isArray(items) ? items : [])
    .filter(hasDescription)
    .map(item => ({ ...item, total: calcLineTotal(item) }));
}

// First problem that must block saving, or null.
//  - 'empty'         no row has a description
//  - 'noDescription' a row has an amount but no name (it would silently
//                    disappear from the saved document)
//  - 'discount'      a line discount larger than the line amount
//  - 'negative'      negative quantity/price/discount
export function findItemProblem(items = []) {
  const list = Array.isArray(items) ? items : [];
  const rowNo = item => list.indexOf(item) + 1;
  const unnamed = list.find(item => !hasDescription(item) && !isBlankItem(item));
  if (unnamed) return { type: 'noDescription', item: unnamed, row: rowNo(unnamed) };
  const named = list.filter(hasDescription);
  if (named.length === 0) return { type: 'empty' };
  const negative = named.find(item =>
    toNumber(item.quantity) < 0 || toNumber(item.unitPrice) < 0 || toNumber(item.discount) < 0);
  if (negative) return { type: 'negative', item: negative, row: rowNo(negative) };
  const badDiscount = named.find(item =>
    toNumber(item.discount) > roundMoney(toNumber(item.quantity) * toNumber(item.unitPrice)));
  if (badDiscount) return { type: 'discount', item: badDiscount, row: rowNo(badDiscount) };
  return null;
}

export function itemProblemMessage(problem) {
  if (!problem) return '';
  switch (problem.type) {
    case 'empty': return 'กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ';
    case 'noDescription': return `รายการที่ ${problem.row} มีจำนวนเงินแต่ยังไม่มีชื่อสินค้า/บริการ — กรุณากรอกชื่อหรือลบแถวนี้`;
    case 'negative': return `รายการ "${problem.item.description}" มีจำนวน/ราคา/ส่วนลดติดลบ — กรุณาแก้ไข`;
    case 'discount': return `ส่วนลดของ "${problem.item.description}" มากกว่ายอดของรายการ — กรุณาแก้ไข`;
    default: return 'รายการสินค้าไม่ถูกต้อง';
  }
}

// Totals of an invoice / receipt.
//   vatRate      VAT % from settings (only used for tax invoices; 0 → 7)
//   includeVat   true = prices already include VAT (VAT is extracted)
//   whtEnabled   customer withholds tax; computed on the pre-VAT amount
export function calculateInvoiceTotals({
  items = [], billDiscount = 0, docType = 'receipt', vatRate = 7, includeVat = false,
  whtEnabled = false, whtRate = 0, cashReceived = 0,
} = {}) {
  const lines = (Array.isArray(items) ? items : []).filter(item => !isBlankItem(item));
  const subtotal = roundMoney(lines.reduce((sum, item) => sum + calcLineTotal(item), 0));
  const billDiscountNum = roundMoney(Math.min(Math.max(toNumber(billDiscount), 0), Math.max(subtotal, 0)));
  const netSubtotal = roundMoney(Math.max(0, subtotal - billDiscountNum));
  const isTax = docType === 'tax_invoice';
  const rate = isTax ? (toNumber(vatRate) || 7) : 0;
  const vatIncluded = isTax && includeVat === true;
  const vatAmount = roundMoney(vatIncluded
    ? netSubtotal * rate / (100 + rate)
    : netSubtotal * rate / 100);
  const preVatAmount = roundMoney(vatIncluded ? netSubtotal - vatAmount : netSubtotal);
  const grandTotal = roundMoney(vatIncluded ? netSubtotal : netSubtotal + vatAmount);
  const wht = whtEnabled ? toNumber(whtRate) : 0;
  const whtAmount = whtEnabled ? roundMoney(preVatAmount * wht / 100) : 0;
  const netPayable = roundMoney(grandTotal - whtAmount);
  const payable = whtEnabled ? netPayable : grandTotal;
  const cash = Math.max(0, toNumber(cashReceived));
  const changeDue = cash > 0 ? roundMoney(cash - payable) : 0;
  return {
    subtotal, billDiscount: billDiscountNum, netSubtotal,
    vatRate: rate, vatIncluded, vatAmount, preVatAmount, grandTotal,
    whtRate: whtEnabled ? wht : 0, whtAmount, netPayable, payable,
    cashReceived: cash, changeDue,
  };
}

// Amounts of a credit (ลดหนี้) / debit (เพิ่มหนี้) note.
//   invoiceTotal     grand total of the referenced invoice
//   priorAdjustment  net effect of earlier notes on the same invoice
//                    (credits negative, debits positive)
//   adjust           amount of this note, VAT-inclusive, > 0
//   vatRate          VAT % of the referenced tax invoice (0 if none)
export function calculateNoteAmounts({ type = 'credit', invoiceTotal = 0, priorAdjustment = 0, adjust = 0, vatRate = 0 } = {}) {
  const original = roundMoney(invoiceTotal);
  const prior = roundMoney(priorAdjustment);
  const before = roundMoney(original + prior);
  const amount = roundMoney(adjust);
  const rate = toNumber(vatRate);
  const vat = rate > 0 ? roundMoney(amount * rate / (100 + rate)) : 0;
  const exVat = roundMoney(amount - vat);
  const after = roundMoney(type === 'credit' ? before - amount : before + amount);
  return {
    originalAmount: original, priorAdjustment: prior, amountBefore: before,
    adjustAmount: amount, adjustVatRate: rate > 0 ? rate : 0,
    adjustVatAmount: vat, adjustExVat: exVat, newAmount: after,
  };
}

// Net effect of saved notes on one invoice (credits negative, debits positive).
export function sumNoteAdjustments(notes = [], invoiceId) {
  return roundMoney((Array.isArray(notes) ? notes : [])
    .filter(n => String(n.invoiceId) === String(invoiceId))
    .reduce((sum, n) => sum + (n.type === 'credit' ? -toNumber(n.adjustAmount) : toNumber(n.adjustAmount)), 0));
}

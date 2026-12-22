import { renderToStaticMarkup } from 'react-dom/server';
import InvoicePrintLayout from '../components/Print/InvoicePrintLayout';
import QuotationPrintLayout from '../components/Print/QuotationPrintLayout';
import CreditNotePrintLayout from '../components/Print/CreditNotePrintLayout';
import ThermalReceipt, { THERMAL_RECEIPT_CSS } from '../components/Print/ThermalReceipt';
import { buildPrintPageCss, fullPagePaper, getPaperConfig, isDotMatrixPaper, isThermalPaper } from './print';
import { escapeHtml } from './helpers';

// ---------------------------------------------------------------------------
// Data mappers: saved records → the shape the print layouts expect.
// ---------------------------------------------------------------------------

// Saved invoice record (InvoiceHistory) → print data.
export function invoiceRecordToPrintData(inv = {}) {
  return {
    invoiceNumber: inv.invoiceNumber,
    invoiceDate: inv.date,
    docType: inv.type,
    customer: {
      name: inv.customerName,
      shopName: inv.customerShopName,
      address: inv.customerAddress,
      taxId: inv.customerTaxId,
      branchCode: inv.customerBranchCode,
      phone: inv.customerPhone,
    },
    items: inv.items || [],
    subtotal: inv.subtotal,
    billDiscount: inv.billDiscount,
    vatRate: inv.vatRate,
    vatIncluded: inv.vatIncluded,
    preVatAmount: inv.preVatAmount,
    vatAmount: inv.vatAmount,
    grandTotal: inv.grandTotal,
    whtEnabled: inv.whtEnabled,
    whtRate: inv.whtRate,
    whtAmount: inv.whtAmount,
    netPayable: inv.netPayable,
    preparedBy: inv.preparedBy,
    paymentMethod: inv.paymentMethod,
    cashReceived: inv.cashReceived,
    changeDue: inv.changeDue,
    notes: inv.notes,
    company: inv.company || {},
    bank: inv.bank || {},
  };
}

// Saved quotation → print data. `bank` = current bank settings (quotations
// don't store them).
export function quotationToPrintData(qt = {}, { bank } = {}) {
  return {
    quotationNumber: qt.quotationNumber,
    date: qt.date,
    validUntil: qt.validUntil,
    customer: {
      name: qt.customerName,
      shopName: qt.customerShopName,
      address: qt.customerAddress,
      taxId: qt.customerTaxId,
      branchCode: qt.customerBranchCode,
      phone: qt.customerPhone,
    },
    items: qt.items || [],
    subtotal: qt.subtotal ?? qt.grandTotal ?? 0,
    billDiscount: qt.billDiscount || 0,
    grandTotal: qt.grandTotal ?? qt.subtotal ?? 0,
    notes: qt.notes,
    preparedBy: qt.preparedBy,
    company: qt.company || {},
    bank: bank || {},
  };
}

// Saved credit/debit note → print data. Older notes didn't store the
// customer's tax details; they are taken from the referenced invoice.
export function creditNoteToPrintData(note = {}, { invoice } = {}) {
  const inv = invoice || {};
  return {
    type: note.type,
    noteNumber: note.noteNumber,
    date: note.date,
    refInvoiceNumber: note.refInvoiceNumber || inv.invoiceNumber,
    refInvoiceDate: note.refInvoiceDate || inv.date,
    customer: {
      name: note.customerName || inv.customerName,
      shopName: note.customerShopName || inv.customerShopName,
      address: note.customerAddress || inv.customerAddress,
      taxId: note.customerTaxId || inv.customerTaxId,
      branchCode: note.customerBranchCode || inv.customerBranchCode,
      phone: note.customerPhone || inv.customerPhone,
    },
    reason: note.reason,
    originalAmount: note.originalAmount || 0,
    priorAdjustment: note.priorAdjustment || 0,
    amountBefore: note.amountBefore,
    adjustAmount: note.adjustAmount || 0,
    adjustVatRate: note.adjustVatRate || 0,
    adjustVatAmount: note.adjustVatAmount || 0,
    adjustExVat: note.adjustExVat,
    newAmount: note.newAmount || 0,
    preparedBy: note.preparedBy,
    company: note.company || {},
  };
}

// ---------------------------------------------------------------------------
// Full printable HTML documents
// ---------------------------------------------------------------------------

function documentHtml({ title = '', css, body, paper }) {
  // The sheet size is recorded so the PDF export knows the page size.
  const paperMeta = paper ? `\n    <meta name="billdee-paper" content="${paper.widthMm}x${paper.heightMm}">` : '';
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">${paperMeta}
    <title>${escapeHtml(title) || '&nbsp;'}</title>
    <link href="/fonts/fonts.css" rel="stylesheet">
    <style>${css}</style>
  </head>
  <body>${body}</body>
</html>`;
}

// Sheet documents (A4 / A5 / Letter / continuous forms): one `.print-page`
// per sheet; autoPaginatePrintPages()/fitPrintPages() run before printing.
function sheetDocument({ paperSize, body, title }) {
  const size = fullPagePaper(paperSize);
  const cfg = getPaperConfig(size);
  const dotMatrix = isDotMatrixPaper(size);
  const colorAdjust = dotMatrix ? 'economy' : 'exact';
  const dotMatrixCss = dotMatrix ? `
    body, .invoice-paper { color:#000 !important; font-weight:500; }
    div, span, td, th, strong { color:#000 !important; }
    th { background:#fff !important; color:#000 !important; border:1px solid #000 !important; font-weight:700 !important; }
    td { border-color:#777 !important; }
  ` : '';
  const css = `
    * { margin:0; padding:0; box-sizing:border-box; -webkit-print-color-adjust:${colorAdjust}; print-color-adjust:${colorAdjust}; }
    body { font-family:'Sarabun',sans-serif; color:${dotMatrix ? '#000' : '#1e293b'}; font-size:${cfg.font}; -webkit-font-smoothing:auto; text-rendering:optimizeLegibility; background:#fff; }
    ${buildPrintPageCss(size)}
    ${dotMatrixCss}
  `;
  return documentHtml({ title, css, body, paper: cfg });
}

// Tax invoices get an original + copy set, except on multi-part dot-matrix
// paper which already provides the copy layer. `withCopy: false` gives the
// original only (used for the PDF sent to the customer). `fontPx`: the item
// text size picked before printing (the paper's default when left out).
export function buildInvoicePrintHtml({ data, paperSize = 'A4', fontPx, cancelled = false, title, withCopy = true }) {
  const size = fullPagePaper(paperSize);
  const render = copy => renderToStaticMarkup(
    <InvoicePrintLayout data={data} paperSize={size} fontPx={fontPx} copy={copy} cancelled={cancelled} autoPaginate />,
  );
  const addCopy = withCopy && data.docType === 'tax_invoice' && !isDotMatrixPaper(size);
  const body = addCopy ? render(false) + render(true) : render(false);
  return sheetDocument({ paperSize: size, body, title: title ?? data.invoiceNumber });
}

export function buildThermalReceiptHtml({ data, widthMm = 80, cancelled = false, title }) {
  const w = widthMm === 58 ? 58 : 80;
  const css = `
    * { margin:0; padding:0; box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    html, body { background:#fff; }
    @media print { @page { size:${w}mm auto; margin:0; } }
    ${THERMAL_RECEIPT_CSS}
  `;
  const body = renderToStaticMarkup(<ThermalReceipt data={data} widthMm={w} cancelled={cancelled} />);
  return documentHtml({ title: title ?? data.invoiceNumber, css, body });
}

// Invoice/receipt for whichever paper the user picked. The slip printers
// (58/80mm) keep their own fixed text sizes, so `fontPx` applies to sheets.
export function buildInvoiceHtmlForPaper(data, paperSize = 'A4', { cancelled = false, withCopy = true, fontPx } = {}) {
  if (isThermalPaper(paperSize)) {
    return buildThermalReceiptHtml({ data, widthMm: paperSize === '58mm' ? 58 : 80, cancelled });
  }
  return buildInvoicePrintHtml({ data, paperSize, fontPx, cancelled, withCopy });
}

export function buildQuotationPrintHtml({ data, paperSize = 'A4', fontPx, title }) {
  const size = fullPagePaper(paperSize);
  const body = renderToStaticMarkup(<QuotationPrintLayout data={data} paperSize={size} fontPx={fontPx} autoPaginate />);
  return sheetDocument({ paperSize: size, body, title: title ?? data.quotationNumber });
}

export function buildCreditNotePrintHtml({ data, paperSize = 'A4', fontPx, title }) {
  const size = fullPagePaper(paperSize);
  const body = renderToStaticMarkup(<CreditNotePrintLayout data={data} paperSize={size} fontPx={fontPx} />);
  return sheetDocument({ paperSize: size, body, title: title ?? data.noteNumber });
}

// File name for a saved/shared PDF, e.g. "INV-000123.pdf".
export function pdfFileName(...parts) {
  const name = parts.filter(Boolean).join(' ').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim();
  return `${name || 'document'}.pdf`;
}

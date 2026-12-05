export const PAPER_SIZE_OPTIONS = [
  { value: 'A4', label: 'A4' },
  { value: 'A5', label: 'A5' },
  { value: 'Letter', label: 'Letter' },
  { value: '9x5.5', label: 'ต่อเนื่อง 9×5.5" (หัวเข็ม)' },
  { value: '9x11', label: 'ต่อเนื่อง 9×11" (LQ-310)' },
  { value: '80mm', label: 'ใบเสร็จย่อ 80mm' },
  { value: '58mm', label: 'ใบเสร็จย่อ 58mm' },
];

// Physical sheet size (mm) + printable margin for each paper. The margin is
// applied as padding inside every printed page (see buildPrintPageCss) rather
// than via @page margin, so the browser never adds its own header/footer and
// EVERY page — not just the first — gets the same top/bottom margin.
export const PAPER_CONFIGS = {
  A4: { page: 'A4', widthMm: 210, heightMm: 297, marginMm: 10, margin: '10mm', font: '13px' },
  A5: { page: 'A5', widthMm: 148, heightMm: 210, marginMm: 8, margin: '8mm', font: '11px' },
  Letter: { page: 'Letter', widthMm: 215.9, heightMm: 279.4, marginMm: 10, margin: '10mm', font: '13px' },
  '9x5.5': { page: '9in 5.5in', widthMm: 228.6, heightMm: 139.7, marginMm: 5, margin: '5mm', font: '11px' },
  '9x11': { page: '9in 11in', widthMm: 228.6, heightMm: 279.4, marginMm: 6, margin: '6mm', font: '12px' },
};

export function getPaperConfig(size) {
  return PAPER_CONFIGS[size] || PAPER_CONFIGS.A4;
}

export function isDotMatrixPaper(size) {
  return size === '9x5.5' || size === '9x11';
}

export function isThermalPaper(size) {
  return size === '80mm' || size === '58mm';
}

// Sheet sizes for documents that don't make sense on a receipt roll
// (quotation, credit/debit note).
export const FULL_PAGE_PAPER_OPTIONS = PAPER_SIZE_OPTIONS.filter(o => !isThermalPaper(o.value));

export function fullPagePaper(size) {
  return PAPER_CONFIGS[size] ? size : 'A4';
}

// Narrow sheets need a different column split or the description column
// collapses to a few pixels and long names spill past the page edge.
export function isNarrowPaper(size) {
  return size === 'A5';
}

const PX_PER_MM = 96 / 25.4;
export const mmToPx = mm => mm * PX_PER_MM;

// Typography/spacing of the invoice print layout per paper "mode". The
// layout component reads these too, so the paginator's estimate and the
// actual rendering stay in sync.
export function getInvoiceLayoutMetrics(size) {
  const compact = size === '9x5.5';
  const dotMatrix = isDotMatrixPaper(size);
  const narrow = isNarrowPaper(size);
  const fontPx = compact ? 10 : dotMatrix ? 10.5 : narrow ? 10.5 : 12;
  const lineHeight = compact ? 1.22 : dotMatrix ? 1.28 : narrow ? 1.32 : 1.42;
  const cellPadY = compact ? 2 : dotMatrix ? 3 : narrow ? 3 : 5;
  const cellPadX = compact ? 5 : dotMatrix ? 6 : narrow ? 5 : 8;
  return { compact, dotMatrix, narrow, fontPx, lineHeight, cellPadY, cellPadX };
}

// Column widths (percent of the table). Description takes what's left.
export function getInvoiceColumns(size, { showDiscount = true } = {}) {
  const narrow = isNarrowPaper(size);
  const cols = narrow
    ? { no: 6, qty: 9, unit: 8, price: 16, discount: 12, total: 18 }
    : { no: 7, qty: 8, unit: 8, price: 13, discount: 10, total: 15 };
  if (!showDiscount) cols.discount = 0;
  const used = cols.no + cols.qty + cols.unit + cols.price + cols.discount + cols.total;
  return { ...cols, description: 100 - used };
}

// Thai above/below vowels and tone marks take no horizontal space.
const THAI_ZERO_WIDTH = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u200B-\u200D]/g;

export function visualLength(text) {
  return String(text ?? '').replace(THAI_ZERO_WIDTH, '').length;
}

// Rough number of wrapped lines a string needs in a box `widthPx` wide.
export function estimateLines(text, widthPx, fontPx) {
  const str = String(text ?? '');
  if (!str) return 1;
  // Sarabun averages ~0.52em per glyph for mixed Thai/Latin text; use a
  // slightly wider figure so the estimate errs on the side of more lines.
  const charsPerLine = Math.max(4, Math.floor(widthPx / (fontPx * 0.56)));
  return str.split(/\r?\n/).reduce(
    (sum, line) => sum + Math.max(1, Math.ceil(visualLength(line) / charsPerLine)),
    0,
  );
}

function blockLinesPx(texts, widthPx, fontPx, lineHeight) {
  return texts
    .filter(t => t !== undefined && t !== null && t !== '')
    .reduce((sum, t) => sum + estimateLines(t, widthPx, fontPx) * fontPx * lineHeight, 0);
}

// Estimated vertical space (px) of the parts of a printed invoice page.
export function estimateInvoiceBlocks(data = {}, size = 'A4') {
  const cfg = getPaperConfig(size);
  const m = getInvoiceLayoutMetrics(size);
  const contentW = mmToPx(cfg.widthMm - cfg.marginMm * 2);
  const contentH = mmToPx(cfg.heightMm - cfg.marginMm * 2);
  const lh = m.fontPx * m.lineHeight;
  const tight = m.compact || m.dotMatrix || m.narrow;
  const small = tight ? 11 : 12;
  const smallLh = small * m.lineHeight;
  const half = contentW / 2 - 16;
  const customer = data.customer || {};
  const company = data.company || {};

  const header = (tight ? 46 : 64) + (company.nameEn ? smallLh : 0);
  const customerBlock = Math.max(
    smallLh + 4 + blockLinesPx([
      customer.name || '-', customer.shopName,
      `ที่อยู่: ${customer.address || '-'}`,
      customer.taxId ? `เลขประจำตัวผู้เสียภาษี: ${customer.taxId} (สำนักงานใหญ่)` : '',
      customer.phone ? `ผู้ติดต่อ: ${customer.phone}` : '',
    ], half, small, m.lineHeight),
    lh * 3 + 8,
  ) + (tight ? 6 : 10);
  const sellerBlock = Math.max(
    smallLh + 4 + blockLinesPx([
      company.name, `ที่อยู่: ${company.address || ''}`,
      company.taxId ? `เลขประจำตัวผู้เสียภาษี: ${company.taxId} (สำนักงานใหญ่)` : '',
    ], half, small, m.lineHeight),
    smallLh * 3,
  ) + (tight ? 12 : 18) + (tight ? 6 : 10);
  const tableHead = small * m.lineHeight * 2 + m.cellPadY * 2 + 2 + (tight ? 10 : 20);
  const top = header + (tight ? 12 : 22) + customerBlock + sellerBlock + tableHead;

  const notesH = data.notes ? blockLinesPx([`หมายเหตุ: ${data.notes}`], contentW / 2, small, m.lineHeight) : 0;
  const summaryRows = 2
    + (data.billDiscount > 0 ? 1 : 0)
    + (data.docType === 'tax_invoice' ? (data.vatIncluded ? 2 : 1) : 0)
    + (data.whtEnabled ? 2 : 0);
  const summaryH = Math.max(summaryRows * (lh + (m.dotMatrix ? 7 : 11)) + smallLh * 2 + 8, notesH);
  const bank = data.bank || {};
  const payLines = 1 + (data.paymentMethod === 'transfer' && bank.bankName ? 2 : 0)
    + (data.paymentMethod === 'cash' ? (data.cashReceived > 0 ? 3 : 1) : 0)
    + (['check', 'credit'].includes(data.paymentMethod) ? 1 : 0);
  const paymentH = (tight ? 14 : 22) + payLines * small * m.lineHeight + 4;
  const qrH = data.paymentMethod === 'transfer' && bank.promptPayId
    ? (m.compact ? 84 : 120) + (tight ? 70 : 90)
    : 0;
  const signaturesH = (m.compact ? 8 : m.dotMatrix ? 12 : 24) + (m.compact ? 12 : m.dotMatrix ? 16 : 28)
    + 8 + smallLh * 2 + 6;
  const footer = summaryH + paymentH + qrH + signaturesH;
  const continued = smallLh + 8;

  return { contentW, contentH, top, footer, continued };
}

export function estimateItemRowPx(item, size = 'A4', { showDiscount = true } = {}) {
  const cfg = getPaperConfig(size);
  const m = getInvoiceLayoutMetrics(size);
  const contentW = mmToPx(cfg.widthMm - cfg.marginMm * 2);
  const cols = getInvoiceColumns(size, { showDiscount });
  const descW = contentW * (cols.description / 100) - m.cellPadX * 2;
  const unitW = contentW * (cols.unit / 100) - m.cellPadX * 2;
  const lines = Math.max(
    estimateLines(item?.description, descW, m.fontPx),
    estimateLines(item?.unit || '-', unitW, m.fontPx),
  );
  return lines * m.fontPx * m.lineHeight + m.cellPadY * 2 + 1;
}

export function invoiceHasDiscount(items = []) {
  return (Array.isArray(items) ? items : []).some(i => Number(i?.discount) > 0);
}

// Split line items into printed pages by *estimated height* instead of a
// fixed count: long descriptions take more room, and the last page must
// also hold the totals, payment info, QR code and signatures.
export function paginateInvoiceItems(items = [], size = 'A4', data = {}) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [[]];
  const showDiscount = invoiceHasDiscount(list);
  const blocks = estimateInvoiceBlocks(data, size);
  // 4% headroom absorbs font-metric differences between machines.
  const body = blocks.contentH * 0.96 - blocks.top;
  const midCap = Math.max(40, body - blocks.continued);
  const lastCap = Math.max(40, body - blocks.footer);
  const heights = list.map(item => estimateItemRowPx(item, size, { showDiscount }));

  const pages = [];
  let current = [];
  let used = 0;
  list.forEach((item, i) => {
    if (current.length && used + heights[i] > midCap) {
      pages.push(current);
      current = [];
      used = 0;
    }
    current.push(i);
    used += heights[i];
  });
  pages.push(current);

  // The final page also carries the footer; move trailing rows onto a new
  // page until it fits (an empty last page with only totals is fine).
  const last = pages[pages.length - 1];
  const sum = idx => idx.reduce((s, i) => s + heights[i], 0);
  if (sum(last) > lastCap) {
    const spill = [];
    while (last.length && sum(last) > lastCap) spill.unshift(last.pop());
    if (!last.length) pages.pop();
    pages.push(spill);
  }

  return pages.map(idx => idx.map(i => list[i]));
}

// Legacy fixed-count helper (kept for callers that just need chunks).
export const PRINT_ITEMS_PER_PAGE = 25;

export function paginatePrintItems(items = [], perPage = PRINT_ITEMS_PER_PAGE) {
  const list = Array.isArray(items) ? items : [];
  const pageSize = Math.max(1, Number(perPage) || PRINT_ITEMS_PER_PAGE);
  const pages = [];

  for (let i = 0; i < list.length; i += pageSize) {
    pages.push(list.slice(i, i + pageSize));
  }

  return pages.length ? pages : [[]];
}

// CSS that turns every `.print-page` into exactly one physical sheet with
// the paper's margin as inner padding. Content that still doesn't fit is
// scaled down by fitPrintPages() instead of spilling onto the next sheet.
export function buildPrintPageCss(size = 'A4') {
  const cfg = getPaperConfig(size);
  return `
    @page { size: ${cfg.page}; margin: 0; }
    html, body { margin: 0 !important; padding: 0 !important; }
    .print-page {
      width: ${cfg.widthMm}mm;
      height: ${(cfg.heightMm - 0.4).toFixed(1)}mm;
      padding: ${cfg.marginMm}mm;
      box-sizing: border-box;
      overflow: hidden;
      position: relative;
      page-break-after: always;
      break-after: page;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .print-page:last-child { page-break-after: auto; break-after: auto; }
    .print-page-inner { width: 100%; }
    .print-page, .print-page * { overflow-wrap: anywhere; word-break: normal; min-width: 0; }
    .print-page table { table-layout: fixed; width: 100%; border-collapse: collapse; }
    .print-page thead { display: table-header-group; }
    .print-page tr { page-break-inside: avoid; break-inside: avoid; }
    .print-page img { max-width: 100%; }
  `;
}

function pageInnerSpace(page) {
  const cs = page.ownerDocument.defaultView.getComputedStyle(page);
  return {
    h: page.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
    w: page.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
  };
}

function pageFits(page) {
  const inner = page.querySelector('.print-page-inner');
  const { h, w } = pageInnerSpace(page);
  return inner.scrollHeight <= h + 0.5 && inner.scrollWidth <= w + 0.5;
}

// Split every `.print-page[data-autopaginate]` (one long sheet holding all
// rows + footer) into real sheets, using measured heights:
//  - rows are packed onto a sheet until the next one would overflow;
//  - the footer (totals, payment, QR, signatures) goes on the last sheet,
//    and if it doesn't fit there it moves to a new sheet together with the
//    last row;
//  - "หน้า x/y" labels and "มีต่อหน้า …" markers are filled in.
// Anything that still can't fit (e.g. a single gigantic row) is left for
// fitPrintPages() to scale down. Returns the number of sheets produced.
export function autoPaginatePrintPages(doc) {
  if (!doc) return 0;
  let produced = 0;
  doc.querySelectorAll('.print-page[data-autopaginate]').forEach(src => {
    const tbody = src.querySelector('tbody');
    const footer = src.querySelector('[data-print-footer]');
    if (!tbody) return;
    const rows = Array.from(tbody.children);
    rows.forEach(r => r.remove());
    if (footer) footer.remove();
    src.removeAttribute('data-autopaginate');
    const template = src.cloneNode(true);
    const parent = src.parentNode;
    const pages = [];
    const newPage = after => {
      const p = template.cloneNode(true);
      parent.insertBefore(p, after ? after.nextSibling : src);
      pages.push(p);
      return p;
    };
    const body = p => p.querySelector('tbody');

    let page = newPage();
    rows.forEach(row => {
      body(page).appendChild(row);
      if (!pageFits(page) && body(page).children.length > 1) {
        row.remove();
        page = newPage(page);
        body(page).appendChild(row);
      }
    });

    let last = page;
    const marker = p => p.querySelector('[data-continued]');
    marker(last)?.remove();
    if (footer) {
      last.querySelector('.print-page-inner').appendChild(footer);
      if (!pageFits(last) && body(last).children.length > 0) {
        footer.remove();
        // restore the "continued" marker on the page that now isn't last
        const m = template.querySelector('[data-continued]');
        if (m) last.querySelector('.print-page-inner').appendChild(m.cloneNode(true));
        const spill = newPage(last);
        marker(spill)?.remove();
        spill.querySelector('.print-page-inner').appendChild(footer);
        // Carry the last row over with the totals so the final sheet doesn't
        // start with a bare footer (keep ≥1 row on the previous sheet).
        if (body(last).children.length > 1) {
          const r = body(last).lastElementChild;
          body(spill).appendChild(r);
          if (!pageFits(spill)) body(last).appendChild(r);
        }
        if (!body(spill).children.length) spill.querySelector('table')?.remove();
        last = spill;
      }
    }

    src.remove();
    const total = pages.length;
    // `pages` is in creation order, which may differ from DOM order.
    const ordered = Array.from(parent.querySelectorAll('.print-page')).filter(p => pages.includes(p));
    ordered.forEach((p, i) => {
      p.setAttribute('data-print-page', String(i + 1));
      p.querySelectorAll('[data-page-label]').forEach(el => {
        if (total > 1) el.textContent = `หน้า ${i + 1}/${total}`;
        else el.remove();
      });
      const m = marker(p);
      if (m) m.textContent = `มีต่อหน้า ${i + 2} …`;
    });
    produced += total;
  });
  return produced;
}

// Scale any page whose content is taller/wider than the sheet so nothing is
// cut off at the bottom or right edge. Runs inside the print document.
export function fitPrintPages(doc) {
  if (!doc) return 0;
  let scaled = 0;
  doc.querySelectorAll('.print-page').forEach(page => {
    const inner = page.querySelector('.print-page-inner');
    if (!inner) return;
    inner.style.zoom = '';
    const cs = doc.defaultView.getComputedStyle(page);
    const availH = page.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const availW = page.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const needH = inner.scrollHeight;
    const needW = inner.scrollWidth;
    const ratio = Math.min(1, availH / needH, availW / needW);
    if (ratio < 0.999) {
      inner.style.zoom = String(Math.max(0.5, Math.floor(ratio * 1000) / 1000));
      scaled++;
    }
  });
  return scaled;
}

// Print a full HTML document via a hidden iframe.
// The old approach (window.open + document.write) does not work inside the
// Tauri desktop app — the WebView blocks window.open, so nothing printed.
// An iframe in the same document works in both the browser and the app.
export function printHtml(html) {
  const iframe = document.createElement('iframe');
  const previousTitle = document.title;
  Object.assign(iframe.style, {
    position: 'fixed', right: '0', bottom: '0',
    width: '0', height: '0', border: '0',
  });
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  const win = iframe.contentWindow;
  let restoredTitle = false;
  const restoreTitle = () => {
    if (restoredTitle) return;
    restoredTitle = true;
    try { document.title = previousTitle; } catch { /* ignore */ }
  };
  try {
    document.title = '\u00a0';
    win.document.title = '\u00a0';
    win.addEventListener('afterprint', restoreTitle, { once: true });
  } catch { /* ignore */ }
  // Wait for fonts/images, shrink any over-full page to fit its sheet, then
  // open the print dialog.
  const ready = (() => {
    try {
      const fonts = win.document.fonts?.ready || Promise.resolve();
      const imgs = Array.from(win.document.images || []).map(img => (img.complete
        ? Promise.resolve()
        : new Promise(res => { img.onload = img.onerror = res; })));
      const timeout = new Promise(res => setTimeout(res, 2500));
      return Promise.race([Promise.all([fonts, ...imgs]), timeout]);
    } catch { return Promise.resolve(); }
  })();
  Promise.all([ready, new Promise(res => setTimeout(res, 300))]).then(() => {
    try { autoPaginatePrintPages(win.document); } catch { /* ignore */ }
    try { fitPrintPages(win.document); } catch { /* ignore */ }
    try { win.focus(); win.print(); } catch { /* ignore */ }
    setTimeout(restoreTitle, 30000);
    // Clean up long after the dialog is dismissed (no reliable close event).
    setTimeout(() => { try { document.body.removeChild(iframe); } catch { /* ignore */ } }, 120000);
  });
}

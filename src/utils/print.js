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

// Typography/spacing of the printed documents per paper "mode". The layout
// components (via printTheme.js) and the paginator's estimate both read
// these, so the estimate and the actual rendering stay in sync.
//
// Text is sized to be read on paper, not to squeeze a page: when the items
// don't fit, the page is split (header repeated) instead of shrunk. The
// continuous forms of dot-matrix printers get the largest, heaviest text —
// thin 10-11px text came out small and faint on an LQ-310.
const TYPE_SIZES = {
  // fontPx: items, header meta; smallPx: company/customer details, notes;
  // tinyPx: page label, PromptPay id, signature date.
  regular: { fontPx: 13, lineHeight: 1.42, smallPx: 13, tinyPx: 12, payPx: 13, titlePx: 22, companyPx: 20, totalPx: 17, logoPx: 50, qrPx: 100, fontWeight: 400 },
  narrow: { fontPx: 12, lineHeight: 1.38, smallPx: 12, tinyPx: 11, payPx: 12, titlePx: 20, companyPx: 18, totalPx: 16, logoPx: 44, qrPx: 90, fontWeight: 400 },
  dotMatrix: { fontPx: 17, lineHeight: 1.3, smallPx: 16, tinyPx: 14, payPx: 16, titlePx: 26, companyPx: 24, totalPx: 20, logoPx: 44, qrPx: 110, fontWeight: 500 },
  compact: { fontPx: 13, lineHeight: 1.22, smallPx: 12, tinyPx: 11, payPx: 12, titlePx: 18, companyPx: 18, totalPx: 15, logoPx: 32, qrPx: 80, fontWeight: 500 },
};

// 9x5.5" is a dot-matrix form too, but half the height: it keeps smaller
// text ("compact") so a typical bill still fits one sheet.
function layoutMode(size) {
  if (size === '9x5.5') return 'compact';
  if (isDotMatrixPaper(size)) return 'dotMatrix';
  if (isNarrowPaper(size)) return 'narrow';
  return 'regular';
}

// The text size of the items can be picked before printing (px). The rest
// of the sheet (headings, details, totals, padding and the number columns)
// scales with it: a smaller size fits more rows on a sheet, a larger one is
// easier to read, and nothing runs off the paper either way. The largest
// size per paper is the one where a normal bill still prints at full size:
// beyond it the header, or the totals with the QR code, no longer fit on a
// sheet and the page would have to be shrunk (on A4/Letter, the item table's
// headings would also break in the middle of a word above 19px).
export const PRINT_FONT_STEP = 0.5;
const PRINT_FONT_RANGE = {
  regular: { min: 9, max: 19 },
  narrow: { min: 9, max: 15 },
  compact: { min: 9, max: 16 },
  dotMatrix: { min: 9, max: 24 },
};

export function defaultPrintFontPx(size) {
  return TYPE_SIZES[layoutMode(size)].fontPx;
}

export function printFontRange(size) {
  return PRINT_FONT_RANGE[layoutMode(size)];
}

// A usable item text size for `size`: the paper's default when unset or not
// a number, otherwise rounded to the step and kept within the paper's range.
export function clampPrintFontPx(px, size) {
  const n = Number(px);
  if (px == null || px === '' || !Number.isFinite(n)) return defaultPrintFontPx(size);
  const { min, max } = printFontRange(size);
  const stepped = Math.round(n / PRINT_FONT_STEP) * PRINT_FONT_STEP;
  return Math.min(max, Math.max(min, stepped));
}

export function getInvoiceLayoutMetrics(size, fontPx) {
  const compact = size === '9x5.5';
  const dotMatrix = isDotMatrixPaper(size);
  const narrow = isNarrowPaper(size);
  const tight = compact || dotMatrix || narrow;
  const mode = layoutMode(size);
  const base = TYPE_SIZES[mode];
  const font = clampPrintFontPx(fontPx, size);
  const scale = font / base.fontPx;
  // Scaled to the chosen text size, to the nearest half pixel.
  const s = n => Math.max(0.5, Math.round(n * scale * 2) / 2);
  const pick = (c, d, n, r) => s(({ compact: c, dotMatrix: d, narrow: n, regular: r })[mode]);
  const cfg = getPaperConfig(size);
  const contentW = mmToPx(cfg.widthMm - cfg.marginMm * 2);
  return {
    compact, dotMatrix, narrow, tight, scale,
    fontPx: font,
    lineHeight: base.lineHeight,
    fontWeight: base.fontWeight,
    smallPx: s(base.smallPx),
    tinyPx: s(base.tinyPx),
    payPx: s(base.payPx),
    titlePx: s(base.titlePx),
    companyPx: s(base.companyPx),
    totalPx: s(base.totalPx),
    // The logo and the QR code are not text: they keep their size.
    logoPx: base.logoPx,
    qrPx: base.qrPx,
    cellPadY: pick(2, 4, 4, 5),
    cellPadX: pick(5, 6, 4, 8),
    sectionGapPx: pick(4, 8, 6, 10),
    headerPadPx: pick(4, 6, 5, 8),
    tableMarginPx: pick(4, 6, 5, 8),
    summaryPadPx: pick(2, 3, 4, 4),
    footerGapPx: pick(4, 8, 6, 10),
    signSpacePx: pick(18, 28, 30, 30),
    signMarginPx: pick(6, 12, 18, 18),
    columnGapPx: s(tight ? 12 : 20),
    // Narrowest the notes/payment part of the summary may get before the
    // totals move under it.
    summaryLeftMinPx: pick(200, 240, 160, 170),
    // Totals column: room for "จำนวนเงินรวมทั้งสิ้น" and an 8-digit amount
    // side by side at totalPx, but never more than 60% of the sheet (with
    // very large text the label wraps instead). On narrow paper it is a
    // share of the width.
    totalsPx: narrow ? 0 : Math.min(pick(290, 340, 0, 300), Math.round(contentW * 0.6)),
  };
}

// Column widths (percent of the table) at the paper's default text size; the
// description takes what's left. The number columns grow and shrink with the
// chosen text size, so "1,234,567.50", "123,456.75" and the heading
// "ราคาต่อหน่วย" stay on one line, while the description keeps at least a
// quarter of the table.
const COLUMN_SETS = {
  regular: { no: 7, qty: 8, unit: 8, price: 14, discount: 11, total: 15 },
  compact: { no: 7, qty: 8, unit: 8, price: 13, discount: 10, total: 15 },
  narrow: { no: 6, qty: 9, unit: 9, price: 16, discount: 12, total: 18 },
  dotMatrix: { no: 7, qty: 8, unit: 9, price: 15, discount: 11, total: 16 },
};
const COLUMN_KEYS = ['no', 'qty', 'unit', 'price', 'discount', 'total'];
const MIN_DESCRIPTION_PCT = 25;
const pct = n => Math.round(n * 100) / 100;
const pctDown = n => Math.floor(n * 100 + 1e-9) / 100;

export function getInvoiceColumns(size, { showDiscount = true, fontPx } = {}) {
  const mode = layoutMode(size);
  const base = { ...COLUMN_SETS[mode] };
  if (!showDiscount) base.discount = 0;
  const scale = clampPrintFontPx(fontPx, size) / TYPE_SIZES[mode].fontPx;
  const wanted = COLUMN_KEYS.reduce((sum, k) => sum + base[k], 0) * scale;
  const fit = Math.min(scale, scale * (100 - MIN_DESCRIPTION_PCT) / wanted);
  const cols = {};
  COLUMN_KEYS.forEach(k => { cols[k] = pctDown(base[k] * fit); });
  const used = COLUMN_KEYS.reduce((sum, k) => sum + cols[k], 0);
  return { ...cols, description: pct(100 - used) };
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

// Estimated vertical space (px) of the parts of a printed invoice page.
// Mirrors the blocks in components/Print/PrintParts.jsx; used for the
// on-screen preview only (printing measures the real heights).
export function estimateInvoiceBlocks(data = {}, size = 'A4', { fontPx } = {}) {
  const cfg = getPaperConfig(size);
  const m = getInvoiceLayoutMetrics(size, fontPx);
  const contentW = mmToPx(cfg.widthMm - cfg.marginMm * 2);
  const contentH = mmToPx(cfg.heightMm - cfg.marginMm * 2);
  const line = px => px * m.lineHeight;
  const lines = (text, widthPx, px) => (text ? estimateLines(text, widthPx, px) * line(px) : 0);
  const customer = data.customer || {};
  const company = data.company || {};
  const bank = data.bank || {};

  // Header: company letterhead (left) | title + number/date/page (right).
  const rightW = Math.min(contentW * 0.45, 260 * m.scale);
  const leftW = contentW - rightW - m.columnGapPx - (company.logo ? m.logoPx * 2 + 10 : 0);
  const phones = [company.phone, company.mobile].filter(Boolean).join(', ');
  const contact = [phones, company.email, company.website].filter(Boolean).join(' · ');
  const companyH = lines(company.name || 'บริษัท', leftW, m.companyPx) * 0.9
    + lines(company.address, leftW, m.smallPx)
    + (company.taxId ? line(m.smallPx) : 0)
    + lines(contact, leftW, m.smallPx);
  const metaRows = 2 + (data.preparedBy ? 1 : 0) + (data.validUntil ? 1 : 0);
  const docH = m.titlePx * 1.2 + metaRows * line(m.fontPx) + line(m.tinyPx);
  const header = Math.max(companyH, docH, company.logo ? m.logoPx : 0) + m.headerPadPx + 2 + m.sectionGapPx;

  const idLine = [customer.taxId && `เลขประจำตัวผู้เสียภาษี ${customer.taxId} (สำนักงานใหญ่)`, customer.phone && `โทร ${customer.phone}`]
    .filter(Boolean).join(' · ');
  const customerBlock = lines(`ลูกค้า: ${customer.name || '-'} ${customer.shopName || ''}`, contentW, m.smallPx)
    + lines(customer.address && `ที่อยู่: ${customer.address}`, contentW, m.smallPx)
    + lines(idLine, contentW, m.smallPx)
    + m.sectionGapPx;
  const tableHead = line(m.fontPx) * (m.narrow ? 2 : 1) + m.cellPadY * 2 + 2 + m.tableMarginPx * 2;
  const top = header + customerBlock + tableHead;

  // Footer: notes + payment (left) | QR | totals (right), then signatures.
  const qr = data.paymentMethod === 'transfer' && bank.promptPayId;
  const qrH = qr ? m.qrPx + line(m.smallPx) + line(m.tinyPx) : 0;
  const totalsW = m.narrow ? contentW * 0.56 : m.totalsPx;
  const qrW = qr && !m.narrow ? m.qrPx + m.columnGapPx : 0;
  const besideTotals = contentW - totalsW - m.columnGapPx - qrW;
  // Too narrow beside the totals → the totals go under the notes/payment.
  const stacked = besideTotals < m.summaryLeftMinPx;
  const leftW2 = Math.max(80, stacked ? contentW - qrW : besideTotals);
  const payLines = data.paymentMethod === 'transfer' && bank.bankName ? 2 : data.paymentMethod ? 1 : 0;
  const leftH = lines(data.notes && `หมายเหตุ: ${data.notes}`, leftW2, m.smallPx)
    + payLines * line(m.payPx) * 1.5
    + (qr && m.narrow ? qrH : 0);
  const plainRows = 1 + (data.billDiscount > 0 ? 1 : 0)
    + (data.docType === 'tax_invoice' ? (data.vatIncluded ? 2 : 1) : 0)
    + (data.whtEnabled ? 1 : 0);
  const totalRows = 1 + (data.whtEnabled ? 1 : 0);
  const totalsH = plainRows * (line(m.fontPx) + m.summaryPadPx * 2 + 1)
    + totalRows * (line(m.totalPx) + m.summaryPadPx * 2 + 4)
    + line(m.smallPx) * 1.5;
  const leftBandH = Math.max(leftH, qr && !m.narrow ? qrH : 0);
  const summaryH = stacked ? leftBandH + m.columnGapPx + totalsH : Math.max(leftBandH, totalsH);
  const signaturesH = m.signMarginPx + m.signSpacePx + line(m.smallPx) + 4;
  const footer = m.footerGapPx + summaryH + signaturesH;
  const continued = line(m.smallPx) + 4;

  return { contentW, contentH, top, footer, continued };
}

export function estimateItemRowPx(item, size = 'A4', { showDiscount = true, fontPx } = {}) {
  const cfg = getPaperConfig(size);
  const m = getInvoiceLayoutMetrics(size, fontPx);
  const contentW = mmToPx(cfg.widthMm - cfg.marginMm * 2);
  const cols = getInvoiceColumns(size, { showDiscount, fontPx });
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
export function paginateInvoiceItems(items = [], size = 'A4', data = {}, { fontPx } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [[]];
  const showDiscount = invoiceHasDiscount(list);
  const blocks = estimateInvoiceBlocks(data, size, { fontPx });
  // 4% headroom absorbs font-metric differences between machines.
  const body = blocks.contentH * 0.96 - blocks.top;
  const midCap = Math.max(40, body - blocks.continued);
  const lastCap = Math.max(40, body - blocks.footer);
  const heights = list.map(item => estimateItemRowPx(item, size, { showDiscount, fontPx }));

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

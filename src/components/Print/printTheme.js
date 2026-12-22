import { getInvoiceLayoutMetrics } from '../../utils/print';

// Every text block can wrap anywhere, so a long name/address/email without
// spaces can never push past the page edge.
export const wrap = { overflowWrap: 'anywhere', wordBreak: 'normal', minWidth: 0 };

const px = n => `${n}px`;

// Typography, spacing and colours of the printed documents for one paper
// size and item text size (`fontPx`, the paper's default when left out).
// Shared by the invoice, quotation and credit/debit note layouts so all
// documents look like one family. The sizes come from
// getInvoiceLayoutMetrics(), which the paginator's estimate reads too.
export function getPrintTheme(paperSize = 'A4', fontPx) {
  const m = getInvoiceLayoutMetrics(paperSize, fontPx);
  const { dotMatrix, narrow } = m;
  const cellPad = `${m.cellPadY}px ${m.cellPadX}px`;
  const borderLight = dotMatrix ? '#777' : '#e2e8f0';
  const summaryPad = `${m.summaryPadPx}px 0`;
  const td = { padding: cellPad, border: `1px solid ${borderLight}`, verticalAlign: 'top', ...wrap };

  return {
    ...m,
    paperSize,
    // A fixed spacing (px at the default text size), scaled like the rest.
    px: n => px(Math.max(0.5, Math.round(n * m.scale * 2) / 2)),
    cellPad,
    small: px(m.smallPx),
    tiny: px(m.tinyPx),
    payFont: px(m.payPx),
    sectionGap: px(m.sectionGapPx),
    headerPad: px(m.headerPadPx),
    footerGap: px(m.footerGapPx),
    titleFont: px(m.titlePx),
    companyFont: px(m.companyPx),
    logoHeight: px(m.logoPx),
    totalFont: px(m.totalPx),
    columnGap: px(m.columnGapPx),
    totalsWidth: narrow ? '56%' : px(m.totalsPx),
    ink: dotMatrix ? '#000' : '#1e293b',
    muted: dotMatrix ? '#000' : '#64748b',
    subText: dotMatrix ? '#000' : '#475569',
    borderStrong: dotMatrix ? '#000' : '#1e293b',
    borderLight,
    summaryPad,
    th: {
      background: 'white', color: '#000', padding: cellPad, fontSize: px(m.fontPx),
      textAlign: 'center', border: '1px solid #000', fontWeight: 700, ...wrap,
    },
    td,
    // Same size as the rest of the row; on narrow paper the numbers get less
    // side padding instead of a smaller font.
    num: {
      ...td, textAlign: 'right', fontFamily: 'Inter, sans-serif', fontVariantNumeric: 'tabular-nums',
      ...(narrow ? { letterSpacing: '-0.2px', paddingLeft: '3px', paddingRight: '3px' } : {}),
    },
    row: { display: 'flex', justifyContent: 'space-between', gap: '8px', padding: summaryPad, borderBottom: `1px solid ${borderLight}` },
    amount: { fontFamily: 'Inter, sans-serif', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 },
  };
}

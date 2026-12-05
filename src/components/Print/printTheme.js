import { getInvoiceLayoutMetrics } from '../../utils/print';

// Every text block can wrap anywhere, so a long name/address/email without
// spaces can never push past the page edge.
export const wrap = { overflowWrap: 'anywhere', wordBreak: 'normal', minWidth: 0 };

// Typography, spacing and colours of the printed documents for one paper
// size. Shared by the invoice, quotation and credit/debit note layouts so all
// documents look like one family.
export function getPrintTheme(paperSize = 'A4') {
  const m = getInvoiceLayoutMetrics(paperSize);
  const { compact, dotMatrix, narrow } = m;
  const tight = compact || dotMatrix || narrow;
  const cellPad = `${m.cellPadY}px ${m.cellPadX}px`;
  const small = tight ? '11px' : '12px';
  const borderLight = dotMatrix ? '#777' : '#e2e8f0';
  const summaryPad = dotMatrix ? '3px 0' : '5px 0';
  const td = { padding: cellPad, border: `1px solid ${borderLight}`, verticalAlign: 'top', ...wrap };

  return {
    ...m,
    paperSize,
    tight,
    cellPad,
    small,
    sectionGap: tight ? '6px' : '10px',
    titleFont: compact ? '15px' : tight ? '18px' : '21px',
    titleEnFont: tight ? '11px' : '13px',
    companyFont: tight ? '15px' : '18px',
    logoHeight: compact ? '32px' : tight ? '36px' : '46px',
    ink: dotMatrix ? '#000' : '#1e293b',
    muted: dotMatrix ? '#000' : '#64748b',
    subText: dotMatrix ? '#000' : '#475569',
    borderStrong: dotMatrix ? '#000' : '#1e293b',
    borderLight,
    totalFont: tight ? '14px' : '15px',
    summaryPad,
    totalPad: dotMatrix ? '5px 0' : '8px 0',
    columnGap: tight ? '12px' : '20px',
    th: {
      background: 'white', color: '#000', padding: cellPad, fontSize: small,
      textAlign: 'center', border: '1px solid #000', fontWeight: 700, ...wrap,
    },
    td,
    num: {
      ...td, textAlign: 'right', fontFamily: 'Inter, sans-serif', fontVariantNumeric: 'tabular-nums',
      ...(narrow ? { fontSize: '9.5px', letterSpacing: '-0.2px', paddingLeft: '3px', paddingRight: '3px' } : {}),
    },
    row: { display: 'flex', justifyContent: 'space-between', gap: '8px', padding: summaryPad, borderBottom: `1px solid ${borderLight}` },
    amount: { fontFamily: 'Inter, sans-serif', fontWeight: 600, whiteSpace: 'nowrap' },
  };
}

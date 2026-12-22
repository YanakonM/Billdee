import { QRCodeSVG } from 'qrcode.react';
import { formatNumber, bahtText, formatBranch } from '../../utils/helpers';
import { generatePromptPayPayload } from '../../utils/promptpay';
import { getInvoiceColumns, getPaperConfig } from '../../utils/print';
import { wrap } from './printTheme';

// Building blocks of the printed documents (invoice, quotation, credit/debit
// note). Each block is plain inline-styled markup so it renders the same in
// the on-screen preview, the print iframe and the PDF export.
//
// The text keeps its full size on every paper; to make room the blocks are
// merged (company details live in the header, totals sit beside the payment
// details and QR) and empty fields are left out. On dot-matrix paper all text
// is black and a little heavier so it doesn't print faint.

// One physical sheet. With `autoPaginate` the sheet holds everything and
// autoPaginatePrintPages() later splits it by measured height.
export function PrintPage({ theme, index = 0, autoPaginate = false, children }) {
  return (
    <section
      className="invoice-paper print-page"
      data-print-page={index + 1}
      data-autopaginate={autoPaginate ? '' : undefined}
      style={{ fontSize: `${theme.fontPx}px`, lineHeight: theme.lineHeight, fontWeight: theme.fontWeight, color: theme.ink, maxWidth: `${getPaperConfig(theme.paperSize).widthMm}mm` }}
    >
      <div className="print-page-inner">{children}</div>
    </section>
  );
}

// One line made of parts: "โทร … · อีเมล …". Each part after the first is
// kept in one piece while it fits on the line, so Thai words such as
// "เงินทอน" or "ชื่อบัญชี" are not split between two lines; a part longer
// than the whole line still wraps inside its own box, so nothing runs off the
// paper. The "·" sticks to the end of the part before it.
export function Joined({ parts = [] }) {
  const list = parts.filter(Boolean);
  if (!list.length) return null;
  return list.map((part, i) => (i === 0 ? <span key={i}>{part}</span> : (
    <span key={i}>
      {'\u00a0· '}
      <span style={{ display: 'inline-block', maxWidth: '100%' }}>{part}</span>
    </span>
  )));
}

// Company letterhead (left) + document title, number, date and page (right).
//   meta: [{ label, value, mono }] — rows without a value are skipped
//   pageLabel: reserves the "หน้า x/y" line (filled in after pagination)
export function DocHeader({ theme, title, subtitle, cancelled = false, company = {}, meta = [], pageLabel }) {
  const phones = [company.phone, company.mobile].filter(Boolean).join(', ');
  const contact = [phones && `โทร ${phones}`, company.email && `อีเมล ${company.email}`, company.website].filter(Boolean);
  const detail = { fontSize: theme.small, color: theme.subText };
  return (
    <div data-print-section="header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: theme.columnGap, marginBottom: theme.sectionGap, paddingBottom: theme.headerPad, borderBottom: `2px solid ${theme.borderStrong}` }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', flex: '1 1 auto', ...wrap }}>
        {company.logo && (
          <img src={company.logo} alt="logo" style={{ height: theme.logoHeight, maxWidth: '110px', objectFit: 'contain', flexShrink: 0 }} />
        )}
        <div style={wrap}>
          <div style={{ fontSize: theme.companyFont, fontWeight: 700, lineHeight: 1.25 }}>{company.name || 'บริษัท'}</div>
          {company.address && <div style={detail}>{company.address}</div>}
          {company.taxId && (
            <div style={detail}>เลขประจำตัวผู้เสียภาษี {company.taxId} ({formatBranch(company.branchCode)})</div>
          )}
          {contact.length > 0 && <div style={detail}><Joined parts={contact} /></div>}
        </div>
      </div>
      <div style={{ flex: '0 1 auto', maxWidth: '45%', textAlign: 'right', ...wrap }}>
        <div style={{ fontSize: theme.titleFont, fontWeight: 800, lineHeight: 1.2 }}>
          {title}
          {subtitle && (
            <span style={{ fontSize: theme.small, fontWeight: 700, marginLeft: '6px', padding: '0 5px', border: `1px solid ${theme.borderStrong}`, borderRadius: theme.dotMatrix ? 0 : '4px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
              {subtitle}
            </span>
          )}
          {cancelled && <span style={{ color: '#dc2626', fontSize: '0.75em' }}> (ยกเลิก)</span>}
        </div>
        {meta.filter(m => m && m.value).map(m => (
          <div key={m.label}>
            <span style={{ color: theme.muted, marginRight: '6px' }}>{m.label}</span>
            <strong style={m.mono ? { fontFamily: 'Inter, sans-serif' } : undefined}>{m.value}</strong>
          </div>
        ))}
        {pageLabel != null && (
          <div data-page-label="" style={{ fontSize: theme.tiny, color: theme.muted }}>{pageLabel}</div>
        )}
      </div>
    </div>
  );
}

// The other party (customer), full width so the address wraps as little as
// possible. Empty fields are left out.
export function PartyBlock({ theme, label = 'ลูกค้า:', party = {} }) {
  const idLine = [
    party.taxId && `เลขประจำตัวผู้เสียภาษี ${party.taxId} (${formatBranch(party.branchCode)})`,
    party.phone && `โทร ${party.phone}`,
  ].filter(Boolean);
  const detail = { fontSize: theme.small, color: theme.subText };
  return (
    <div data-print-section="customer" style={{ marginBottom: theme.sectionGap, ...wrap }}>
      <div style={{ fontSize: theme.small }}>
        <span style={{ fontWeight: 700, color: theme.muted, marginRight: '6px' }}>{label}</span>
        <strong>{party.name || '-'}</strong>
        {party.shopName && <span> ({party.shopName})</span>}
      </div>
      {party.address && <div style={detail}>ที่อยู่: {party.address}</div>}
      {idLine.length > 0 && <div style={detail}><Joined parts={idLine} /></div>}
    </div>
  );
}

export function ItemsTable({ theme, items = [], offset = 0, showDiscount = true }) {
  const cols = getInvoiceColumns(theme.paperSize, { showDiscount, fontPx: theme.fontPx });
  const { th, td, num, narrow } = theme;
  return (
    <table data-print-section="items" style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', margin: `${theme.tableMarginPx}px 0` }}>
      <colgroup>
        <col style={{ width: `${cols.no}%` }} />
        <col style={{ width: `${cols.description}%` }} />
        <col style={{ width: `${cols.qty}%` }} />
        <col style={{ width: `${cols.unit}%` }} />
        <col style={{ width: `${cols.price}%` }} />
        {showDiscount && <col style={{ width: `${cols.discount}%` }} />}
        <col style={{ width: `${cols.total}%` }} />
      </colgroup>
      <thead>
        <tr>
          <th style={th}>{narrow ? 'ที่' : 'ลำดับ'}</th>
          <th style={th}>รายละเอียด</th>
          <th style={th}>จำนวน</th>
          <th style={th}>หน่วย</th>
          <th style={th}>{narrow ? 'ราคา/หน่วย' : 'ราคาต่อหน่วย'}</th>
          {showDiscount && <th style={th}>ส่วนลด</th>}
          <th style={th}>{narrow ? 'รวม' : 'รวมเป็นเงิน'}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, idx) => (
          <tr key={item.id ?? idx} style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
            <td style={{ ...td, textAlign: 'center' }}>{offset + idx + 1}</td>
            <td style={{ ...td, whiteSpace: 'pre-wrap' }}>{item.description}</td>
            <td style={{ ...td, textAlign: 'center' }}>{item.quantity}</td>
            <td style={{ ...td, textAlign: 'center' }}>{item.unit || '-'}</td>
            <td style={num}>{formatNumber(item.unitPrice)}</td>
            {showDiscount && <td style={num}>{Number(item.discount) > 0 ? formatNumber(item.discount) : '-'}</td>}
            <td style={{ ...num, fontWeight: 600 }}>{formatNumber(item.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// "มีต่อหน้า …" marker on every sheet but the last.
export function Continued({ theme, nextPage }) {
  return (
    <div data-print-section="continued" data-continued="" style={{ textAlign: 'right', fontSize: theme.small, color: theme.muted, paddingTop: '2px' }}>
      มีต่อหน้า {nextPage} …
    </div>
  );
}

// Last-page summary in one band: notes + payment details (left), the
// PromptPay QR, and the totals (right). On narrow paper the QR goes under the
// payment details. With large text, when the left part would get too narrow,
// the totals move under it (right-aligned) instead of squeezing it.
// `rows`: [{ label, value, total }] — `total` rows are the bold, ruled ones.
export function SummaryBlock({ theme, children, qr, rows = [], words }) {
  return (
    <div data-print-section="summary" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: theme.columnGap, marginTop: theme.footerGap, breakInside: 'avoid' }}>
      <div style={{ flex: `1 1 ${theme.summaryLeftMinPx}px`, minWidth: 0, ...wrap }}>
        {children}
        {theme.narrow && qr}
      </div>
      {!theme.narrow && qr}
      <div style={{ width: theme.totalsWidth, flexShrink: 0, marginLeft: 'auto' }}>
        {rows.filter(Boolean).map(r => (r.total ? (
          <div key={r.label} style={{ ...theme.row, borderBottom: 'none', padding: `${theme.summaryPadPx + 2}px 0`, borderTop: `2px solid ${theme.borderStrong}`, fontWeight: 800, fontSize: theme.totalFont }}>
            <span style={{ minWidth: 0 }}>{r.label}</span>
            <span style={{ fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap', flexShrink: 0 }}>{r.value}</span>
          </div>
        ) : (
          <div key={r.label} style={theme.row}>
            <span style={{ minWidth: 0 }}>{r.label}</span>
            <span style={theme.amount}>{r.value}</span>
          </div>
        )))}
        {words != null && (
          <div style={{ fontSize: theme.small, color: theme.muted, textAlign: 'right', ...wrap }}>({bahtText(words)})</div>
        )}
      </div>
    </div>
  );
}

export function Notes({ theme, label = 'หมายเหตุ:', text }) {
  if (!text) return null;
  return (
    <div style={{ fontSize: theme.small, color: theme.muted, whiteSpace: 'pre-wrap', marginBottom: '4px', ...wrap }}>
      <strong>{label}</strong> {text}
    </div>
  );
}

// "กสิกรไทย" → "ธนาคารกสิกรไทย"; names that already say so are kept.
export function bankLabel(name = '') {
  const n = String(name).trim();
  return /^(ธนาคาร|ธ\.)/.test(n) ? n : `ธนาคาร${n}`;
}

// ["ธนาคารกสิกรไทย 123-4-56789-0", "ชื่อบัญชี ร้าน…"]; [] without a bank.
export function bankAccountParts(bank = {}) {
  if (!bank.bankName) return [];
  return [`${bankLabel(bank.bankName)} ${bank.accountNumber || ''}`.trim(), bank.accountName && `ชื่อบัญชี ${bank.accountName}`].filter(Boolean);
}

export function bankAccountLine(bank = {}) {
  return bankAccountParts(bank).join(' · ');
}

export function PaymentInfo({ theme, paymentMethod, bank = {}, cashReceived = 0, changeDue = 0 }) {
  let parts = [];
  if (paymentMethod === 'transfer' || paymentMethod === 'bank') {
    const [first, ...rest] = bankAccountParts(bank);
    parts = first ? [`โอนเข้า ${first}`, ...rest] : ['โอนเงิน'];
  } else if (paymentMethod === 'cash') {
    parts = cashReceived > 0
      ? ['เงินสด', `รับมา ${formatNumber(cashReceived)}`, `เงินทอน ${formatNumber(changeDue)} บาท`]
      : ['เงินสด'];
  } else if (paymentMethod === 'check') {
    parts = ['เช็ค'];
  } else if (paymentMethod === 'credit') {
    parts = ['บัตรเครดิต'];
  }
  if (!parts.length) return null;
  return (
    <div data-print-section="payment" style={{ fontSize: theme.payFont, ...wrap }}>
      <strong>ชำระโดย:</strong> <Joined parts={parts} />
    </div>
  );
}

export function PromptPayBox({ theme, promptPayId, amount }) {
  const payload = (() => { try { return generatePromptPayPayload(promptPayId, amount); } catch { return ''; } })();
  if (!payload) return null;
  return (
    <div data-print-section="qr" style={{ flexShrink: 0, textAlign: 'center', marginTop: theme.narrow ? '4px' : 0, breakInside: 'avoid', ...(theme.narrow ? { display: 'inline-block' } : {}) }}>
      <div style={{ fontSize: theme.small, fontWeight: 700 }}>สแกนจ่าย PromptPay</div>
      <QRCodeSVG value={payload} size={theme.qrPx} level="M" style={{ display: 'block', margin: '2px auto 0' }} />
      <div style={{ fontSize: theme.tiny, color: theme.muted }}>{promptPayId}</div>
    </div>
  );
}

export function Signatures({ theme, labels = ['ผู้รับสินค้า', 'รับชำระเงิน'] }) {
  return (
    <div data-print-section="signatures" style={{ display: 'grid', gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))`, gap: theme.compact ? '18px' : theme.tight ? '24px' : '40px', marginTop: `${theme.signMarginPx}px`, breakInside: 'avoid' }}>
      {labels.map(label => (
        <div key={label} style={{ textAlign: 'center' }}>
          <div data-print-line="signature" style={{ height: `${theme.signSpacePx}px`, borderBottom: `1px dotted ${theme.dotMatrix ? '#000' : '#94a3b8'}` }}></div>
          <div style={{ fontSize: theme.small, color: theme.muted, marginTop: '2px' }}>
            {label}{' '}
            <span style={{ fontSize: theme.tiny, whiteSpace: 'nowrap' }}>วันที่ ......./......./.......</span>
          </div>
        </div>
      ))}
    </div>
  );
}

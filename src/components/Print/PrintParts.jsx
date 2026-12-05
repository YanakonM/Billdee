import { QRCodeSVG } from 'qrcode.react';
import { formatNumber, bahtText, formatBranch } from '../../utils/helpers';
import { generatePromptPayPayload } from '../../utils/promptpay';
import { getInvoiceColumns, getPaperConfig } from '../../utils/print';
import { wrap } from './printTheme';

// Building blocks of the printed documents (invoice, quotation, credit/debit
// note). Each block is plain inline-styled markup so it renders the same in
// the on-screen preview, the print iframe and the PDF export.

// One physical sheet. With `autoPaginate` the sheet holds everything and
// autoPaginatePrintPages() later splits it by measured height.
export function PrintPage({ theme, index = 0, autoPaginate = false, children }) {
  return (
    <section
      className="invoice-paper print-page"
      data-print-page={index + 1}
      data-autopaginate={autoPaginate ? '' : undefined}
      style={{ fontSize: `${theme.fontPx}px`, lineHeight: theme.lineHeight, color: theme.ink, maxWidth: `${getPaperConfig(theme.paperSize).widthMm}mm` }}
    >
      <div className="print-page-inner">{children}</div>
    </section>
  );
}

export function DocHeader({ theme, title, titleEn, subtitle, cancelled = false, company = {} }) {
  return (
    <div data-print-section="header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: theme.sectionGap, paddingBottom: theme.tight ? '5px' : '10px', borderBottom: `2px solid ${theme.borderStrong}` }}>
      <div style={{ flexShrink: 0 }}>
        <div style={{ fontSize: theme.titleFont, fontWeight: 800 }}>
          {title}
          {cancelled && <span style={{ color: '#dc2626', fontSize: '0.75em' }}> (ยกเลิก)</span>}
        </div>
        <div style={{ fontSize: theme.titleEnFont, color: theme.muted }}>
          {titleEn}
          {subtitle && <span> · {subtitle}</span>}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', justifyContent: 'flex-end', ...wrap }}>
        {company.logo && (
          <img src={company.logo} alt="logo" style={{ height: theme.logoHeight, maxWidth: '120px', objectFit: 'contain', flexShrink: 0 }} />
        )}
        <div style={{ textAlign: 'right', ...wrap }}>
          <div style={{ fontSize: theme.companyFont, fontWeight: 700 }}>{company.name || 'บริษัท'}</div>
          {company.nameEn && <div style={{ fontSize: '11px', color: theme.muted }}>{company.nameEn}</div>}
          {company.taxId && (
            <div style={{ fontSize: '11px', color: theme.muted }}>
              เลขประจำตัวผู้เสียภาษี {company.taxId} ({formatBranch(company.branchCode)})
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Customer (left) + document number/date/... (right).
//   meta: [{ label, value, mono }]
//   showPageLabel: reserve the "หน้า x/y" line (filled in later)
export function PartyAndMeta({ theme, label = 'ลูกค้า:', party = {}, meta = [], pageLabel }) {
  return (
    <div data-print-section="customer" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: theme.columnGap, marginBottom: theme.sectionGap }}>
      <div style={wrap}>
        <div style={{ fontSize: theme.small, fontWeight: 700, color: theme.muted, marginBottom: '4px' }}>{label}</div>
        <div style={{ fontWeight: 600 }}>{party.name || '-'}</div>
        {party.shopName && <div>🏪 {party.shopName}</div>}
        <div style={{ fontSize: theme.small, color: theme.subText }}>ที่อยู่: {party.address || '-'}</div>
        {party.taxId && (
          <div style={{ fontSize: theme.small, color: theme.subText }}>
            เลขประจำตัวผู้เสียภาษี: {party.taxId} ({formatBranch(party.branchCode)})
          </div>
        )}
        {party.phone && <div style={{ fontSize: theme.small }}>ผู้ติดต่อ: {party.phone}</div>}
      </div>
      <div style={{ textAlign: 'right', ...wrap }}>
        {meta.filter(m => m && m.value).map(m => (
          <div key={m.label} style={{ marginBottom: '4px' }}>
            <span style={{ color: theme.muted, marginRight: '8px' }}>{m.label}</span>
            <strong style={m.mono ? { fontFamily: 'Inter, sans-serif' } : undefined}>{m.value}</strong>
          </div>
        ))}
        {pageLabel != null && (
          <div data-page-label="" style={{ fontSize: '11px', color: theme.muted }}>{pageLabel}</div>
        )}
      </div>
    </div>
  );
}

export function SellerPanel({ theme, company = {}, preparedBy }) {
  return (
    <div data-print-section="seller" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: theme.columnGap, marginBottom: theme.sectionGap, padding: theme.tight ? '5px 7px' : '8px 10px', background: 'white', border: '1px solid #777' }}>
      <div style={wrap}>
        <div style={{ fontSize: theme.small, fontWeight: 700, color: theme.muted, marginBottom: '4px' }}>ผู้ออก:</div>
        <div>{company.name}</div>
        <div style={{ fontSize: theme.small }}>ที่อยู่: {company.address}</div>
        {company.taxId && (
          <div style={{ fontSize: theme.small }}>
            เลขประจำตัวผู้เสียภาษี: {company.taxId} ({formatBranch(company.branchCode)})
          </div>
        )}
      </div>
      <div style={wrap}>
        <div style={{ fontSize: theme.small }}>จัดเตรียมโดย: <strong>{preparedBy || '-'}</strong></div>
        <div style={{ fontSize: theme.small }}>เบอร์ติดต่อ: {[company.phone, company.mobile].filter(Boolean).join(', ')}</div>
        <div style={{ fontSize: theme.small }}>อีเมล: {company.email}</div>
        {company.website && <div style={{ fontSize: theme.small }}>เว็บไซต์: {company.website}</div>}
      </div>
    </div>
  );
}

export function ItemsTable({ theme, items = [], offset = 0, showDiscount = true }) {
  const cols = getInvoiceColumns(theme.paperSize, { showDiscount });
  const { th, td, num, narrow } = theme;
  return (
    <table data-print-section="items" style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', margin: theme.tight ? '5px 0' : '10px 0' }}>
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
    <div data-print-section="continued" data-continued="" style={{ textAlign: 'right', fontSize: theme.small, color: theme.muted, paddingTop: '4px' }}>
      มีต่อหน้า {nextPage} …
    </div>
  );
}

// Notes (left) + totals (right).
//   rows: [{ label, value, total }] — `total` rows are the bold, ruled ones
export function SummaryBlock({ theme, notes, notesLabel = 'หมายเหตุ:', rows = [], words }) {
  return (
    <div data-print-section="summary" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
      <div style={{ fontSize: theme.small, color: theme.muted, flex: '1 1 0', whiteSpace: 'pre-wrap', ...wrap }}>
        {notes && <div><strong>{notesLabel}</strong> {notes}</div>}
      </div>
      <div style={{ width: theme.narrow ? '58%' : '280px', maxWidth: '60%', flexShrink: 0 }}>
        {rows.filter(Boolean).map(r => (r.total ? (
          <div key={r.label} style={{ ...theme.row, borderBottom: 'none', padding: theme.totalPad, borderTop: `2px solid ${theme.borderStrong}`, fontWeight: 800, fontSize: theme.totalFont }}>
            <span>{r.label}</span>
            <span style={{ fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap' }}>{r.value}</span>
          </div>
        ) : (
          <div key={r.label} style={theme.row}>
            <span>{r.label}</span>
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

export function PaymentInfo({ theme, paymentMethod, bank = {}, cashReceived = 0, changeDue = 0, title = 'ข้อมูลการชำระเงิน:' }) {
  return (
    <div data-print-section="payment" style={{ flex: '1 1 0', fontSize: theme.small, ...wrap }}>
      <div style={{ fontWeight: 700, marginBottom: '4px' }}>{title}</div>
      {(paymentMethod === 'transfer' || paymentMethod === 'bank') && bank.bankName && (
        <>
          <div>- ชื่อบัญชี: {bank.accountName}</div>
          <div>- ธนาคาร {bank.bankName} เลขที่บัญชี {bank.accountNumber}</div>
        </>
      )}
      {paymentMethod === 'cash' && <div>- ชำระด้วยเงินสด</div>}
      {paymentMethod === 'cash' && cashReceived > 0 && (
        <>
          <div>- รับเงินมา: {formatNumber(cashReceived)} บาท</div>
          <div>- เงินทอน: {formatNumber(changeDue)} บาท</div>
        </>
      )}
      {paymentMethod === 'check' && <div>- ชำระด้วยเช็ค</div>}
      {paymentMethod === 'credit' && <div>- ชำระด้วยบัตรเครดิต</div>}
    </div>
  );
}

export function PromptPayBox({ theme, promptPayId, amount }) {
  const payload = (() => { try { return generatePromptPayPayload(promptPayId, amount); } catch { return ''; } })();
  if (!payload) return null;
  return (
    <div data-print-section="qr" style={{ flexShrink: 0, width: theme.compact ? '130px' : '170px', textAlign: 'center', padding: theme.tight ? '6px' : '10px', border: `1px dashed ${theme.borderLight}`, borderRadius: theme.dotMatrix ? 0 : '8px', breakInside: 'avoid' }}>
      <div style={{ fontSize: theme.small, fontWeight: 700, marginBottom: '4px' }}>สแกนจ่ายผ่าน PromptPay</div>
      <QRCodeSVG value={payload} size={theme.compact ? 80 : 110} level="M" />
      <div style={{ fontSize: '11px', color: theme.muted, marginTop: '4px' }}>PromptPay: {promptPayId}</div>
      {amount > 0 && <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '4px' }}>{formatNumber(amount)} บาท</div>}
    </div>
  );
}

// Payment details (left) + optional QR (right) side by side to save height.
export function PaymentRow({ theme, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginTop: theme.tight ? '7px' : '12px', paddingTop: theme.tight ? '5px' : '8px', borderTop: `1px solid ${theme.borderLight}`, breakInside: 'avoid' }}>
      {children}
    </div>
  );
}

export function Signatures({ theme, labels = ['ผู้รับสินค้า', 'รับชำระเงิน'] }) {
  return (
    <div data-print-section="signatures" style={{ display: 'grid', gridTemplateColumns: `repeat(${labels.length}, 1fr)`, gap: theme.compact ? '18px' : theme.tight ? '24px' : '40px', marginTop: theme.compact ? '8px' : theme.tight ? '12px' : '24px', breakInside: 'avoid' }}>
      {labels.map(label => (
        <div key={label} style={{ textAlign: 'center' }}>
          <div data-print-line="signature" style={{ borderBottom: `1px dotted ${theme.dotMatrix ? '#000' : '#94a3b8'}`, paddingBottom: theme.compact ? '12px' : theme.tight ? '16px' : '28px', marginBottom: theme.tight ? '4px' : '8px' }}></div>
          <div style={{ fontSize: theme.small, color: theme.muted }}>{label}</div>
          <div style={{ fontSize: '11px', color: theme.muted, marginTop: '4px' }}>วันที่ ........./........./.........</div>
        </div>
      ))}
    </div>
  );
}

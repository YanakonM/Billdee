import { QRCodeSVG } from 'qrcode.react';
import { formatNumber, formatDateThai, bahtText, formatBranch } from '../../utils/helpers';
import { generatePromptPayPayload } from '../../utils/promptpay';
import { docTitles } from './InvoicePrintLayout';

// Thermal-printer paper: physical roll width and the width the print head
// can actually reach. Content is kept inside the printable width, otherwise
// the right edge (amounts!) is cut off on 72mm/48mm print heads.
// `font` is the base size; the other sizes (THERMAL_TEXT) are the same on
// both rolls, as they always were.
export const THERMAL_WIDTHS = {
  80: { paper: 80, printable: 72, font: 12 },
  58: { paper: 58, printable: 48, font: 10 },
};

export const THERMAL_TEXT = {
  shop: '14px', // shop name
  line: '11px', // items, document no./date, customer, sub-totals
  note: '10px', // address, item quantity line, amount in words, thank-you
  total: '14px',
};

export const THERMAL_RECEIPT_CSS = `
  .receipt { color:#000; font-family:'Sarabun',sans-serif; line-height:1.35; overflow-wrap:anywhere; word-break:normal; background:#fff; }
  .receipt * { min-width:0; }
  .receipt .center { text-align:center; }
  .receipt .muted { color:#444; }
  .receipt .divider { border-top:1px dashed #333; margin:6px 0; }
  .receipt .r-row { display:flex; justify-content:space-between; gap:6px; }
  .receipt .r-row > span:first-child { flex:1 1 auto; }
  .receipt .r-row > span:last-child { flex:0 0 auto; white-space:nowrap; text-align:right; }
  .receipt .total { font-weight:700; font-size:14px; border-top:2px solid #000; margin-top:4px; padding-top:4px; }
  .receipt .qr { display:flex; flex-direction:column; align-items:center; margin-top:6px; }
`;

// 58/80mm receipt. Same data shape as InvoicePrintLayout.
export default function ThermalReceipt({ data, widthMm = 80, cancelled = false }) {
  const spec = THERMAL_WIDTHS[widthMm === 58 ? 58 : 80];
  const sidePad = (spec.paper - spec.printable) / 2;
  const {
    invoiceNumber, invoiceDate, docType, customer = {}, items = [],
    subtotal, billDiscount, vatRate, vatIncluded, preVatAmount, vatAmount, grandTotal,
    whtEnabled, whtRate, whtAmount, netPayable, paymentMethod, cashReceived, changeDue,
  } = data;
  const company = data.company || {};
  const bank = data.bank || {};
  const isTax = docType === 'tax_invoice';
  const [title] = docTitles(docType);
  const payAmount = whtEnabled ? netPayable : grandTotal;
  const line = { fontSize: THERMAL_TEXT.line };
  const note = { fontSize: THERMAL_TEXT.note };
  const qrPayload = paymentMethod === 'transfer' && bank.promptPayId
    ? (() => { try { return generatePromptPayPayload(bank.promptPayId, payAmount); } catch { return ''; } })()
    : '';

  return (
    <div
      className="receipt"
      data-receipt-root=""
      style={{ width: `${spec.paper}mm`, padding: `2mm ${sidePad}mm 4mm`, fontSize: `${spec.font}px` }}
    >
      <div className="center" style={{ fontWeight: 700, fontSize: THERMAL_TEXT.shop }}>{company.name || ''}</div>
      {company.address && <div className="center muted" style={note}>{company.address}</div>}
      {(company.phone || company.mobile) && (
        <div className="center" style={note}>Tel: {[company.phone, company.mobile].filter(Boolean).join(', ')}</div>
      )}
      {company.taxId && (
        <div className="center" style={note}>เลขผู้เสียภาษี {company.taxId} ({formatBranch(company.branchCode)})</div>
      )}
      <div className="divider" />
      <div className="center" style={{ fontWeight: 700 }}>
        {title}{cancelled ? ' (ยกเลิก)' : ''}
      </div>
      <div className="r-row" style={line}>
        <span>เลขที่: {invoiceNumber}</span>
        <span>{formatDateThai(invoiceDate)}</span>
      </div>
      <div style={line}>ลูกค้า: {customer.name || '-'}</div>
      {isTax && customer.address && <div style={line}>ที่อยู่: {customer.address}</div>}
      {isTax && customer.taxId && (
        <div style={line}>เลขผู้เสียภาษี: {customer.taxId} ({formatBranch(customer.branchCode)})</div>
      )}
      <div className="divider" />
      {items.map((item, idx) => (
        <div key={item.id ?? idx} style={{ padding: '2px 0' }}>
          <div className="r-row" style={line}>
            <span>{idx + 1}. {item.description}</span>
            <span>{formatNumber(item.total)}</span>
          </div>
          <div className="muted" style={{ ...note, paddingLeft: '16px' }}>
            {item.quantity}{item.unit ? ` ${item.unit}` : ''} x {formatNumber(item.unitPrice)}
            {Number(item.discount) > 0 ? ` -${formatNumber(item.discount)}` : ''}
          </div>
        </div>
      ))}
      <div className="divider" />
      <div className="r-row" style={{ fontWeight: 600 }}><span>รวม:</span><span>{formatNumber(subtotal)}</span></div>
      {billDiscount > 0 && <div className="r-row" style={line}><span>ส่วนลดท้ายบิล:</span><span>-{formatNumber(billDiscount)}</span></div>}
      {isTax && vatIncluded && <div className="r-row" style={line}><span>มูลค่าก่อน VAT:</span><span>{formatNumber(preVatAmount)}</span></div>}
      {isTax && (
        <div className="r-row" style={line}>
          <span>VAT {vatRate}%{vatIncluded ? ' (รวมในราคา)' : ''}:</span><span>{formatNumber(vatAmount)}</span>
        </div>
      )}
      <div className="r-row total"><span>รวมทั้งสิ้น:</span><span>{formatNumber(grandTotal)} บาท</span></div>
      {whtEnabled && (
        <>
          <div className="r-row" style={line}><span>หัก ณ ที่จ่าย {whtRate}%:</span><span>-{formatNumber(whtAmount)}</span></div>
          <div className="r-row total" style={{ borderTopWidth: '1px' }}><span>ชำระสุทธิ:</span><span>{formatNumber(netPayable)} บาท</span></div>
        </>
      )}
      <div className="center muted" style={note}>({bahtText(payAmount)})</div>
      {paymentMethod === 'cash' && cashReceived > 0 && (
        <>
          <div className="r-row" style={line}><span>รับเงิน:</span><span>{formatNumber(cashReceived)}</span></div>
          <div className="r-row" style={line}><span>เงินทอน:</span><span>{formatNumber(changeDue)}</span></div>
        </>
      )}
      {qrPayload && (
        <div className="qr">
          <div style={{ ...line, fontWeight: 700, marginBottom: '2px' }}>สแกนจ่าย PromptPay</div>
          <QRCodeSVG value={qrPayload} size={widthMm === 58 ? 110 : 140} level="M" />
          <div style={line}>{formatNumber(payAmount)} บาท</div>
        </div>
      )}
      <div className="divider" />
      <div className="center muted" style={note}>ขอบคุณที่ใช้บริการ</div>
    </div>
  );
}

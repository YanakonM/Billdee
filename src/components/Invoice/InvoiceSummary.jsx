import { formatNumber, bahtText } from '../../utils/helpers';

// Totals under the line items: subtotal, bill discount (editable), VAT,
// grand total, withholding tax and the amount in Thai words.
//   totals   result of calculateInvoiceTotals()
export default function InvoiceSummary({ totals, docType, billDiscount, onBillDiscountChange, whtEnabled }) {
  const isTax = docType === 'tax_invoice';
  return (
    <div style={{ padding: '20px 24px', borderTop: '2px solid var(--color-gray-200)' }}>
      <div className="invoice-summary">
        <div className="invoice-summary-table">
          <div className="invoice-summary-row">
            <span>ราคารวมสินค้า (บาท)</span>
            <span className="text-mono">{formatNumber(totals.subtotal)}</span>
          </div>
          <div className="invoice-summary-row" style={{ alignItems: 'center' }}>
            <span>ส่วนลดท้ายบิล</span>
            <input
              type="number"
              className="form-input"
              value={billDiscount}
              onChange={e => onBillDiscountChange(e.target.value)}
              placeholder="0"
              min="0"
              step="0.01"
              aria-label="ส่วนลดท้ายบิล"
              style={{ maxWidth: '120px', textAlign: 'right', padding: '4px 8px' }}
            />
          </div>
          {isTax && totals.vatIncluded && (
            <div className="invoice-summary-row">
              <span>มูลค่าสินค้าก่อน VAT</span>
              <span className="text-mono">{formatNumber(totals.preVatAmount)}</span>
            </div>
          )}
          {isTax && (
            <div className="invoice-summary-row">
              <span>ภาษีมูลค่าเพิ่ม {totals.vatRate}%{totals.vatIncluded ? ' (รวมในราคา)' : ''}</span>
              <span className="text-mono">{formatNumber(totals.vatAmount)}</span>
            </div>
          )}
          <div className="invoice-summary-row total">
            <span>จำนวนเงินรวมทั้งสิ้น</span>
            <span className="text-mono">{formatNumber(totals.grandTotal)}</span>
          </div>
          {whtEnabled && (
            <>
              <div className="invoice-summary-row">
                <span>หัก ณ ที่จ่าย {totals.whtRate}%</span>
                <span className="text-mono">-{formatNumber(totals.whtAmount)}</span>
              </div>
              <div className="invoice-summary-row total">
                <span>ยอดชำระสุทธิ</span>
                <span className="text-mono">{formatNumber(totals.netPayable)}</span>
              </div>
            </>
          )}
          <div style={{ fontSize: '13px', color: 'var(--color-gray-500)', textAlign: 'right', marginTop: '4px' }}>
            ({bahtText(totals.payable)})
          </div>
        </div>
      </div>
    </div>
  );
}

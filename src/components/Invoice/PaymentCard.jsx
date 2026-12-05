import { formatNumber } from '../../utils/helpers';

export const WHT_RATES = [
  { value: 1, label: '1% — ค่าขนส่ง' },
  { value: 2, label: '2% — ค่าโฆษณา' },
  { value: 3, label: '3% — ค่าบริการ / รับจ้างทำของ' },
  { value: 5, label: '5% — ค่าเช่า / รางวัล' },
  { value: 10, label: '10% — เงินปันผล' },
];

// Payment method/status, prepared-by, withholding tax, cash change and notes.
//   value     { paymentMethod, paymentStatus, preparedBy, whtEnabled, whtRate,
//               cashReceived, notes }
//   onChange  (field, value) => void
//   totals    result of calculateInvoiceTotals()
export default function PaymentCard({ value, onChange, totals, bank = {} }) {
  const { paymentMethod, paymentStatus, preparedBy, whtEnabled, whtRate, cashReceived, notes } = value;
  const cashNum = parseFloat(cashReceived) || 0;
  const changeDue = totals.changeDue;

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">💳 การชำระเงิน</h3>
      </div>
      <div className="card-body">
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">ช่องทางชำระเงิน</label>
            <select className="form-select" value={paymentMethod} onChange={e => onChange('paymentMethod', e.target.value)}>
              <option value="cash">💵 เงินสด</option>
              <option value="transfer">🏦 โอนเงิน</option>
              <option value="check">📄 เช็ค</option>
              <option value="credit">💳 บัตรเครดิต</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">สถานะ</label>
            <select className="form-select" value={paymentStatus} onChange={e => onChange('paymentStatus', e.target.value)}>
              <option value="paid">✅ ชำระแล้ว</option>
              <option value="unpaid">⏳ ค้างชำระ</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">ผู้จัดทำ</label>
            <input
              type="text"
              className="form-input"
              value={preparedBy}
              onChange={e => onChange('preparedBy', e.target.value)}
              placeholder="ชื่อผู้จัดทำเอกสาร"
            />
          </div>
        </div>
        {paymentMethod === 'transfer' && bank.bankName && (
          <div style={{
            padding: '12px',
            background: 'var(--color-primary-50)',
            borderRadius: 'var(--radius-md)',
            fontSize: '13px',
          }}>
            <strong>ข้อมูลบัญชี:</strong> {bank.bankName} · {bank.accountName} · เลขที่ {bank.accountNumber}
          </div>
        )}

        {/* Withholding tax — the customer withholds, we receive the net */}
        <div style={{ marginTop: '16px', padding: '12px 16px', background: 'var(--color-gray-50)', borderRadius: 'var(--radius-md)' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}>
            <input type="checkbox" checked={whtEnabled} onChange={e => onChange('whtEnabled', e.target.checked)} />
            หักภาษี ณ ที่จ่าย (ลูกค้าเป็นผู้หัก)
          </label>
          {whtEnabled && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '12px', flexWrap: 'wrap' }}>
              <select
                className="form-select"
                value={whtRate}
                onChange={e => onChange('whtRate', parseFloat(e.target.value))}
                style={{ maxWidth: '220px' }}
                aria-label="อัตราหัก ณ ที่จ่าย"
              >
                {WHT_RATES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              <div style={{ fontSize: '13px', color: 'var(--color-gray-600)' }}>
                หัก <strong>{formatNumber(totals.whtAmount)}</strong> บาท · ลูกค้าชำระสุทธิ <strong>{formatNumber(totals.netPayable)}</strong> บาท
              </div>
            </div>
          )}
          <p className="form-help" style={{ marginTop: '8px' }}>
            คำนวณจากฐานก่อน VAT หลังหักส่วนลด ({formatNumber(totals.preVatAmount)} บาท) — ลูกค้าจะออกหนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) ให้ภายหลัง
          </p>
        </div>

        {paymentMethod === 'cash' && (
          <div style={{ marginTop: '16px', display: 'flex', gap: '20px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">รับเงินมา (บาท)</label>
              <input
                type="number"
                className="form-input"
                value={cashReceived}
                onChange={e => onChange('cashReceived', e.target.value)}
                placeholder={formatNumber(totals.payable)}
                min="0"
                step="0.01"
                style={{ maxWidth: '200px' }}
              />
            </div>
            {cashNum > 0 && (
              <div style={{ fontSize: '15px', paddingBottom: '10px' }}>
                เงินทอน: <strong style={{ color: changeDue < 0 ? 'var(--color-danger-600)' : 'var(--color-success-600)' }}>
                  {formatNumber(changeDue)}
                </strong> บาท
                {changeDue < 0 && <span style={{ color: 'var(--color-danger-600)' }}> · รับเงินไม่พอ</span>}
              </div>
            )}
          </div>
        )}

        <div className="form-group" style={{ marginTop: '16px' }}>
          <label className="form-label">หมายเหตุ</label>
          <textarea
            className="form-textarea"
            value={notes}
            onChange={e => onChange('notes', e.target.value)}
            placeholder="หมายเหตุเพิ่มเติม"
            rows={2}
          />
        </div>
      </div>
    </div>
  );
}

import ThaiDateInput from '../Common/ThaiDateInput';

export const INVOICE_DOC_TYPES = [
  { value: 'receipt', label: 'ใบเสร็จรับเงิน (Receipt)' },
  { value: 'cash_bill', label: 'บิลเงินสด (Cash Bill)' },
  { value: 'tax_invoice', label: 'ใบกำกับภาษี (Tax Invoice)' },
  { value: 'delivery', label: 'ใบส่งของ (Delivery Note)' },
];

// Document type, running number and date.
export default function InvoiceInfoCard({ docType, onDocTypeChange, number, onNumberChange, date, onDateChange }) {
  return (
    <div className="card">
      <div className="card-body">
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">ประเภทเอกสาร</label>
            <select className="form-select" value={docType} onChange={e => onDocTypeChange(e.target.value)}>
              {INVOICE_DOC_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">เลขที่เอกสาร</label>
            <input
              type="text"
              className="form-input"
              value={number}
              onChange={e => onNumberChange(e.target.value)}
              style={{ fontFamily: 'var(--font-en)', fontWeight: 700 }}
            />
          </div>
          <div className="form-group">
            <label className="form-label">วันที่</label>
            <ThaiDateInput value={date} onChange={onDateChange} aria-label="วันที่" />
          </div>
        </div>
      </div>
    </div>
  );
}

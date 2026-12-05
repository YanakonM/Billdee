import { Trash2 } from 'lucide-react';
import { formatNumber } from '../../utils/helpers';

// Editable line items: description, quantity, unit, unit price, discount.
// The row total is computed by the parent (useLineItems).
export default function LineItemsTable({ items, onUpdate, onRemove, descriptionPlaceholder = 'ชื่อสินค้า / บริการ' }) {
  return (
    <div className="table-wrapper">
      <table className="data-table">
        <thead>
          <tr>
            <th style={{ width: '60px' }}>ลำดับ</th>
            <th>รายละเอียด</th>
            <th style={{ width: '100px' }}>จำนวน</th>
            <th style={{ width: '80px' }}>หน่วย</th>
            <th style={{ width: '130px' }}>ราคา/หน่วย</th>
            <th style={{ width: '110px' }}>ส่วนลด</th>
            <th style={{ width: '130px' }} className="text-right">รวม</th>
            <th style={{ width: '50px' }}></th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.id}>
              <td className="text-center">{idx + 1}</td>
              <td>
                <input
                  type="text"
                  className="form-input"
                  value={item.description}
                  onChange={e => onUpdate(item.id, 'description', e.target.value)}
                  placeholder={descriptionPlaceholder}
                  aria-label={`รายละเอียดรายการที่ ${idx + 1}`}
                  style={{ border: 'none', padding: '4px 8px', background: 'transparent' }}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="form-input"
                  value={item.quantity}
                  onChange={e => onUpdate(item.id, 'quantity', e.target.value)}
                  min="0"
                  step="any"
                  aria-label={`จำนวนรายการที่ ${idx + 1}`}
                  style={{ textAlign: 'center', padding: '4px 8px' }}
                />
              </td>
              <td>
                <input
                  type="text"
                  className="form-input"
                  value={item.unit || ''}
                  onChange={e => onUpdate(item.id, 'unit', e.target.value)}
                  placeholder="ชิ้น"
                  aria-label={`หน่วยรายการที่ ${idx + 1}`}
                  style={{ textAlign: 'center', padding: '4px 8px', border: 'none', background: 'transparent' }}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="form-input"
                  value={item.unitPrice}
                  onChange={e => onUpdate(item.id, 'unitPrice', e.target.value)}
                  min="0"
                  step="0.01"
                  aria-label={`ราคาต่อหน่วยรายการที่ ${idx + 1}`}
                  style={{ textAlign: 'right', padding: '4px 8px' }}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="form-input"
                  value={item.discount}
                  onChange={e => onUpdate(item.id, 'discount', e.target.value)}
                  min="0"
                  step="0.01"
                  aria-label={`ส่วนลดรายการที่ ${idx + 1}`}
                  style={{ textAlign: 'right', padding: '4px 8px' }}
                />
              </td>
              <td className="text-right text-bold text-mono">
                {formatNumber(item.total)}
              </td>
              <td>
                {items.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onRemove(item.id)}
                    title="ลบรายการ"
                    aria-label={`ลบรายการที่ ${idx + 1}`}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

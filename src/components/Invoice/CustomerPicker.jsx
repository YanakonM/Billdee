import { useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { db } from '../../db/database';
import { formatDateShort } from '../../utils/helpers';
import { matchCustomers } from '../../utils/customerSearch';

// "Customer" card: type-ahead search over saved customers, optional phone
// field, and the selected customer's details.
//   query / onQueryChange   the text in the name box (typing clears `selected`
//                           in the parent)
//   selected / onSelect     the picked saved customer
export default function CustomerPicker({
  query, onQueryChange, selected, onSelect,
  phone = '', onPhoneChange, showPhone = true,
  label = 'ชื่อลูกค้า (พิมพ์เพื่อค้นหา)',
  placeholder = 'พิมพ์ชื่อลูกค้า, ชื่อร้าน, หรือเบอร์โทร...',
}) {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const searchSeq = useRef(0);

  async function search(value) {
    const seq = ++searchSeq.current;
    if (!String(value).trim()) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    let all = [];
    try { all = await db.customers.toArray(); } catch { all = []; }
    if (seq !== searchSeq.current) return; // a newer keystroke won
    const matches = matchCustomers(all, value);
    setSuggestions(matches);
    setOpen(matches.length > 0);
  }

  function handleChange(value) {
    onQueryChange(value);
    search(value);
  }

  function pick(customer) {
    searchSeq.current++; // ignore searches still in flight
    setOpen(false);
    onSelect(customer);
  }

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">👤 ข้อมูลลูกค้า</h3>
      </div>
      <div className="card-body">
        <div className="form-group" style={{ position: 'relative' }}>
          <label className="form-label">{label}</label>
          <div className="search-wrapper">
            <Search size={18} />
            <input
              type="text"
              className="search-input"
              value={query}
              onChange={e => handleChange(e.target.value)}
              onFocus={() => query && search(query)}
              onBlur={() => setTimeout(() => setOpen(false), 200)}
              placeholder={placeholder}
            />
          </div>
          {open && (
            <div className="autocomplete-dropdown">
              {suggestions.map(c => (
                <div key={c.id} className="autocomplete-item" onMouseDown={() => pick(c)}>
                  <div className="autocomplete-item-name">{c.name}</div>
                  <div className="autocomplete-item-detail">
                    {c.shopName && `🏪 ${c.shopName} · `}
                    {c.phone && `📞 ${c.phone}`}
                    {c.lastPurchaseAt && ` · ซื้อล่าสุด ${formatDateShort(c.lastPurchaseAt)}`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {showPhone && (
          <div className="form-group">
            <label className="form-label">เบอร์โทรลูกค้า</label>
            <input
              type="tel"
              className="form-input"
              value={phone}
              onChange={e => onPhoneChange?.(e.target.value)}
              placeholder="เบอร์โทร (บันทึกให้อัตโนมัติเมื่อเป็นลูกค้าใหม่)"
              style={{ maxWidth: '320px' }}
            />
          </div>
        )}

        {selected && (
          <div style={{
            padding: '16px',
            background: 'var(--color-primary-50)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-primary-200)',
            marginTop: showPhone ? '-8px' : 0,
          }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '13px' }}>
              <div><strong>ชื่อ:</strong> {selected.name}</div>
              <div><strong>ร้าน:</strong> {selected.shopName || '-'}</div>
              <div><strong>เบอร์:</strong> {selected.phone || '-'}</div>
              <div><strong>เลขภาษี:</strong> {selected.taxId || '-'}</div>
              <div style={{ gridColumn: '1/-1' }}><strong>ที่อยู่:</strong> {selected.address || '-'}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

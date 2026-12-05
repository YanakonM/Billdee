import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { db } from '../../db/database';
import { formatNumber } from '../../utils/helpers';
import { searchProducts } from '../../utils/productSearch';

const LIMIT = 8;

// Type a saved product's name/barcode/code → pick it to add a line item.
// The whole catalogue is kept in memory so ranking a keystroke is instant
// (reading the table per keypress meant a disk/network round-trip per
// character on the SQLite and PocketBase stores).
export default function ProductQuickAdd({
  onPick,
  placeholder = 'ค้นหาสินค้า (ชื่อ / บาร์โค้ด / รหัส / หมวดหมู่) — ↑↓ เลือก, Enter เพิ่ม',
}) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const cacheRef = useRef([]);
  const queryRef = useRef('');
  const inputRef = useRef(null);

  async function refreshCache() {
    try {
      cacheRef.current = await db.products.toArray();
    } catch { /* keep what we have */ }
    return cacheRef.current;
  }

  useEffect(() => {
    let alive = true;
    refreshCache();
    db.settings.get('stockSettings')
      .then(s => {
        if (alive && s?.value?.lowStockThreshold != null) setLowStockThreshold(s.value.lowStockThreshold);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  function run(value, list = cacheRef.current) {
    // An empty query still lists the latest products, so the box is useful
    // the instant it is focused.
    const matches = searchProducts(list, value, { limit: LIMIT });
    setSuggestions(matches);
    setOpen(matches.length > 0);
    setActive(0);
  }

  function handleChange(value) {
    setQuery(value);
    queryRef.current = value;
    run(value);
  }

  // Show results from the cache at once, then re-rank when the fresh
  // catalogue (stock may have moved on another screen) arrives.
  function openSearch() {
    run(queryRef.current);
    refreshCache().then(list => {
      if (document.activeElement !== inputRef.current) return;
      const matches = searchProducts(list, queryRef.current, { limit: LIMIT });
      setSuggestions(matches);
      setOpen(matches.length > 0);
    });
  }

  function pick(product) {
    onPick(product);
    setQuery('');
    queryRef.current = '';
    setOpen(false);
    setActive(0);
    // Keep the caret in the box so several products can be added in a row.
    inputRef.current?.focus();
  }

  function handleKeyDown(e) {
    if (!open || !suggestions.length) {
      if (e.key === 'ArrowDown') openSearch();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(i => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(i => (i - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const picked = suggestions[active] || suggestions[0];
      if (picked) pick(picked);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div style={{ position: 'relative' }}>
      <div className="search-wrapper">
        <Search size={18} />
        <input
          ref={inputRef}
          type="text"
          className="search-input"
          value={query}
          onChange={e => handleChange(e.target.value)}
          onFocus={openSearch}
          onKeyDown={handleKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 200)}
          placeholder={placeholder}
        />
      </div>
      {open && (
        <div className="autocomplete-dropdown">
          {!query.trim() && (
            <div style={{
              padding: '6px 14px', fontSize: '11px', fontWeight: 700,
              color: 'var(--color-gray-400)', background: 'var(--color-gray-50)',
            }}>
              สินค้าล่าสุด — พิมพ์เพื่อค้นหา
            </div>
          )}
          {suggestions.map((p, i) => {
            const out = p.stock != null && p.stock <= 0;
            const low = p.stock != null && p.stock > 0 && p.stock <= lowStockThreshold;
            return (
              <div
                key={p.id}
                className="autocomplete-item"
                onMouseEnter={() => setActive(i)}
                onMouseDown={() => pick(p)}
                style={i === active ? { background: 'var(--color-primary-50)' } : undefined}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div className="autocomplete-item-name" style={{ flex: 1 }}>{p.name}</div>
                  {p.stock != null && (
                    <span className={`badge ${out ? 'badge-danger' : low ? 'badge-warning' : 'badge-success'}`}>
                      {out ? 'สต็อคหมด' : `คงเหลือ ${formatNumber(p.stock, 0)}${p.unit ? ` ${p.unit}` : ''}`}
                    </span>
                  )}
                </div>
                <div className="autocomplete-item-detail">
                  {p.code && `${p.code} · `}
                  {p.barcode && `${p.barcode} · `}
                  ฿{formatNumber(p.price || 0)}
                  {p.category && ` · ${p.category}`}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

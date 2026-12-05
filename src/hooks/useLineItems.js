import { useCallback, useState } from 'react';
import { generateId } from '../utils/helpers';
import { calcLineTotal, isBlankItem, toNumber } from '../utils/invoiceCalc';

export function newLineItem(overrides = {}) {
  return { id: generateId(), description: '', quantity: 1, unitPrice: 0, discount: 0, total: 0, unit: '', ...overrides };
}

// Shape a saved document row for the editor (old records may lack fields).
export function toEditableItem(item = {}) {
  const row = {
    id: item.id ?? generateId(),
    description: item.description || '',
    quantity: item.quantity || 1,
    unitPrice: item.unitPrice || 0,
    discount: item.discount || 0,
    unit: item.unit || '',
    productId: item.productId,
  };
  return { ...row, total: calcLineTotal(row) };
}

export function updateItemField(items, id, field, value) {
  return items.map(item => {
    if (item.id !== id) return item;
    const updated = { ...item, [field]: value };
    if (field === 'quantity' || field === 'unitPrice' || field === 'discount') {
      updated.total = calcLineTotal(updated);
    }
    return updated;
  });
}

// Scanning/picking the same product again bumps its quantity (POS style)
// instead of adding a duplicate row. Untouched blank rows are replaced.
export function addProductItem(items, product) {
  const existing = items.find(i => i.productId != null && i.productId === product.id);
  if (existing) {
    return items.map(i => {
      if (i !== existing) return i;
      const next = { ...i, quantity: toNumber(i.quantity) + 1 };
      return { ...next, total: calcLineTotal(next) };
    });
  }
  const row = newLineItem({
    description: product.name + (product.description ? ` - ${product.description}` : ''),
    unitPrice: product.price || 0,
    productId: product.id,
    unit: product.unit || '',
  });
  return [...items.filter(i => !isBlankItem(i)), { ...row, total: calcLineTotal(row) }];
}

// Line-item state shared by "create invoice" and "quotation". Every update
// is functional, so quick clicks/typing never act on a stale list.
export function useLineItems(initial) {
  const [items, setItems] = useState(() => (initial?.length ? initial.map(toEditableItem) : [newLineItem()]));

  const addItem = useCallback(() => setItems(prev => [...prev, newLineItem()]), []);
  const updateItem = useCallback((id, field, value) => setItems(prev => updateItemField(prev, id, field, value)), []);
  const removeItem = useCallback(id => setItems(prev => (prev.length <= 1 ? prev : prev.filter(i => i.id !== id))), []);
  const addProduct = useCallback(product => setItems(prev => addProductItem(prev, product)), []);
  const resetItems = useCallback(list => setItems(list?.length ? list.map(toEditableItem) : [newLineItem()]), []);

  return { items, setItems, addItem, updateItem, removeItem, addProduct, resetItems };
}

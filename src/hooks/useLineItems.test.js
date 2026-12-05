import { describe, it, expect } from 'vitest';
import { newLineItem, toEditableItem, updateItemField, addProductItem } from './useLineItems';

describe('newLineItem', () => {
  it('แถวว่างพร้อม id ไม่ซ้ำกัน', () => {
    const a = newLineItem();
    const b = newLineItem();
    expect(a).toMatchObject({ description: '', quantity: 1, unitPrice: 0, discount: 0, total: 0, unit: '' });
    expect(a.id).not.toBe(b.id);
  });
});

describe('toEditableItem — เปิดเอกสารเก่ามาแก้ไข', () => {
  it('หน่วยและ productId ไม่หาย และคำนวณยอดแถวใหม่แบบปัดสตางค์', () => {
    const row = toEditableItem({
      id: 7, description: 'ท่อ PVC', quantity: 3, unitPrice: 0.1, discount: 0,
      unit: 'เส้น', productId: 9, total: 0.30000000000000004,
    });
    expect(row).toMatchObject({ id: 7, unit: 'เส้น', productId: 9, total: 0.3 });
  });

  it('เติมค่าที่ขาดของเอกสารรุ่นเก่า', () => {
    const row = toEditableItem({ description: 'งานบริการ' });
    expect(row.id).toBeTruthy();
    expect(row).toMatchObject({ quantity: 1, unitPrice: 0, discount: 0, unit: '', total: 0 });
  });
});

describe('updateItemField', () => {
  const items = [
    { id: 'a', description: 'A', quantity: 2, unitPrice: 100, discount: 0, total: 200 },
    { id: 'b', description: 'B', quantity: 1, unitPrice: 50, discount: 0, total: 50 },
  ];

  it('คำนวณยอดแถวใหม่เมื่อแก้จำนวน/ราคา/ส่วนลด', () => {
    expect(updateItemField(items, 'a', 'quantity', '3')[0].total).toBe(300);
    expect(updateItemField(items, 'a', 'unitPrice', '19.99')[0].total).toBe(39.98);
    expect(updateItemField(items, 'a', 'discount', '0.5')[0].total).toBe(199.5);
  });

  it('แก้ชื่อ/หน่วยไม่เปลี่ยนยอด และไม่แตะแถวอื่น', () => {
    const next = updateItemField(items, 'b', 'unit', 'ชิ้น');
    expect(next[1]).toMatchObject({ unit: 'ชิ้น', total: 50 });
    expect(next[0]).toBe(items[0]);
    expect(next).not.toBe(items);
  });
});

describe('addProductItem — สแกน/เลือกสินค้า', () => {
  const product = { id: 5, name: 'ปูนซีเมนต์', description: '50 กก.', price: 150, unit: 'ถุง' };

  it('แทนแถวว่างที่ยังไม่ได้กรอก', () => {
    const next = addProductItem([newLineItem()], product);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ description: 'ปูนซีเมนต์ - 50 กก.', unitPrice: 150, unit: 'ถุง', productId: 5, quantity: 1, total: 150 });
  });

  it('เลือกสินค้าเดิมซ้ำ → เพิ่มจำนวนแทนการเพิ่มแถว', () => {
    const once = addProductItem([newLineItem()], product);
    const twice = addProductItem(once, product);
    expect(twice).toHaveLength(1);
    expect(twice[0]).toMatchObject({ quantity: 2, total: 300 });
  });

  it('ไม่ลบแถวที่มียอดเงินแต่ยังไม่มีชื่อ (จะถูกเตือนตอนบันทึก)', () => {
    const unnamed = { ...newLineItem(), unitPrice: 80, total: 80 };
    const next = addProductItem([unnamed], product);
    expect(next).toHaveLength(2);
    expect(next[0]).toBe(unnamed);
  });

  it('แถวที่พิมพ์เอง (ไม่มี productId) ไม่ถูกรวมกับสินค้า', () => {
    const manual = { ...newLineItem(), description: 'ค่าแรง', unitPrice: 300, total: 300 };
    const next = addProductItem([manual], product);
    expect(next).toHaveLength(2);
    expect(next[0]).toBe(manual);
  });
});

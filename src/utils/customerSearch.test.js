import { describe, it, expect } from 'vitest';
import { matchCustomers } from './customerSearch';

const customers = [
  { id: 1, name: 'สมชาย ใจดี', shopName: 'ร้านสมชายวัสดุ', phone: '0812345678' },
  { id: 2, name: 'Somsri Co., Ltd.', phone: '021112222' },
  { id: 3, name: 'คุณมานี', shopName: null, phone: undefined },
  { id: 4, name: 99999 },
];

describe('matchCustomers — ค้นหาลูกค้า', () => {
  it('ค้นจากชื่อ ชื่อร้าน หรือเบอร์โทร (ไม่สนตัวพิมพ์เล็ก/ใหญ่)', () => {
    expect(matchCustomers(customers, 'สมชาย').map(c => c.id)).toEqual([1]);
    expect(matchCustomers(customers, 'วัสดุ').map(c => c.id)).toEqual([1]);
    expect(matchCustomers(customers, '0211').map(c => c.id)).toEqual([2]);
    expect(matchCustomers(customers, 'SOMSRI').map(c => c.id)).toEqual([2]);
  });

  it('ช่องว่าง/ค่าที่ไม่ใช่ข้อความไม่ทำให้พัง', () => {
    expect(matchCustomers(customers, '   ')).toEqual([]);
    expect(matchCustomers(customers, '999').map(c => c.id)).toEqual([4]);
    expect(matchCustomers(null, 'a')).toEqual([]);
  });

  it('จำกัดจำนวนผลลัพธ์', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: i, name: `ลูกค้า ${i}` }));
    expect(matchCustomers(many, 'ลูกค้า')).toHaveLength(10);
    expect(matchCustomers(many, 'ลูกค้า', 3)).toHaveLength(3);
  });
});

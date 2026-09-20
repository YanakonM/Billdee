import { describe, expect, it } from 'vitest';
import { formatBillingMonth, getInvoiceMonthKey, summarizeInvoicesByMonth } from './monthlySummary.js';

describe('summarizeInvoicesByMonth — สรุปตัดรอบรายเดือน', () => {
  it('รวมตามเดือน แยกยอดรับชำระ/ค้างรับ และไม่รวมเอกสารยกเลิก', () => {
    const result = summarizeInvoicesByMonth([
      { date: '2026-08-01', status: 'paid', grandTotal: 100 },
      { date: '2026-08-10', status: 'unpaid', grandTotal: 250, netPayable: 200 },
      { date: '2026-08-11', status: 'cancelled', grandTotal: 999 },
      { date: '2026-07-31', status: 'paid', grandTotal: 50 },
    ]);

    expect(result).toEqual([
      { monthKey: '2026-08', invoiceCount: 2, documentTotal: 350, paidTotal: 100, outstandingTotal: 200 },
      { monthKey: '2026-07', invoiceCount: 1, documentTotal: 50, paidTotal: 50, outstandingTotal: 0 },
    ]);
  });

  it('ยอมรับเฉพาะวันที่ใบเสร็จแบบ ISO ที่อยู่ในเดือนจริง', () => {
    expect(getInvoiceMonthKey('2026-02-28')).toBe('2026-02');
    expect(getInvoiceMonthKey('2026-02-30')).toBeNull();
    expect(getInvoiceMonthKey('2026-13-01')).toBeNull();
    expect(getInvoiceMonthKey('not-a-date')).toBeNull();
  });

  it('แสดงชื่อเดือนเป็น พ.ศ.', () => {
    expect(formatBillingMonth('2026-08')).toBe('สิงหาคม 2569');
  });
});

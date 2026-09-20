const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

function amountOf(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

// Invoice dates are stored as YYYY-MM-DD.  Do not parse them as UTC here:
// the billing period is the date printed on the receipt, not the viewer's
// timezone.
export function getInvoiceMonthKey(date) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(\d{2})$/.exec(String(date || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) return null;
  return `${match[1]}-${match[2]}`;
}

export function formatBillingMonth(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return '';
  const month = Number(match[2]);
  if (month < 1 || month > 12) return '';
  return `${THAI_MONTHS[month - 1]} ${Number(match[1]) + 543}`;
}

// A monthly close is a calendar-period summary.  Cancelled documents stay in
// the audit trail but never affect the closed total or receivables.
export function summarizeInvoicesByMonth(invoices = []) {
  const summaries = new Map();

  invoices.forEach((invoice) => {
    if (invoice?.status === 'cancelled') return;
    const monthKey = getInvoiceMonthKey(invoice?.date);
    if (!monthKey) return;

    const current = summaries.get(monthKey) || {
      monthKey,
      invoiceCount: 0,
      documentTotal: 0,
      paidTotal: 0,
      outstandingTotal: 0,
    };
    const documentTotal = amountOf(invoice.grandTotal);
    current.invoiceCount += 1;
    current.documentTotal += documentTotal;
    if (invoice.status === 'paid') {
      current.paidTotal += documentTotal;
    } else {
      // When withholding tax is used, this is the amount that remains to be
      // collected; older receipts without it retain their grand total.
      current.outstandingTotal += amountOf(invoice.netPayable ?? documentTotal);
    }
    summaries.set(monthKey, current);
  });

  return [...summaries.values()].sort((a, b) => b.monthKey.localeCompare(a.monthKey));
}

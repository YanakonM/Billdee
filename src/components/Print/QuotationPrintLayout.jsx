import { formatNumber, formatDateThai } from '../../utils/helpers';
import { invoiceHasDiscount, paginateInvoiceItems } from '../../utils/print';
import { getPrintTheme } from './printTheme';
import {
  PrintPage, DocHeader, PartyBlock, ItemsTable, Continued,
  SummaryBlock, Notes, PromptPayBox, Signatures, Joined, bankAccountParts,
} from './PrintParts';

// Quotation (ใบเสนอราคา) — same family look as the invoice: company
// letterhead, customer block, paginated item table, totals, bank details and a
// PromptPay QR *without* a fixed amount (the customer decides when/how much
// to pay, e.g. a deposit, after accepting the quote).
export default function QuotationPrintLayout({ data, paperSize = 'A4', fontPx, autoPaginate = false }) {
  const {
    quotationNumber, date, validUntil, customer, items = [],
    subtotal, billDiscount = 0, grandTotal, notes, preparedBy,
  } = data;
  const company = data.company || {};
  const bank = data.bank || {};
  const theme = getPrintTheme(paperSize, fontPx);
  const showDiscount = invoiceHasDiscount(items);
  const pages = autoPaginate ? [items] : paginateInvoiceItems(items, paperSize, { ...data, paymentMethod: bank.promptPayId ? 'transfer' : '', bank }, { fontPx });
  const hasBank = !!(bank.bankName || bank.promptPayId);

  const rows = [
    { label: 'ราคารวมสินค้า (บาท)', value: formatNumber(subtotal) },
    billDiscount > 0 && { label: 'ส่วนลด', value: `-${formatNumber(billDiscount)}` },
    { label: 'จำนวนเงินรวมทั้งสิ้น', value: formatNumber(grandTotal), total: true },
  ];

  let offset = 0;
  return (
    <>
      {pages.map((pageItems, pageIndex) => {
        const itemOffset = offset;
        offset += pageItems.length;
        const isLast = pageIndex === pages.length - 1;
        return (
          <PrintPage key={`quotation-page-${pageIndex}`} theme={theme} index={pageIndex} autoPaginate={autoPaginate}>
            <DocHeader
              theme={theme}
              title="ใบเสนอราคา"
              company={company}
              meta={[
                { label: 'เลขที่:', value: quotationNumber, mono: true },
                { label: 'วันที่:', value: formatDateThai(date) },
                { label: 'ใช้ได้ถึง:', value: validUntil ? formatDateThai(validUntil) : '' },
                { label: 'ผู้จัดทำ:', value: preparedBy },
              ]}
              pageLabel={autoPaginate || pages.length > 1 ? `หน้า ${pageIndex + 1}/${pages.length}` : null}
            />
            <PartyBlock theme={theme} label="เสนอราคาแก่:" party={customer || {}} />
            <ItemsTable theme={theme} items={pageItems} offset={itemOffset} showDiscount={showDiscount} />

            {(!isLast || autoPaginate) && <Continued theme={theme} nextPage={pageIndex + 2} />}

            {isLast && (
              <div data-print-footer="">
                <SummaryBlock
                  theme={theme}
                  rows={rows}
                  words={grandTotal}
                  qr={bank.promptPayId ? <PromptPayBox theme={theme} promptPayId={bank.promptPayId} amount={0} /> : null}
                >
                  <Notes theme={theme} label="หมายเหตุ / เงื่อนไข:" text={notes} />
                  {hasBank && (
                    <div data-print-section="payment" style={{ fontSize: theme.payFont, overflowWrap: 'anywhere' }}>
                      <strong>ชำระเงินได้ที่:</strong>{' '}
                      <Joined parts={[...bankAccountParts(bank), bank.promptPayId && `พร้อมเพย์ ${bank.promptPayId}`]} />
                    </div>
                  )}
                </SummaryBlock>
                <Signatures theme={theme} labels={['ผู้เสนอราคา', 'ผู้อนุมัติ / ลูกค้า']} />
              </div>
            )}
          </PrintPage>
        );
      })}
    </>
  );
}

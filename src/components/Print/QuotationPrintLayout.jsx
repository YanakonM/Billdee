import { formatNumber, formatDateThai } from '../../utils/helpers';
import { invoiceHasDiscount, paginateInvoiceItems } from '../../utils/print';
import { getPrintTheme } from './printTheme';
import {
  PrintPage, DocHeader, PartyAndMeta, SellerPanel, ItemsTable, Continued,
  SummaryBlock, PromptPayBox, PaymentRow, Signatures,
} from './PrintParts';

// Quotation (ใบเสนอราคา) — same family look as the invoice: full company
// header, customer block, paginated item table, totals, bank details and a
// PromptPay QR *without* a fixed amount (the customer decides when/how much
// to pay, e.g. a deposit, after accepting the quote).
export default function QuotationPrintLayout({ data, paperSize = 'A4', autoPaginate = false }) {
  const {
    quotationNumber, date, validUntil, customer, items = [],
    subtotal, billDiscount = 0, grandTotal, notes, preparedBy,
  } = data;
  const company = data.company || {};
  const bank = data.bank || {};
  const theme = getPrintTheme(paperSize);
  const showDiscount = invoiceHasDiscount(items);
  const pages = autoPaginate ? [items] : paginateInvoiceItems(items, paperSize, { ...data, paymentMethod: bank.promptPayId ? 'transfer' : '', bank });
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
            <DocHeader theme={theme} title="ใบเสนอราคา" titleEn="Quotation" company={company} />
            <PartyAndMeta
              theme={theme}
              label="เสนอราคาแก่:"
              party={customer || {}}
              meta={[
                { label: 'เลขที่:', value: quotationNumber, mono: true },
                { label: 'วันที่:', value: formatDateThai(date) },
                { label: 'ใช้ได้ถึง:', value: formatDateThai(validUntil) },
              ]}
              pageLabel={autoPaginate || pages.length > 1 ? `หน้า ${pageIndex + 1}/${pages.length}` : null}
            />
            <SellerPanel theme={theme} company={company} preparedBy={preparedBy} />
            <ItemsTable theme={theme} items={pageItems} offset={itemOffset} showDiscount={showDiscount} />

            {(!isLast || autoPaginate) && <Continued theme={theme} nextPage={pageIndex + 2} />}

            {isLast && (
              <div data-print-footer="">
                <SummaryBlock theme={theme} notes={notes} notesLabel="หมายเหตุ / เงื่อนไข:" rows={rows} words={grandTotal} />
                {validUntil && (
                  <div style={{ fontSize: theme.small, color: theme.muted, marginTop: '4px' }}>
                    ใบเสนอราคานี้มีผลถึงวันที่ {formatDateThai(validUntil)}
                  </div>
                )}
                {hasBank && (
                  <PaymentRow theme={theme}>
                    <div data-print-section="payment" style={{ flex: '1 1 0', fontSize: theme.small, overflowWrap: 'anywhere' }}>
                      <div style={{ fontWeight: 700, marginBottom: '4px' }}>ช่องทางการชำระเงิน (เมื่อยืนยันการสั่งซื้อ):</div>
                      {bank.bankName && (
                        <>
                          <div>- ชื่อบัญชี: {bank.accountName}</div>
                          <div>- ธนาคาร {bank.bankName} เลขที่บัญชี {bank.accountNumber}</div>
                        </>
                      )}
                      {bank.promptPayId && <div>- พร้อมเพย์: {bank.promptPayId}</div>}
                    </div>
                    {bank.promptPayId && <PromptPayBox theme={theme} promptPayId={bank.promptPayId} amount={0} />}
                  </PaymentRow>
                )}
                <Signatures theme={theme} labels={['ผู้เสนอราคา', 'ผู้อนุมัติ / ลูกค้า']} />
              </div>
            )}
          </PrintPage>
        );
      })}
    </>
  );
}

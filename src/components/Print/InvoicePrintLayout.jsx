import { formatNumber, formatDateThai } from '../../utils/helpers';
import { invoiceHasDiscount, paginateInvoiceItems } from '../../utils/print';
import { getPrintTheme } from './printTheme';
import {
  PrintPage, DocHeader, PartyAndMeta, SellerPanel, ItemsTable, Continued,
  SummaryBlock, PaymentInfo, PromptPayBox, PaymentRow, Signatures,
} from './PrintParts';

export const DOC_TITLES = {
  tax_invoice: ['ใบกำกับภาษี', 'Tax Invoice'],
  delivery: ['ใบส่งของ', 'Delivery Note'],
  cash_bill: ['บิลเงินสด', 'Cash Bill'],
  receipt: ['ใบเสร็จรับเงิน', 'Receipt'],
};

export function docTitles(docType) {
  return DOC_TITLES[docType] || DOC_TITLES.receipt;
}

// Invoice print layout shared by "create invoice", "invoice history" and the
// PDF export. Header + customer info repeat on every page, totals/payment/
// signatures appear only on the last page.
//
// On screen (preview) rows are split by *estimated* height. For printing,
// pass `autoPaginate`: everything is rendered as one long sheet and
// autoPaginatePrintPages() splits it using the real measured heights inside
// the print document, so a page can never overflow its sheet.
export default function InvoicePrintLayout({
  data, paperSize = 'A4', copy = false, cancelled = false, autoPaginate = false,
}) {
  const {
    invoiceNumber, invoiceDate, docType,
    customer, items = [], subtotal, billDiscount,
    vatRate, vatIncluded, preVatAmount, vatAmount, grandTotal,
    whtEnabled, whtRate, whtAmount, netPayable,
    preparedBy, paymentMethod, cashReceived, changeDue, notes,
  } = data;
  const company = data.company || {};
  const bank = data.bank || {};
  const theme = getPrintTheme(paperSize);
  const [docTitle, docTitleEn] = docTitles(docType);
  const payAmount = whtEnabled ? netPayable : grandTotal;
  const showDiscount = invoiceHasDiscount(items);
  const pages = autoPaginate ? [items] : paginateInvoiceItems(items, paperSize, data);
  const isTax = docType === 'tax_invoice';

  const rows = [
    { label: 'ราคารวมสินค้า (บาท)', value: formatNumber(subtotal) },
    billDiscount > 0 && { label: 'ส่วนลดท้ายบิล', value: `-${formatNumber(billDiscount)}` },
    isTax && vatIncluded && { label: 'มูลค่าสินค้าก่อน VAT', value: formatNumber(preVatAmount) },
    isTax && { label: `ภาษีมูลค่าเพิ่ม ${vatRate}%${vatIncluded ? ' (รวมในราคา)' : ''}`, value: formatNumber(vatAmount) },
    { label: 'จำนวนเงินรวมทั้งสิ้น', value: formatNumber(grandTotal), total: true },
    whtEnabled && { label: `หัก ณ ที่จ่าย ${whtRate}%`, value: `-${formatNumber(whtAmount)}` },
    whtEnabled && { label: 'ยอดชำระสุทธิ', value: formatNumber(netPayable), total: true },
  ];

  let offset = 0;
  return (
    <>
      {pages.map((pageItems, pageIndex) => {
        const itemOffset = offset;
        offset += pageItems.length;
        const isLast = pageIndex === pages.length - 1;
        return (
          <PrintPage key={`invoice-page-${pageIndex}`} theme={theme} index={pageIndex} autoPaginate={autoPaginate}>
            <DocHeader
              theme={theme}
              title={docTitle}
              titleEn={docTitleEn}
              subtitle={isTax ? (copy ? 'สำเนา (Copy)' : 'ต้นฉบับ (Original)') : ''}
              cancelled={cancelled}
              company={company}
            />
            <PartyAndMeta
              theme={theme}
              party={customer || {}}
              meta={[
                { label: 'เลขที่:', value: invoiceNumber, mono: true },
                { label: 'วันที่:', value: formatDateThai(invoiceDate) },
              ]}
              pageLabel={autoPaginate || pages.length > 1 ? `หน้า ${pageIndex + 1}/${pages.length}` : null}
            />
            <SellerPanel theme={theme} company={company} preparedBy={preparedBy} />
            <ItemsTable theme={theme} items={pageItems} offset={itemOffset} showDiscount={showDiscount} />

            {(!isLast || autoPaginate) && <Continued theme={theme} nextPage={pageIndex + 2} />}

            {isLast && (
              <div data-print-footer="">
                <SummaryBlock theme={theme} notes={notes} rows={rows} words={payAmount} />
                <PaymentRow theme={theme}>
                  <PaymentInfo theme={theme} paymentMethod={paymentMethod} bank={bank} cashReceived={cashReceived} changeDue={changeDue} />
                  {paymentMethod === 'transfer' && bank.promptPayId && (
                    <PromptPayBox theme={theme} promptPayId={bank.promptPayId} amount={payAmount} />
                  )}
                </PaymentRow>
                <Signatures theme={theme} labels={['ผู้รับสินค้า', 'รับชำระเงิน']} />
              </div>
            )}
          </PrintPage>
        );
      })}
    </>
  );
}

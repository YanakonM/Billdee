import { formatNumber, formatDateThai } from '../../utils/helpers';
import { invoiceHasDiscount, paginateInvoiceItems } from '../../utils/print';
import { getPrintTheme } from './printTheme';
import {
  PrintPage, DocHeader, PartyBlock, ItemsTable, Continued,
  SummaryBlock, Notes, PaymentInfo, PromptPayBox, Signatures,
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
// PDF export. Header (company + document number) and customer repeat on
// every page, totals/payment/signatures appear only on the last page.
//
// On screen (preview) rows are split by *estimated* height. For printing,
// pass `autoPaginate`: everything is rendered as one long sheet and
// autoPaginatePrintPages() splits it using the real measured heights inside
// the print document, so a page can never overflow its sheet.
export default function InvoicePrintLayout({
  data, paperSize = 'A4', fontPx, copy = false, cancelled = false, autoPaginate = false,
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
  const theme = getPrintTheme(paperSize, fontPx);
  const [docTitle] = docTitles(docType);
  const payAmount = whtEnabled ? netPayable : grandTotal;
  const showDiscount = invoiceHasDiscount(items);
  const pages = autoPaginate ? [items] : paginateInvoiceItems(items, paperSize, data, { fontPx });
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
              subtitle={isTax ? (copy ? 'สำเนา' : 'ต้นฉบับ') : ''}
              cancelled={cancelled}
              company={company}
              meta={[
                { label: 'เลขที่:', value: invoiceNumber, mono: true },
                { label: 'วันที่:', value: formatDateThai(invoiceDate) },
                { label: 'ผู้จัดทำ:', value: preparedBy },
              ]}
              pageLabel={autoPaginate || pages.length > 1 ? `หน้า ${pageIndex + 1}/${pages.length}` : null}
            />
            <PartyBlock theme={theme} party={customer || {}} />
            <ItemsTable theme={theme} items={pageItems} offset={itemOffset} showDiscount={showDiscount} />

            {(!isLast || autoPaginate) && <Continued theme={theme} nextPage={pageIndex + 2} />}

            {isLast && (
              <div data-print-footer="">
                <SummaryBlock
                  theme={theme}
                  rows={rows}
                  words={payAmount}
                  qr={paymentMethod === 'transfer' && bank.promptPayId
                    ? <PromptPayBox theme={theme} promptPayId={bank.promptPayId} amount={payAmount} />
                    : null}
                >
                  <Notes theme={theme} text={notes} />
                  <PaymentInfo theme={theme} paymentMethod={paymentMethod} bank={bank} cashReceived={cashReceived} changeDue={changeDue} />
                </SummaryBlock>
                <Signatures theme={theme} labels={['ผู้รับสินค้า', 'รับชำระเงิน']} />
              </div>
            )}
          </PrintPage>
        );
      })}
    </>
  );
}

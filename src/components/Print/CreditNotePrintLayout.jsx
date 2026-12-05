import { formatNumber, formatDateThai, bahtText } from '../../utils/helpers';
import { getPrintTheme, wrap } from './printTheme';
import { PrintPage, DocHeader, PartyAndMeta, SellerPanel, Signatures } from './PrintParts';

// Credit note (ใบลดหนี้) / debit note (ใบเพิ่มหนี้). Shows what Thai
// Revenue Code s.86/9–86/10 asks for: both parties, the referenced document,
// the original amount, the corrected amount, the difference and its VAT, and
// the reason.
export default function CreditNotePrintLayout({ data, paperSize = 'A4' }) {
  const {
    type, noteNumber, date, refInvoiceNumber, refInvoiceDate, customer,
    reason, originalAmount = 0, priorAdjustment = 0, amountBefore,
    adjustAmount = 0, adjustVatRate = 0, adjustVatAmount = 0, adjustExVat,
    newAmount = 0, preparedBy,
  } = data;
  const company = data.company || {};
  const theme = getPrintTheme(paperSize);
  const isCredit = type !== 'debit';
  const sign = isCredit ? '-' : '+';
  const verb = isCredit ? 'ลด' : 'เพิ่ม';
  const td = { ...theme.td, padding: theme.tight ? '4px 6px' : '7px 10px' };
  const amountCell = { ...td, textAlign: 'right', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap', width: '32%' };
  const strongRow = { fontWeight: 700 };
  const before = amountBefore ?? (originalAmount + priorAdjustment);

  const rows = [
    { label: `มูลค่าตามเอกสารเดิม (เลขที่ ${refInvoiceNumber || '-'})`, value: formatNumber(originalAmount) },
    priorAdjustment !== 0 && { label: 'ปรับปรุงจากใบลดหนี้/ใบเพิ่มหนี้ก่อนหน้า', value: `${priorAdjustment > 0 ? '+' : '-'}${formatNumber(Math.abs(priorAdjustment))}` },
    priorAdjustment !== 0 && { label: 'มูลค่าก่อนปรับครั้งนี้', value: formatNumber(before) },
    adjustVatRate > 0 && { label: `มูลค่าที่${verb} (ก่อนภาษีมูลค่าเพิ่ม)`, value: `${sign}${formatNumber(adjustExVat ?? (adjustAmount - adjustVatAmount))}` },
    adjustVatRate > 0 && { label: `ภาษีมูลค่าเพิ่ม ${adjustVatRate}% ของผลต่าง`, value: `${sign}${formatNumber(adjustVatAmount)}` },
    { label: isCredit ? 'รวมลดหนี้' : 'รวมเพิ่มหนี้', value: `${sign}${formatNumber(adjustAmount)}`, strong: true },
  ].filter(Boolean);

  return (
    <PrintPage theme={theme}>
      <DocHeader
        theme={theme}
        title={isCredit ? 'ใบลดหนี้' : 'ใบเพิ่มหนี้'}
        titleEn={isCredit ? 'Credit Note' : 'Debit Note'}
        company={company}
      />
      <PartyAndMeta
        theme={theme}
        party={customer || {}}
        meta={[
          { label: 'เลขที่:', value: noteNumber, mono: true },
          { label: 'วันที่:', value: formatDateThai(date) },
          { label: 'อ้างอิงเอกสารเลขที่:', value: refInvoiceNumber, mono: true },
          { label: 'ลงวันที่:', value: formatDateThai(refInvoiceDate) },
        ]}
      />
      <SellerPanel theme={theme} company={company} preparedBy={preparedBy} />

      <div data-print-section="reason" style={{ margin: `${theme.sectionGap} 0`, padding: theme.tight ? '6px 8px' : '10px 12px', border: `1px solid ${theme.borderLight}`, ...wrap }}>
        <div style={{ fontWeight: 700, marginBottom: '4px' }}>เหตุผลที่{verb}หนี้:</div>
        <div style={{ whiteSpace: 'pre-wrap' }}>{reason || '-'}</div>
      </div>

      <table data-print-section="amounts" style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', margin: `${theme.sectionGap} 0` }}>
        <thead>
          <tr>
            <th style={{ ...theme.th, textAlign: 'left' }}>รายการ</th>
            <th style={{ ...theme.th, width: '32%' }}>จำนวนเงิน (บาท)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.label} style={r.strong ? strongRow : undefined}>
              <td style={td}>{r.label}</td>
              <td style={amountCell}>{r.value}</td>
            </tr>
          ))}
          <tr style={{ fontWeight: 800 }}>
            <td style={{ ...td, borderTop: `2px solid ${theme.borderStrong}` }}>มูลค่าที่ถูกต้อง (ยอดสุทธิหลังปรับ)</td>
            <td style={{ ...amountCell, borderTop: `2px solid ${theme.borderStrong}`, fontSize: theme.totalFont }}>{formatNumber(newAmount)}</td>
          </tr>
        </tbody>
      </table>
      <div style={{ fontSize: theme.small, color: theme.muted, textAlign: 'right', ...wrap }}>
        ({isCredit ? 'ลดหนี้' : 'เพิ่มหนี้'}รวม {bahtText(adjustAmount)})
      </div>

      <Signatures theme={theme} labels={['ผู้ออกเอกสาร', 'ผู้อนุมัติ', 'ผู้รับเอกสาร']} />
    </PrintPage>
  );
}

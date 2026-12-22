import { formatNumber, formatDateThai, bahtText } from '../../utils/helpers';
import { getPrintTheme, wrap } from './printTheme';
import { PrintPage, DocHeader, PartyBlock, Signatures } from './PrintParts';

// Credit note (ใบลดหนี้) / debit note (ใบเพิ่มหนี้). Shows what Thai
// Revenue Code s.86/9–86/10 asks for: both parties, the referenced document,
// the original amount, the corrected amount, the difference and its VAT, and
// the reason.
export default function CreditNotePrintLayout({ data, paperSize = 'A4', fontPx }) {
  const {
    type, noteNumber, date, refInvoiceNumber, refInvoiceDate, customer,
    reason, originalAmount = 0, priorAdjustment = 0, amountBefore,
    adjustAmount = 0, adjustVatRate = 0, adjustVatAmount = 0, adjustExVat,
    newAmount = 0, preparedBy,
  } = data;
  const company = data.company || {};
  const theme = getPrintTheme(paperSize, fontPx);
  const isCredit = type !== 'debit';
  const sign = isCredit ? '-' : '+';
  const verb = isCredit ? 'ลด' : 'เพิ่ม';
  const td = { ...theme.td, padding: theme.tight ? `${theme.px(3)} ${theme.px(6)}` : `${theme.px(6)} ${theme.px(10)}` };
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
        company={company}
        meta={[
          { label: 'เลขที่:', value: noteNumber, mono: true },
          { label: 'วันที่:', value: formatDateThai(date) },
          { label: 'อ้างอิงเอกสารเลขที่:', value: refInvoiceNumber, mono: true },
          { label: 'ลงวันที่:', value: refInvoiceDate ? formatDateThai(refInvoiceDate) : '' },
          { label: 'ผู้จัดทำ:', value: preparedBy },
        ]}
      />
      <PartyBlock theme={theme} party={customer || {}} />

      <div data-print-section="reason" style={{ margin: `${theme.sectionGap} 0`, padding: theme.tight ? `${theme.px(4)} ${theme.px(8)}` : `${theme.px(8)} ${theme.px(12)}`, border: `1px solid ${theme.borderLight}`, whiteSpace: 'pre-wrap', ...wrap }}>
        <strong>เหตุผลที่{verb}หนี้:</strong> {reason || '-'}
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

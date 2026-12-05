import InvoicePrintLayout from './InvoicePrintLayout';
import ThermalReceipt, { THERMAL_RECEIPT_CSS } from './ThermalReceipt';
import { isThermalPaper } from '../../utils/print';

// On-screen preview of an invoice/receipt for the chosen paper: the 58/80mm
// slip for receipt printers, the sheet layout for everything else — so the
// preview always matches what will come out of the printer.
export default function InvoicePreview({ data, paperSize = 'A4', cancelled = false }) {
  if (isThermalPaper(paperSize)) {
    return (
      <div className="print-preview-stack">
        <style>{THERMAL_RECEIPT_CSS}</style>
        <div className="thermal-preview">
          <ThermalReceipt data={data} widthMm={paperSize === '58mm' ? 58 : 80} cancelled={cancelled} />
        </div>
      </div>
    );
  }
  return (
    <div className="print-preview-stack">
      <InvoicePrintLayout data={data} paperSize={paperSize} cancelled={cancelled} />
    </div>
  );
}

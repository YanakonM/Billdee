import { useEffect, useRef, useState } from 'react';
import { AArrowDown, AArrowUp, ZoomIn, ZoomOut } from 'lucide-react';
import PaperSizeSelect from '../Common/PaperSizeSelect';
import {
  PAPER_SIZE_OPTIONS, PRINT_FONT_STEP,
  autoPaginatePrintPages, defaultPrintFontPx, fitPrintPages, isThermalPaper, printFontRange,
} from '../../utils/print';

// Screen-only look of the preview: white sheets with a shadow on a grey desk.
// Printing uses the same document without this style.
const PREVIEW_CSS = `
  @media screen {
    html, body { background: #e5e7eb !important; }
    body { padding: 16px 12px !important; }
    .print-page { background: #fff; margin: 0 auto 16px !important; box-shadow: 0 1px 6px rgba(15, 23, 42, 0.25); }
    [data-receipt-root] { margin: 0 auto !important; background: #fff; box-shadow: 0 1px 6px rgba(15, 23, 42, 0.25); }
  }
`;

const wait = ms => new Promise(res => setTimeout(res, ms));

// Resolves once the written document, its stylesheet and its fonts are in.
async function documentReady(win) {
  const doc = win.document;
  if (doc.readyState !== 'complete') {
    await new Promise(res => win.addEventListener('load', res, { once: true }));
  }
  void doc.body?.offsetHeight; // lay out once so the fonts in use are requested
  await (doc.fonts?.ready || Promise.resolve());
}

// The print document exactly as it will come out of the printer: the same
// HTML is split into sheets by the same code as printing, then shown scaled
// down so a whole sheet fits the frame (`fit="page"`) or so it fills the
// frame's width (`fit="width"`, to read the text). Receipt slips always fill
// the width.
export function PrintPreviewFrame({ html, onLayout, fit = 'page' }) {
  const frameRef = useRef(null);
  const fitRef = useRef(fit);
  const rezoomRef = useRef(null);

  useEffect(() => {
    fitRef.current = fit;
    rezoomRef.current?.();
  }, [fit]);

  useEffect(() => {
    const iframe = frameRef.current;
    if (!iframe || !html) return undefined;
    let cancelled = false;
    let laidOut = false;
    const win = iframe.contentWindow;
    const doc = win.document;
    doc.open();
    doc.write(html);
    doc.close();
    onLayout?.(null);

    // Scale the sheets down for display (they were already split at full
    // size, so this changes nothing on paper).
    const fitWidth = () => {
      const sheet = laidOut && doc.querySelector('.print-page, [data-receipt-root]');
      if (!sheet) return;
      doc.documentElement.style.zoom = '';
      const byWidth = (iframe.clientWidth - 24) / sheet.offsetWidth;
      const byHeight = (iframe.clientHeight - 32) / sheet.offsetHeight;
      const wholeSheet = fitRef.current === 'page' && sheet.classList.contains('print-page');
      const zoom = Math.min(1, wholeSheet ? Math.min(byWidth, byHeight) : byWidth);
      if (zoom > 0 && zoom < 1) doc.documentElement.style.zoom = String(Math.floor(zoom * 1000) / 1000);
    };
    rezoomRef.current = fitWidth;

    (async () => {
      await Promise.race([documentReady(win), wait(3000)]);
      if (cancelled) return;
      try { autoPaginatePrintPages(doc); } catch { /* ignore */ }
      try { fitPrintPages(doc); } catch { /* ignore */ }
      const style = doc.createElement('style');
      style.textContent = PREVIEW_CSS;
      doc.head.appendChild(style);
      laidOut = true;
      fitWidth();
      const pages = Array.from(doc.querySelectorAll('.print-page'));
      onLayout?.({
        sheets: pages.length || (doc.querySelector('[data-receipt-root]') ? 1 : 0),
        firstSheetRows: pages[0]?.querySelectorAll('tbody tr').length || 0,
      });
    })();

    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fitWidth) : null;
    observer?.observe(iframe);
    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [html, onLayout]);

  return <iframe ref={frameRef} className="print-preview-frame" title="ตัวอย่างก่อนพิมพ์" data-print-preview="" />;
}

// Smaller / larger item text, in half-pixel steps within the paper's range,
// plus a way back to the paper's normal size.
export function PrintFontControl({ value, normal, min, max, onChange }) {
  const step = delta => onChange(Math.round((value + delta) / PRINT_FONT_STEP) * PRINT_FONT_STEP);
  return (
    <div className="print-font-control" role="group" aria-label="ขนาดตัวอักษร">
      <span className="print-font-label">ขนาดตัวอักษร</span>
      <button
        type="button"
        className="btn btn-outline btn-sm"
        onClick={() => step(-PRINT_FONT_STEP)}
        disabled={value <= min}
        title="ตัวอักษรเล็กลง"
        aria-label="ตัวอักษรเล็กลง"
      >
        <AArrowDown size={18} />
      </button>
      <output className="print-font-value" aria-live="polite">{value} px</output>
      <button
        type="button"
        className="btn btn-outline btn-sm"
        onClick={() => step(PRINT_FONT_STEP)}
        disabled={value >= max}
        title="ตัวอักษรใหญ่ขึ้น"
        aria-label="ตัวอักษรใหญ่ขึ้น"
      >
        <AArrowUp size={18} />
      </button>
      {value !== normal && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(normal)} title={`กลับเป็นขนาดปกติของกระดาษนี้ (${normal} px)`}>
          ขนาดปกติ
        </button>
      )}
    </div>
  );
}

// Body of every "print / preview" window: paper size, item text size, how
// many sheets it takes, and the sheets themselves. `html` is the document
// that the print button sends to the printer.
export default function PrintPreviewPanel({
  html, paperSize, onPaperSizeChange, paperOptions = PAPER_SIZE_OPTIONS, fontPx, onFontPxChange,
}) {
  const [layout, setLayout] = useState(null);
  const [fit, setFit] = useState('page');
  const thermal = isThermalPaper(paperSize);
  let summary = 'กำลังจัดหน้า…';
  if (layout) {
    summary = thermal ? 'ใบเสร็จย่อ 1 ใบ' : `พิมพ์ ${layout.sheets} แผ่น`;
    if (!thermal && layout.sheets > 1 && layout.firstSheetRows) summary += ` · แผ่นแรก ${layout.firstSheetRows} รายการ`;
  }
  return (
    <div className="print-preview-panel">
      <div className="print-toolbar">
        <PaperSizeSelect value={paperSize} onChange={onPaperSizeChange} options={paperOptions} size="md" />
        {thermal ? (
          <span className="print-toolbar-note">ใบเสร็จย่อใช้ขนาดตัวอักษรคงที่</span>
        ) : (
          <PrintFontControl
            value={fontPx}
            normal={defaultPrintFontPx(paperSize)}
            {...printFontRange(paperSize)}
            onChange={onFontPxChange}
          />
        )}
        <span className="print-sheet-count" data-testid="print-sheet-count">{summary}</span>
        {!thermal && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFit(f => (f === 'page' ? 'width' : 'page'))}>
            {fit === 'page' ? <><ZoomIn size={16} /> ขยายดูตัวหนังสือ</> : <><ZoomOut size={16} /> ดูทั้งแผ่น</>}
          </button>
        )}
      </div>
      <PrintPreviewFrame html={html} onLayout={setLayout} fit={fit} />
    </div>
  );
}

import { autoPaginatePrintPages, fitPrintPages } from './print';

// "Save as PDF" without the print dialog.
//
// The very same HTML document that is sent to the printer is rendered in a
// hidden iframe, split into sheets exactly like printing does, and each
// sheet is rasterised through an SVG <foreignObject> — i.e. the browser
// itself lays out the Thai text with the app's own fonts, so the PDF looks
// exactly like the printout. The sheets are then wrapped into a small PDF
// written by hand below (one JPEG image per page), so no PDF library is
// needed. Text in the PDF is an image (not selectable) — fine for sending
// a bill over LINE/e-mail; for a text PDF use print → "Save as PDF".

const PX_PER_MM = 96 / 25.4;
const PT_PER_MM = 72 / 25.4;
const RENDER_SCALE = 2; // ≈192 dpi
const MAX_CANVAS_PX = 16000;
const JPEG_QUALITY = 0.9;

let fontCssPromise = null;

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// The app's @font-face rules with the font files inlined as data: URLs
// (an SVG image may not load external files). Only the Thai and Latin
// subsets are needed. Cached for the session.
export function embeddedFontCss() {
  if (!fontCssPromise) {
    fontCssPromise = (async () => {
      const base = typeof location !== 'undefined' ? location.href : 'http://localhost/';
      const css = await (await fetch(new URL('/fonts/fonts.css', base))).text();
      const blocks = css.split(/(?=\/\*\s*[a-z-]+\s*\*\/)/)
        .filter(b => /\/\*\s*(thai|latin|latin-ext)\s*\*\//.test(b));
      let out = blocks.length ? blocks.join('\n') : css;
      const urls = [...new Set([...out.matchAll(/url\(([^)]+)\)/g)].map(m => m[1]))];
      const inlined = await Promise.all(urls.map(async raw => {
        const clean = raw.trim().replace(/^['"]|['"]$/g, '');
        const res = await fetch(new URL(clean, base));
        return [raw, await blobToDataUrl(await res.blob())];
      }));
      for (const [raw, dataUrl] of inlined) out = out.split(`url(${raw})`).join(`url(${dataUrl})`);
      return out;
    })().catch(() => {
      fontCssPromise = null; // try again next time; fall back to system fonts now
      return '';
    });
  }
  return fontCssPromise;
}

function waitForAssets(doc, timeoutMs = 4000) {
  const fonts = doc.fonts?.ready || Promise.resolve();
  const images = Array.from(doc.images || []).map(img => (img.complete
    ? Promise.resolve()
    : new Promise(res => { img.onload = img.onerror = res; })));
  return Promise.race([
    Promise.all([fonts, ...images]),
    new Promise(res => setTimeout(res, timeoutMs)),
  ]);
}

// Render the document off-screen and lay it out like the print path does.
async function renderDocument(html) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  Object.assign(iframe.style, {
    position: 'fixed', left: '-10000px', top: '0', width: '1200px', height: '1600px',
    border: '0', opacity: '0', pointerEvents: 'none',
  });
  document.body.appendChild(iframe);
  try {
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    await new Promise(res => (doc.readyState === 'complete' ? res() : iframe.contentWindow.addEventListener('load', res, { once: true })));
    await waitForAssets(doc);
    autoPaginatePrintPages(doc);
    fitPrintPages(doc);
    return { iframe, doc };
  } catch (err) {
    iframe.remove();
    throw err;
  }
}

function paperFromDocument(doc) {
  const meta = doc.querySelector('meta[name="billdee-paper"]')?.getAttribute('content') || '';
  const m = /^([\d.]+)x([\d.]+)$/.exec(meta);
  return m ? { widthMm: parseFloat(m[1]), heightMm: parseFloat(m[2]) } : null;
}

async function rasterize(el, { cssText, width, height, scale, baseStyle = '' }) {
  const xhtml = new XMLSerializer().serializeToString(el);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `<foreignObject x="0" y="0" width="${width}" height="${height}">`
    + `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;background:#fff;overflow:hidden;${baseStyle}">`
    + `<style>${cssText.replace(/<\/style/gi, '<\\/style')}</style>${xhtml}</div></foreignObject></svg>`;
  const img = new Image();
  img.decoding = 'sync';
  const loaded = new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('render failed')); });
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await loaded;
  try { await img.decode(); } catch { /* already decoded */ }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve, reject) => canvas.toBlob(
    b => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', JPEG_QUALITY));
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), pixelWidth: canvas.width, pixelHeight: canvas.height };
}

// ---------------------------------------------------------------------------
// Minimal PDF writer: one full-page JPEG per page.
// ---------------------------------------------------------------------------

function pdfTextString(text) {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) hex += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

function pdfDate(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// pages: [{ jpeg: Uint8Array, pixelWidth, pixelHeight, widthMm, heightMm, imageHeightMm }]
export function buildImagePdf(pages, { title = '' } = {}) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let length = 0;
  const push = data => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const pt = mm => (mm * PT_PER_MM).toFixed(2);

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // binary marker
  const object = (num, body) => {
    offsets[num] = length;
    push(`${num} 0 obj\n${body}\nendobj\n`);
  };

  const pageNums = pages.map((_, i) => 4 + i * 3);
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Kids [${pageNums.map(n => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  object(3, `<< /Title ${pdfTextString(title)} /Producer (Billdee) /Creator (Billdee) /CreationDate (${pdfDate()}) >>`);

  pages.forEach((page, i) => {
    const pageNum = 4 + i * 3;
    const contentNum = pageNum + 1;
    const imageNum = pageNum + 2;
    const w = pt(page.widthMm);
    const h = pt(page.heightMm);
    const imgH = pt(page.imageHeightMm ?? page.heightMm);
    const y = (page.heightMm - (page.imageHeightMm ?? page.heightMm)) * PT_PER_MM;
    object(pageNum, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${imageNum} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${contentNum} 0 R >>`);
    const content = `q ${w} 0 0 ${imgH} 0 ${y.toFixed(2)} cm /Im0 Do Q`;
    object(contentNum, `<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`);
    offsets[imageNum] = length;
    push(`${imageNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`);
    push(page.jpeg);
    push('\nendstream\nendobj\n');
  });

  const count = 4 + pages.length * 3;
  const xrefOffset = length;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) xref += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(xref);
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return new Blob(chunks, { type: 'application/pdf' });
}

// The text styles the print document puts on <body> — there is no <body>
// inside the SVG, so they are copied onto the wrapper.
function bodyTextStyle(doc) {
  const cs = doc.defaultView.getComputedStyle(doc.body);
  return [
    `font-family:${cs.fontFamily.replace(/"/g, "'")}`,
    `font-size:${cs.fontSize}`,
    `font-weight:${cs.fontWeight}`,
    `color:${cs.color}`,
    `line-height:${cs.lineHeight}`,
  ].join(';');
}

// The last PDF made, so pressing "share" again (after a browser asked for a
// fresh tap) or "save" right after "share" doesn't render it twice.
let lastPdf = null;

// HTML print document → PDF Blob.
export async function htmlToPdfBlob(html, { title = '' } = {}) {
  const key = `${title}\u0000${html}`;
  if (lastPdf?.key === key) return lastPdf.blob;
  const fontCss = await embeddedFontCss();
  const { iframe, doc } = await renderDocument(html);
  try {
    const docCss = Array.from(doc.querySelectorAll('style')).map(s => s.textContent).join('\n');
    const cssText = `${fontCss}\n${docCss}`;
    const baseStyle = bodyTextStyle(doc);
    const sheets = Array.from(doc.querySelectorAll('.print-page'));
    const paper = paperFromDocument(doc);
    const targets = sheets.length ? sheets : [doc.querySelector('[data-receipt-root]') || doc.body];
    const pages = [];
    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      const width = Math.ceil(rect.width);
      const height = Math.ceil(rect.height);
      // Browsers cap a canvas at ~16k px per side: a very long receipt is
      // rendered at a lower resolution instead of failing.
      const scale = Math.min(RENDER_SCALE, MAX_CANVAS_PX / Math.max(width, height));
      const image = await rasterize(el, { cssText, width, height, scale, baseStyle });
      // Sheets use the exact paper size; a receipt slip is as wide as the
      // roll and as long as its content.
      const isSheet = sheets.length > 0 && !!paper;
      const widthMm = isSheet ? paper.widthMm : rect.width / PX_PER_MM;
      const imageHeightMm = height * (widthMm / width);
      const heightMm = isSheet ? paper.heightMm : imageHeightMm;
      pages.push({ ...image, widthMm, heightMm, imageHeightMm: Math.min(imageHeightMm, heightMm) });
    }
    const blob = buildImagePdf(pages, { title });
    lastPdf = { key, blob };
    return blob;
  } finally {
    iframe.remove();
  }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Save a document as PDF. Where the browser/desktop app supports it, the
// "save as" dialog opens first (it must open while the click is still
// fresh); otherwise the file is downloaded.
// Returns { status: 'saved' | 'downloaded' | 'cancelled' }.
export async function savePdf({ html, filename, title }) {
  let handle = null;
  if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }],
      });
    } catch (err) {
      if (err?.name === 'AbortError') return { status: 'cancelled' };
      handle = null; // picker not allowed here → plain download
    }
  }
  const blob = await htmlToPdfBlob(html, { title });
  if (handle) {
    try {
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { status: 'saved', blob };
    } catch { /* fall back to a download */ }
  }
  downloadBlob(blob, filename);
  return { status: 'downloaded', blob };
}

export function canSharePdfFiles() {
  try {
    if (typeof navigator === 'undefined' || !navigator.canShare || !navigator.share) return false;
    const probe = new File([new Blob(['%PDF'], { type: 'application/pdf' })], 'test.pdf', { type: 'application/pdf' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

// Share the PDF through the system share sheet (phones, Windows/macOS share).
// Returns { status, blob? }:
//   shared | cancelled | unsupported (no file sharing here)
//   retry   — the browser wanted a fresh tap because making the PDF took a
//             moment; the PDF is cached, so the next tap shares at once
//   failed
export async function sharePdf({ html, filename, title, text }) {
  if (!canSharePdfFiles()) return { status: 'unsupported' };
  const blob = await htmlToPdfBlob(html, { title });
  const file = new File([blob], filename, { type: 'application/pdf' });
  try {
    await navigator.share({ files: [file], title, text });
    return { status: 'shared', blob };
  } catch (err) {
    if (err?.name === 'AbortError') return { status: 'cancelled', blob };
    if (err?.name === 'NotAllowedError') return { status: 'retry', blob };
    return { status: 'failed', blob, error: err };
  }
}

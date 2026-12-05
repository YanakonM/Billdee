import { useCallback, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { savePdf, sharePdf } from '../utils/pdfExport';

// "Save as PDF" and "Share" for any printable document, with one busy flag
// so a double click can't start two exports.
export function useDocumentExport() {
  const { showToast } = useApp();
  const [busy, setBusy] = useState(''); // '' | 'pdf' | 'share'
  const busyRef = useRef(false);

  const run = useCallback(async (kind, fn) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(kind);
    try {
      return await fn();
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  }, []);

  const exportPdf = useCallback(({ html, filename, title }) => run('pdf', async () => {
    try {
      const res = await savePdf({ html, filename, title });
      if (res.status === 'saved') showToast(`บันทึก PDF แล้ว (${filename})`);
      else if (res.status === 'downloaded') showToast(`ดาวน์โหลด PDF แล้ว (${filename})`);
      return res;
    } catch (err) {
      showToast(`สร้าง PDF ไม่สำเร็จ (${err?.message || err}) — ใช้ปุ่ม "พิมพ์" แล้วเลือกเครื่องพิมพ์ "Save as PDF / บันทึกเป็น PDF" แทนได้`, 'error');
      return { status: 'failed', error: err };
    }
  }), [run, showToast]);

  // Share the PDF file where the device supports it (phones, Windows/macOS
  // share sheet); otherwise run `fallback` (e.g. share/copy a text summary).
  const shareDocument = useCallback(({ html, filename, title, text, fallback }) => run('share', async () => {
    try {
      const res = await sharePdf({ html, filename, title, text });
      if (res.status === 'unsupported') {
        fallback?.();
      } else if (res.status === 'retry') {
        showToast('เตรียมไฟล์ PDF เสร็จแล้ว — กด "แชร์" อีกครั้งเพื่อส่ง', 'warning');
      } else if (res.status === 'failed') {
        showToast('แชร์ไฟล์ PDF ไม่สำเร็จ — ส่งเป็นข้อความแทน', 'warning');
        fallback?.();
      }
      return res;
    } catch (err) {
      showToast(`สร้าง PDF ไม่สำเร็จ: ${err?.message || err}`, 'error');
      fallback?.();
      return { status: 'failed', error: err };
    }
  }), [run, showToast]);

  return { busy, exportPdf, shareDocument };
}

import { useState, useEffect, useRef } from 'react';
import Header from '../components/Layout/Header';
import Modal from '../components/Common/Modal';
import ThaiDateInput from '../components/Common/ThaiDateInput';
import PrintPreviewPanel from '../components/Print/PrintPreviewPanel';
import { db, getNextCreditNoteNumber, reserveDocumentNumber } from '../db/database';
import { useApp } from '../context/AppContext';
import { useDocumentExport } from '../hooks/useDocumentExport';
import { usePrintFont } from '../hooks/usePrintFont';
import { formatNumber, formatDateShort, formatDateThai, getToday } from '../utils/helpers';
import { calculateNoteAmounts, sumNoteAdjustments, toNumber } from '../utils/invoiceCalc';
import { FULL_PAGE_PAPER_OPTIONS, fullPagePaper, isThermalPaper, printHtml } from '../utils/print';
import { buildCreditNotePrintHtml, creditNoteToPrintData, pdfFileName } from '../utils/invoicePrintDocument';
import {
  Search, Printer, Trash2, FileText, Eye, FileDown, Share2,
  ArrowDownLeft, ArrowUpRight,
} from 'lucide-react';

const noteTitle = type => (type === 'debit' ? 'ใบเพิ่มหนี้' : 'ใบลดหนี้');

export default function CreditNotes() {
  const { showToast, appConfirm } = useApp();
  const { busy: exportBusy, exportPdf, shareDocument } = useDocumentExport();
  const [notes, setNotes] = useState([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);

  // Form
  const [noteType, setNoteType] = useState('credit'); // credit | debit
  const [noteNumber, setNoteNumber] = useState('');
  const [numberEdited, setNumberEdited] = useState(false);
  const [noteDate, setNoteDate] = useState(getToday());
  const [invoices, setInvoices] = useState([]);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [reason, setReason] = useState('');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [preparedBy, setPreparedBy] = useState('');
  const [company, setCompany] = useState({});
  const [saving, setSaving] = useState(false);
  const lastPreparedRef = useRef('');

  // Printing
  const [paperSize, setPaperSize] = useState('A4');
  const { fontFor, setFontFor } = usePrintFont();
  const fontPx = fontFor(paperSize);
  const [preview, setPreview] = useState(null);

  useEffect(() => { loadData(); }, []);

  async function loadData() {
    try {
      const [all, invs, comp, lastPrepared, printSetting] = await Promise.all([
        db.creditNotes.toArray(),
        db.invoices.toArray(),
        db.settings.get('company'),
        db.settings.get('lastPreparedBy'),
        db.settings.get('printSettings'),
      ]);
      setNotes(all.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))));
      setInvoices(invs);
      setCompany(comp?.value || {});
      lastPreparedRef.current = lastPrepared?.value || '';
      const ps = printSetting?.value || {};
      const preferred = ps.notePaperSize || (!isThermalPaper(ps.paperSize) ? ps.paperSize : 'A4');
      setPaperSize(fullPagePaper(preferred));
    } catch (err) {
      showToast('โหลดข้อมูลไม่สำเร็จ: ' + (err?.message || err), 'error');
    }
  }

  const filtered = notes.filter(n => {
    const s = search.toLowerCase();
    const matchSearch = !search ||
      n.noteNumber?.toLowerCase().includes(s) ||
      n.customerName?.toLowerCase().includes(s) ||
      n.refInvoiceNumber?.toLowerCase().includes(s);
    const matchType = typeFilter === 'all' || n.type === typeFilter;
    return matchSearch && matchType;
  });

  async function openNew(type) {
    setNoteType(type);
    let num = '';
    try { num = await getNextCreditNoteNumber(type); } catch { num = ''; }
    setNoteNumber(num);
    setNumberEdited(false);
    setNoteDate(getToday());
    setSelectedInvoice(null);
    setReason('');
    setAdjustAmount('');
    setPreparedBy(lastPreparedRef.current);
    setShowModal(true);
  }

  function selectInvoice(invId) {
    const inv = invoices.find(i => String(i.id) === String(invId));
    setSelectedInvoice(inv || null);
  }

  // Earlier credit/debit notes on the same bill change what it is worth now:
  // a second credit note must not take the bill below zero.
  const priorAdjustment = selectedInvoice ? sumNoteAdjustments(notes, selectedInvoice.id) : 0;
  const refVatRate = selectedInvoice?.type === 'tax_invoice' ? toNumber(selectedInvoice.vatRate) : 0;
  const adjustNum = toNumber(adjustAmount);
  const amounts = selectedInvoice ? calculateNoteAmounts({
    type: noteType,
    invoiceTotal: selectedInvoice.grandTotal || 0,
    priorAdjustment,
    adjust: adjustNum,
    vatRate: refVatRate,
  }) : null;

  async function handleSave() {
    if (saving) return;
    if (!selectedInvoice) {
      showToast('กรุณาเลือกใบเสร็จอ้างอิง', 'error');
      return;
    }
    if (!adjustAmount || !(adjustNum > 0)) {
      showToast('กรุณากรอกจำนวนเงินที่ปรับ (มากกว่า 0)', 'error');
      return;
    }
    // A credit note cannot reduce the bill below zero (earlier notes count).
    if (noteType === 'credit' && amounts.newAmount < 0) {
      showToast(`ลดหนี้ได้ไม่เกินยอดคงเหลือของบิล (${formatNumber(amounts.amountBefore)} บาท)`, 'error');
      return;
    }
    if (!reason.trim()) {
      showToast('กรุณาระบุเหตุผล', 'error');
      return;
    }
    if (!noteNumber.trim()) {
      showToast('กรุณากรอกเลขที่เอกสาร', 'error');
      return;
    }
    setSaving(true);
    try {
      // Duplicate-number guard (same rule as invoices/quotations).
      const existing = await db.creditNotes.toArray();
      let finalNumber = noteNumber.trim();
      if (!numberEdited) {
        finalNumber = await reserveDocumentNumber(noteType);
        let guard = 0;
        while (existing.some(n => n.noteNumber === finalNumber) && guard++ < 500) {
          finalNumber = await reserveDocumentNumber(noteType);
        }
      } else if (existing.some(n => n.noteNumber === finalNumber)) {
        showToast(`เลขที่ "${finalNumber}" ถูกใช้ไปแล้ว — กรุณาใช้เลขอื่น`, 'error');
        setSaving(false);
        return;
      }

      // Re-read the notes on this bill at save time (another window may have
      // added one) and compute the amounts from that.
      const prior = sumNoteAdjustments(existing, selectedInvoice.id);
      const calc = calculateNoteAmounts({
        type: noteType,
        invoiceTotal: selectedInvoice.grandTotal || 0,
        priorAdjustment: prior,
        adjust: adjustNum,
        vatRate: refVatRate,
      });
      if (noteType === 'credit' && calc.newAmount < 0) {
        showToast(`ลดหนี้ได้ไม่เกินยอดคงเหลือของบิล (${formatNumber(calc.amountBefore)} บาท)`, 'error');
        setSaving(false);
        return;
      }

      await db.settings.put({ key: 'lastPreparedBy', value: preparedBy });
      lastPreparedRef.current = preparedBy;

      await db.creditNotes.add({
        noteNumber: finalNumber,
        date: noteDate,
        type: noteType,
        invoiceId: selectedInvoice.id,
        refInvoiceNumber: selectedInvoice.invoiceNumber,
        refInvoiceDate: selectedInvoice.date || '',
        customerId: selectedInvoice.customerId ?? null,
        customerName: selectedInvoice.customerName || '',
        customerShopName: selectedInvoice.customerShopName || '',
        customerAddress: selectedInvoice.customerAddress || '',
        customerTaxId: selectedInvoice.customerTaxId || '',
        customerBranchCode: selectedInvoice.customerBranchCode || '',
        customerPhone: selectedInvoice.customerPhone || '',
        reason: reason.trim(),
        ...calc,
        preparedBy,
        company: { ...company },
        createdAt: new Date().toISOString(),
      });
      showToast(`บันทึก${noteTitle(noteType)}สำเร็จ`);
      setShowModal(false);
      loadData();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(note) {
    if (await appConfirm(`ต้องการลบ ${note.noteNumber}?`, { danger: true, okLabel: 'ลบ' })) {
      await db.creditNotes.delete(note.id);
      showToast('ลบสำเร็จ');
      loadData();
    }
  }

  // ---- Printing / PDF ----------------------------------------------------

  async function changePaperSize(size) {
    const next = fullPagePaper(size);
    setPaperSize(next);
    const cur = (await db.settings.get('printSettings'))?.value || {};
    await db.settings.put({ key: 'printSettings', value: { ...cur, notePaperSize: next } });
  }

  // Older notes didn't store the customer's tax details or the bill date —
  // they come from the referenced invoice.
  function printData(note) {
    const invoice = invoices.find(i => String(i.id) === String(note.invoiceId));
    return creditNoteToPrintData(note, { invoice });
  }

  function documentOptions(note) {
    const name = `${noteTitle(note.type)} ${note.noteNumber || ''}`.trim();
    return {
      html: buildCreditNotePrintHtml({ data: printData(note), paperSize, fontPx, title: name }),
      filename: pdfFileName(noteTitle(note.type), note.noteNumber),
      title: name,
    };
  }

  function handlePrint(note) {
    printHtml(documentOptions(note).html);
  }

  function handlePdf(note) {
    exportPdf(documentOptions(note));
  }

  function handleShare(note) {
    const opts = documentOptions(note);
    const sign = note.type === 'credit' ? '-' : '+';
    const text = `${opts.title}\nอ้างอิง: ${note.refInvoiceNumber || '-'}\nลูกค้า: ${note.customerName || '-'}\nจำนวนเงิน: ${sign}${formatNumber(note.adjustAmount)} บาท\nวันที่: ${formatDateThai(note.date)}`;
    shareDocument({
      ...opts,
      text: `${opts.title} ${sign}${formatNumber(note.adjustAmount)} บาท`,
      fallback: () => {
        if (navigator.share) {
          navigator.share({ title: opts.title, text }).catch(() => {});
        } else {
          navigator.clipboard?.writeText(text)
            .then(() => showToast('คัดลอกข้อความแล้ว — วางส่งใน LINE ได้เลย'))
            .catch(() => showToast('คัดลอกไม่สำเร็จ', 'error'));
        }
      },
    });
  }

  return (
    <>
      <Header
        title="ใบลดหนี้ / ใบเพิ่มหนี้"
        subtitle={`ทั้งหมด ${notes.length} ใบ`}
        actions={
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="btn btn-outline" onClick={() => openNew('debit')}>
              <ArrowUpRight size={18} /> ใบเพิ่มหนี้
            </button>
            <button className="btn btn-primary" onClick={() => openNew('credit')}>
              <ArrowDownLeft size={18} /> ใบลดหนี้
            </button>
          </div>
        }
      />
      <div className="page-content">
        <div style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
          <div className="search-wrapper" style={{ flex: 1, maxWidth: '400px' }}>
            <Search size={18} />
            <input type="text" className="search-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="ค้นหา..." />
          </div>
          <select className="form-select" value={typeFilter} onChange={e => setTypeFilter(e.target.value)} style={{ width: '160px' }}>
            <option value="all">ทุกประเภท</option>
            <option value="credit">ใบลดหนี้</option>
            <option value="debit">ใบเพิ่มหนี้</option>
          </select>
        </div>

        <div className="card">
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>เลขที่</th>
                  <th>วันที่</th>
                  <th>ประเภท</th>
                  <th>อ้างอิง</th>
                  <th>ลูกค้า</th>
                  <th className="text-right">จำนวนเงิน</th>
                  <th className="text-center">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length > 0 ? filtered.map(n => (
                  <tr key={n.id}>
                    <td style={{ fontFamily: 'var(--font-en)', fontWeight: 700, color: 'var(--color-primary-600)' }}>{n.noteNumber}</td>
                    <td>{formatDateShort(n.date)}</td>
                    <td><span className={`badge ${n.type === 'credit' ? 'badge-danger' : 'badge-success'}`}>{n.type === 'credit' ? 'ลดหนี้' : 'เพิ่มหนี้'}</span></td>
                    <td style={{ fontFamily: 'var(--font-en)', fontSize: '13px' }}>{n.refInvoiceNumber}</td>
                    <td>{n.customerName}</td>
                    <td className="text-right text-bold text-mono" style={{ color: n.type === 'credit' ? 'var(--color-danger-600)' : 'var(--color-success-600)' }}>
                      {n.type === 'credit' ? '-' : '+'}{formatNumber(n.adjustAmount)}
                    </td>
                    <td className="text-center">
                      <div style={{ display: 'flex', justifyContent: 'center', gap: '4px' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => setPreview(n)} title="ดู / PDF"><Eye size={16} /></button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setPreview(n)} title="พิมพ์"><Printer size={16} /></button>
                        <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(n)} title="ลบ"><Trash2 size={16} /></button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan="7"><div className="empty-state"><FileText size={48} /><p className="empty-state-title">ไม่พบเอกสาร</p></div></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={noteType === 'credit' ? 'สร้างใบลดหนี้' : 'สร้างใบเพิ่มหนี้'}
        size="lg"
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setShowModal(false)}>ยกเลิก</button>
            <button className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'กำลังบันทึก...' : 'บันทึก'}</button>
          </>
        }
      >
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">เลขที่</label>
            <input type="text" className="form-input" value={noteNumber} onChange={e => { setNoteNumber(e.target.value); setNumberEdited(true); }} style={{ fontFamily: 'var(--font-en)', fontWeight: 700 }} />
          </div>
          <div className="form-group">
            <label className="form-label">วันที่</label>
            <ThaiDateInput value={noteDate} onChange={setNoteDate} aria-label="วันที่" />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">อ้างอิงใบเสร็จ <span className="required">*</span></label>
          <select className="form-select" value={selectedInvoice?.id ?? ''} onChange={e => selectInvoice(e.target.value)} aria-label="อ้างอิงใบเสร็จ">
            <option value="">เลือกใบเสร็จ</option>
            {invoices.filter(inv => inv.status !== 'cancelled').map(inv => (
              <option key={inv.id} value={inv.id}>
                {inv.invoiceNumber} — {inv.customerName || 'ไม่ระบุ'} — ฿{formatNumber(inv.grandTotal)}{inv.status === 'paid' ? ' (ชำระแล้ว)' : ''}
              </option>
            ))}
          </select>
          <p className="form-help">อ้างอิงได้ทั้งบิลที่ชำระแล้ว (เช่น คืนสินค้า/คืนเงิน) และบิลค้างชำระ — ยกเว้นบิลที่ถูกยกเลิก</p>
        </div>

        {selectedInvoice && (
          <div data-testid="note-invoice-summary" style={{ padding: '12px', background: 'var(--color-primary-50)', borderRadius: 'var(--radius-md)', marginBottom: '16px', fontSize: '13px' }}>
            <strong>{selectedInvoice.customerName || 'ไม่ระบุลูกค้า'}</strong> · ยอดเดิม: <strong className="text-mono">{formatNumber(selectedInvoice.grandTotal)} บาท</strong>
            {priorAdjustment !== 0 && (
              <div style={{ marginTop: '4px' }}>
                ปรับปรุงจากใบลด/เพิ่มหนี้ก่อนหน้า: <strong className="text-mono">{priorAdjustment > 0 ? '+' : '-'}{formatNumber(Math.abs(priorAdjustment))}</strong>
                {' '}· ยอดคงเหลือปัจจุบัน: <strong className="text-mono">{formatNumber(amounts.amountBefore)} บาท</strong>
              </div>
            )}
          </div>
        )}

        <div className="form-group">
          <label className="form-label">เหตุผล <span className="required">*</span></label>
          <textarea className="form-textarea" value={reason} onChange={e => setReason(e.target.value)} placeholder={noteType === 'credit' ? 'เช่น สินค้าชำรุด, คืนสินค้า, คิดราคาผิด...' : 'เช่น เพิ่มค่าขนส่ง, เพิ่มค่าบริการ...'} />
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">จำนวนเงินที่{noteType === 'credit' ? 'ลด' : 'เพิ่ม'} (บาท) <span className="required">*</span></label>
            <input type="number" className="form-input" value={adjustAmount} onChange={e => setAdjustAmount(e.target.value)} placeholder="0.00" min="0" step="0.01" style={{ maxWidth: '250px' }} />
            {amounts && adjustNum > 0 && (
              <p className="form-help" style={{ color: amounts.newAmount < 0 ? 'var(--color-danger-600)' : undefined }}>
                ยอดสุทธิหลังปรับ: <strong>{formatNumber(amounts.newAmount)} บาท</strong>
                {amounts.adjustVatRate > 0 && (
                  <> · แยกเป็นมูลค่า {formatNumber(amounts.adjustExVat)} + VAT {formatNumber(amounts.adjustVatAmount)}</>
                )}
                {amounts.newAmount < 0 && <> · เกินยอดคงเหลือของบิล</>}
              </p>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">ผู้จัดทำ</label>
            <input type="text" className="form-input" value={preparedBy} onChange={e => setPreparedBy(e.target.value)} placeholder="ชื่อผู้จัดทำเอกสาร" />
          </div>
        </div>
      </Modal>

      {/* Preview / print / PDF */}
      <Modal
        isOpen={!!preview}
        onClose={() => setPreview(null)}
        title={preview ? `${noteTitle(preview.type)} ${preview.noteNumber || ''}` : ''}
        size="xl"
        footer={preview && (
          <>
            <button className="btn btn-outline" onClick={() => setPreview(null)}>ปิด</button>
            <button className="btn btn-outline" onClick={() => handleShare(preview)} disabled={!!exportBusy} title="แชร์เป็นไฟล์ PDF">
              <Share2 size={18} /> {exportBusy === 'share' ? 'กำลังเตรียม...' : 'แชร์'}
            </button>
            <button className="btn btn-outline" onClick={() => handlePdf(preview)} disabled={!!exportBusy} title="บันทึกเป็นไฟล์ PDF">
              <FileDown size={18} /> {exportBusy === 'pdf' ? 'กำลังสร้าง PDF...' : 'บันทึก PDF'}
            </button>
            <button className="btn btn-accent" onClick={() => handlePrint(preview)}>
              <Printer size={18} /> พิมพ์ ({paperSize})
            </button>
          </>
        )}
      >
        {preview && (
          <PrintPreviewPanel
            html={documentOptions(preview).html}
            paperSize={paperSize}
            onPaperSizeChange={changePaperSize}
            paperOptions={FULL_PAGE_PAPER_OPTIONS}
            fontPx={fontPx}
            onFontPxChange={px => setFontFor(paperSize, px)}
          />
        )}
      </Modal>
    </>
  );
}

import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Header from '../components/Layout/Header';
import Modal from '../components/Common/Modal';
import PrintPreviewPanel from '../components/Print/PrintPreviewPanel';
import { docTitles } from '../components/Print/InvoicePrintLayout';
import { db, updateStock } from '../db/database';
import { useApp } from '../context/AppContext';
import { useDocumentExport } from '../hooks/useDocumentExport';
import { usePrintFont } from '../hooks/usePrintFont';
import { formatNumber, formatDateShort, formatDateThai } from '../utils/helpers';
import { formatBillingMonth, summarizeInvoicesByMonth } from '../utils/monthlySummary';
import { printHtml } from '../utils/print';
import { buildInvoiceHtmlForPaper, invoiceRecordToPrintData, pdfFileName } from '../utils/invoicePrintDocument';
import {
  Search, FileText, Eye, Printer, Trash2, XCircle, Edit2, FileDown, Share2
} from 'lucide-react';

export default function InvoiceHistory() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { showToast, appConfirm } = useApp();
  const { busy: exportBusy, exportPdf, shareDocument } = useDocumentExport();
  const [invoices, setInvoices] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all'); // all | manual | quotation
  const [monthFilter, setMonthFilter] = useState('all');
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [paperSize, setPaperSize] = useState('A4');
  const { fontFor, setFontFor } = usePrintFont();
  const fontPx = fontFor(paperSize);

  useEffect(() => { loadInvoices(); }, []);

  // Deep link: /invoices/:id opens that invoice's detail directly.
  useEffect(() => {
    if (id && invoices.length) {
      const target = invoices.find(inv => String(inv.id) === String(id));
      if (target) {
        setSelectedInvoice(target);
        setShowPreview(true);
      } else {
        // Stale/unknown id (e.g. after a restore) — say so instead of silence.
        showToast('ไม่พบใบเสร็จที่ระบุ', 'warning');
        navigate('/invoices', { replace: true });
      }
    }
  }, [id, invoices]);

  // Closing the deep-linked preview must also clear the /invoices/:id URL,
  // otherwise the same invoice can't be reopened from the list.
  function closePreview() {
    setShowPreview(false);
    setSelectedInvoice(null);
    if (id) navigate('/invoices', { replace: true });
  }

  async function loadInvoices() {
    const all = await db.invoices.toArray();
    setInvoices(all.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))));
    const printSetting = await db.settings.get('printSettings');
    if (printSetting?.value?.paperSize) setPaperSize(printSetting.value.paperSize);
  }

  async function changePaperSize(size) {
    setPaperSize(size);
    const cur = (await db.settings.get('printSettings'))?.value || {};
    await db.settings.put({ key: 'printSettings', value: { ...cur, paperSize: size } });
  }

  const filtered = invoices.filter(inv => {
    const matchSearch = !search ||
      inv.invoiceNumber?.toLowerCase().includes(search.toLowerCase()) ||
      inv.customerName?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || inv.status === statusFilter;
    const matchSource = sourceFilter === 'all' ||
      (sourceFilter === 'quotation' && !!inv.fromQuotation) ||
      (sourceFilter === 'manual' && !inv.fromQuotation);
    const matchMonth = monthFilter === 'all' || inv.date?.slice(0, 7) === monthFilter;
    return matchSearch && matchStatus && matchSource && matchMonth;
  });

  // These are period-close figures: one independent total per calendar month.
  // They intentionally use all receipt history, not the search/status filters.
  const monthlySummaries = useMemo(() => summarizeInvoicesByMonth(invoices), [invoices]);

  // ยอดรวม counts only active documents — cancelled ones are excluded.
  const totalAmount = filtered
    .filter(inv => inv.status !== 'cancelled')
    .reduce((s, inv) => s + (inv.grandTotal || 0), 0);

  // Tax documents are VOIDED, not deleted: the record (and its running
  // number) stays for the audit trail, and deducted stock is returned.
  // (Delivery notes never deducted stock, so nothing is returned for them.)
  async function handleCancel(inv) {
    const restockable = inv.type !== 'delivery';

    // A credit/debit note referencing this bill keeps adjusting the reports
    // even after the bill is voided — surface that before cancelling.
    const linkedNotes = (await db.creditNotes.toArray())
      .filter(n => String(n.invoiceId) === String(inv.id));

    const lines = [`ต้องการยกเลิกใบเสร็จ ${inv.invoiceNumber} ใช่หรือไม่?`];
    lines.push(restockable
      ? 'เอกสารจะถูกเก็บไว้ (สถานะ "ยกเลิก") และสต็อคของรายการจะถูกคืนกลับ'
      : 'เอกสารจะถูกเก็บไว้ (สถานะ "ยกเลิก") — ใบส่งของไม่เกี่ยวกับสต็อค');
    if (linkedNotes.length > 0) {
      lines.push(`⚠️ บิลนี้มีใบลดหนี้/เพิ่มหนี้อ้างอิงอยู่ ${linkedNotes.length} ใบ (${linkedNotes.map(n => n.noteNumber).join(', ')}) — โปรดตรวจสอบ/ลบเอกสารเหล่านั้นด้วย ไม่เช่นนั้นรายงานจะยังถูกปรับยอดต่อ`);
    }
    const ok = await appConfirm(lines.join('\n'), { danger: true, okLabel: 'ยกเลิกเอกสาร' });
    if (!ok) return;

    await db.invoices.update(inv.id, { status: 'cancelled', cancelledAt: new Date().toISOString() });
    if (restockable) {
      for (const item of (inv.items || []).filter(i => i.productId)) {
        await updateStock(item.productId, parseFloat(item.quantity) || 0, 'return',
          `ยกเลิกใบเสร็จ ${inv.invoiceNumber}`);
      }
    }

    // If this bill came from a quotation, unlock it so it can be converted
    // again (otherwise it stays "แปลงแล้ว" pointing at a voided bill).
    if (inv.fromQuotation) {
      const qt = (await db.quotations.toArray())
        .find(q => q.quotationNumber === inv.fromQuotation && q.status === 'converted');
      if (qt) {
        await db.quotations.update(qt.id, { status: 'accepted' });
        showToast(`ปลดล็อกใบเสนอราคา ${qt.quotationNumber} ให้แปลงใหม่ได้`);
      }
    }

    showToast(restockable ? 'ยกเลิกใบเสร็จแล้ว — คืนสต็อคเรียบร้อย' : 'ยกเลิกเอกสารแล้ว');
    loadInvoices();
  }

  // Hard delete is allowed only AFTER the document has been cancelled.
  async function handleDelete(inv) {
    if (await appConfirm(`ต้องการลบใบเสร็จ ${inv.invoiceNumber} ออกถาวรใช่หรือไม่?\n(เอกสารถูกยกเลิกแล้ว — สต็อคถูกคืนไปแล้วตอนยกเลิก)`, { danger: true, okLabel: 'ลบถาวร' })) {
      await db.invoices.delete(inv.id);
      showToast('ลบใบเสร็จสำเร็จ');
      loadInvoices();
    }
  }

  async function toggleStatus(inv) {
    if (inv.status === 'cancelled') return; // voided documents don't toggle
    const newStatus = inv.status === 'paid' ? 'unpaid' : 'paid';
    await db.invoices.update(inv.id, { status: newStatus });
    showToast(`เปลี่ยนสถานะเป็น "${newStatus === 'paid' ? 'ชำระแล้ว' : 'ค้างชำระ'}" สำเร็จ`);
    loadInvoices();
  }

  function viewInvoice(inv) {
    setSelectedInvoice(inv);
    setShowPreview(true);
  }

  // Reprint on the chosen paper (58/80mm slip or a full sheet) at the text
  // size picked in the preview.
  function printOptions(inv, extra = {}) {
    return { cancelled: inv.status === 'cancelled', fontPx, ...extra };
  }

  function handlePrint(inv = selectedInvoice) {
    if (!inv) return;
    printHtml(buildInvoiceHtmlForPaper(invoiceRecordToPrintData(inv), paperSize, printOptions(inv)));
  }

  function documentName(inv) {
    return `${docTitles(inv.type)[0]} ${inv.invoiceNumber || ''}`.trim();
  }

  // PDF of a saved invoice (original only for tax invoices — it's what is
  // sent to the customer).
  function pdfOptions(inv) {
    return {
      html: buildInvoiceHtmlForPaper(invoiceRecordToPrintData(inv), paperSize, printOptions(inv, { withCopy: false })),
      filename: pdfFileName(docTitles(inv.type)[0], inv.invoiceNumber),
      title: documentName(inv),
    };
  }

  function handlePdf(inv = selectedInvoice) {
    if (!inv) return;
    exportPdf(pdfOptions(inv));
  }

  function handleShare(inv = selectedInvoice) {
    if (!inv) return;
    const text = `${documentName(inv)}\nลูกค้า: ${inv.customerName || '-'}\nยอดรวม: ${formatNumber(inv.grandTotal)} บาท\nวันที่: ${formatDateThai(inv.date)}`;
    shareDocument({
      ...pdfOptions(inv),
      text: `${documentName(inv)} ยอด ${formatNumber(inv.grandTotal)} บาท`,
      fallback: () => {
        if (navigator.share) {
          navigator.share({ title: documentName(inv), text }).catch(() => {});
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
        title="ประวัติใบเสร็จ"
        subtitle={`ทั้งหมด ${invoices.length} ใบ`}
      />
      <div className="page-content">
        {/* Filters */}
        <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
          <div className="search-wrapper" style={{ flex: 1, minWidth: '250px', maxWidth: '400px' }}>
            <Search size={18} />
            <input
              type="text"
              className="search-input"
              placeholder="ค้นหาเลขที่ใบเสร็จ, ชื่อลูกค้า..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="form-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ width: '160px' }}
          >
            <option value="all">ทุกสถานะ</option>
            <option value="paid">ชำระแล้ว</option>
            <option value="unpaid">ค้างชำระ</option>
            <option value="cancelled">ยกเลิก</option>
          </select>
          <select
            className="form-select"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            style={{ width: '190px' }}
          >
            <option value="all">ทุกที่มา</option>
            <option value="manual">สร้างเอง</option>
            <option value="quotation">จากใบเสนอราคา</option>
          </select>
          <select
            className="form-select"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            style={{ width: '190px' }}
            aria-label="เลือกรอบเดือน"
          >
            <option value="all">ทุกรอบเดือน</option>
            {monthlySummaries.map(summary => (
              <option key={summary.monthKey} value={summary.monthKey}>
                {formatBillingMonth(summary.monthKey)}
              </option>
            ))}
          </select>
        </div>

        {/* Monthly closing: each month is summed separately, so no balance is
            carried into the next calendar month. */}
        <div className="card" style={{ marginBottom: '16px' }}>
          <div className="card-header" style={{ alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div>
              <h3 className="card-title">สรุปตัดยอดรายเดือน</h3>
              <div style={{ fontSize: '12px', color: 'var(--color-gray-500)', marginTop: '3px' }}>
                ตัดรอบตามวันที่ออกใบเสร็จ และไม่รวมเอกสารที่ยกเลิก
              </div>
            </div>
          </div>
          <div className="table-wrapper">
            <table className="monthly-summary-table">
              <thead>
                <tr>
                  <th>รอบเดือน</th>
                  <th className="text-center">จำนวนใบเสร็จ</th>
                  <th className="text-right">ยอดตัดรอบ</th>
                  <th className="text-right">รับชำระแล้ว</th>
                  <th className="text-right">ค้างรับ</th>
                  <th className="text-center">รายการ</th>
                </tr>
              </thead>
              <tbody>
                {monthlySummaries.length > 0 ? monthlySummaries.map(summary => (
                  <tr key={summary.monthKey} style={monthFilter === summary.monthKey ? { background: 'var(--color-primary-50)' } : undefined}>
                    <td style={{ fontWeight: 700 }}>{formatBillingMonth(summary.monthKey)}</td>
                    <td className="text-center text-mono">{summary.invoiceCount}</td>
                    <td className="text-right text-bold text-mono">{formatNumber(summary.documentTotal)}</td>
                    <td className="text-right text-mono" style={{ color: 'var(--color-success-600)' }}>{formatNumber(summary.paidTotal)}</td>
                    <td className="text-right text-mono" style={{ color: summary.outstandingTotal > 0 ? 'var(--color-warning-600)' : 'var(--color-gray-500)' }}>
                      {formatNumber(summary.outstandingTotal)}
                    </td>
                    <td className="text-center">
                      <button
                        className={`btn btn-sm ${monthFilter === summary.monthKey ? 'btn-primary' : 'btn-outline'}`}
                        onClick={() => setMonthFilter(monthFilter === summary.monthKey ? 'all' : summary.monthKey)}
                      >
                        {monthFilter === summary.monthKey ? 'แสดงทั้งหมด' : 'ดูรายการ'}
                      </button>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan="6" className="text-center text-muted" style={{ padding: '24px' }}>ยังไม่มีข้อมูลใบเสร็จสำหรับตัดรอบ</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Summary bar */}
        <div style={{
          display: 'flex', gap: '24px', padding: '16px 20px',
          background: 'white', borderRadius: 'var(--radius-md)',
          border: '1px solid var(--color-gray-200)', marginBottom: '16px',
          fontSize: '14px'
        }}>
          <span>พบ <strong>{filtered.length}</strong> ใบ</span>
          <span>ยอดรวม: <strong className="text-mono">{formatNumber(totalAmount)} บาท</strong></span>
        </div>

        {/* Table */}
        <div className="card">
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>เลขที่</th>
                  <th>วันที่</th>
                  <th>ลูกค้า</th>
                  <th>ประเภท</th>
                  <th className="text-right">ยอดรวม</th>
                  <th className="text-center">สถานะ</th>
                  <th className="text-center">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length > 0 ? filtered.map((inv) => (
                  <tr key={inv.id}>
                    <td style={{ fontFamily: 'var(--font-en)', fontWeight: 700, fontSize: '13px', color: 'var(--color-primary-600)' }}>
                      {inv.invoiceNumber}
                    </td>
                    <td>{formatDateShort(inv.date)}</td>
                    <td style={{ fontWeight: 600 }}>{inv.customerName || '-'}</td>
                    <td>
                      <span className={`badge ${inv.type === 'tax_invoice' ? 'badge-primary' : inv.type === 'delivery' ? 'badge-warning' : 'badge-success'}`}>
                        {inv.type === 'tax_invoice' ? 'ใบกำกับภาษี' : inv.type === 'delivery' ? 'ใบส่งของ' : inv.type === 'cash_bill' ? 'บิลเงินสด' : 'ใบเสร็จ'}
                      </span>
                      {inv.fromQuotation && (
                        <div style={{ fontSize: '10px', color: 'var(--color-gray-500)', marginTop: '2px' }}>
                          จาก {inv.fromQuotation}
                        </div>
                      )}
                    </td>
                    <td className="text-right text-bold text-mono">{formatNumber(inv.grandTotal)}</td>
                    <td className="text-center">
                      <button
                        className={`badge ${inv.status === 'paid' ? 'badge-success' : inv.status === 'cancelled' ? 'badge-danger' : 'badge-warning'}`}
                        onClick={() => toggleStatus(inv)}
                        style={{ cursor: inv.status === 'cancelled' ? 'default' : 'pointer', border: 'none' }}
                        title={inv.status === 'cancelled' ? 'เอกสารถูกยกเลิกแล้ว' : 'คลิกเพื่อเปลี่ยนสถานะ'}
                      >
                        {inv.status === 'paid' ? '✅ ชำระแล้ว' : inv.status === 'cancelled' ? '🚫 ยกเลิก' : '⏳ ค้างชำระ'}
                      </button>
                    </td>
                    <td className="text-center">
                      <div style={{ display: 'flex', justifyContent: 'center', gap: '4px' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => viewInvoice(inv)} title="ดู">
                          <Eye size={16} />
                        </button>
                        {inv.status !== 'cancelled' && (
                          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/create-invoice', { state: { editId: inv.id } })} title="แก้ไข">
                            <Edit2 size={16} />
                          </button>
                        )}
                        <button className="btn btn-ghost btn-sm" onClick={() => viewInvoice(inv)} title="พิมพ์">
                          <Printer size={16} />
                        </button>
                        {inv.status !== 'cancelled' ? (
                          <button className="btn btn-ghost btn-sm" onClick={() => handleCancel(inv)} title="ยกเลิกเอกสาร (คืนสต็อค)">
                            <XCircle size={16} />
                          </button>
                        ) : (
                          <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(inv)} title="ลบถาวร">
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="7">
                      <div className="empty-state">
                        <FileText size={48} />
                        <p className="empty-state-title">ไม่พบใบเสร็จ</p>
                        <p className="empty-state-text">
                          {search ? 'ลองค้นหาด้วยคำอื่น' : 'ยังไม่มีใบเสร็จ เริ่มสร้างใบเสร็จใหม่'}
                        </p>
                        {!search && (
                          <button className="btn btn-primary" onClick={() => navigate('/create-invoice')}>
                            สร้างใบเสร็จใหม่
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      {selectedInvoice && (
        <Modal
          isOpen={showPreview}
          onClose={closePreview}
          title={`ใบเสร็จ ${selectedInvoice.invoiceNumber}`}
          size="xl"
          footer={
            <>
              <button className="btn btn-outline" onClick={closePreview}>ปิด</button>
              <button className="btn btn-outline" onClick={() => handleShare()} disabled={!!exportBusy} title="แชร์เป็นไฟล์ PDF">
                <Share2 size={18} /> {exportBusy === 'share' ? 'กำลังเตรียม...' : 'แชร์'}
              </button>
              <button className="btn btn-outline" onClick={() => handlePdf()} disabled={!!exportBusy} title="บันทึกเป็นไฟล์ PDF">
                <FileDown size={18} /> {exportBusy === 'pdf' ? 'กำลังสร้าง PDF...' : 'บันทึก PDF'}
              </button>
              <button className="btn btn-accent" onClick={() => handlePrint()}>
                <Printer size={18} /> พิมพ์ ({paperSize})
              </button>
            </>
          }
        >
          {showPreview && (
            <PrintPreviewPanel
              html={buildInvoiceHtmlForPaper(invoiceRecordToPrintData(selectedInvoice), paperSize, printOptions(selectedInvoice))}
              paperSize={paperSize}
              onPaperSizeChange={changePaperSize}
              fontPx={fontPx}
              onFontPxChange={px => setFontFor(paperSize, px)}
            />
          )}
        </Modal>
      )}
    </>
  );
}

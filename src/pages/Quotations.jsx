import { useState, useEffect, useRef } from 'react';
import Header from '../components/Layout/Header';
import Modal from '../components/Common/Modal';
import ThaiDateInput from '../components/Common/ThaiDateInput';
import CustomerPicker from '../components/Invoice/CustomerPicker';
import LineItemsCard from '../components/Invoice/LineItemsCard';
import PrintPreviewPanel from '../components/Print/PrintPreviewPanel';
import { db, getNextQuotationNumber, reserveDocumentNumber, updateStock } from '../db/database';
import { useApp } from '../context/AppContext';
import { useLineItems } from '../hooks/useLineItems';
import { useDocumentExport } from '../hooks/useDocumentExport';
import { usePrintFont } from '../hooks/usePrintFont';
import { formatNumber, formatDateShort, formatDateThai, getToday, toLocalDateKey, bahtText } from '../utils/helpers';
import { calculateInvoiceTotals, documentItems, findItemProblem, itemProblemMessage, roundMoney, toNumber } from '../utils/invoiceCalc';
import { FULL_PAGE_PAPER_OPTIONS, fullPagePaper, isThermalPaper, printHtml } from '../utils/print';
import { buildQuotationPrintHtml, quotationToPrintData, pdfFileName } from '../utils/invoicePrintDocument';
import {
  FilePlus, Trash2, Search, Save, Printer, Eye, FileText, ArrowRight,
  Edit2, CheckCircle, XCircle, FileDown, Share2,
} from 'lucide-react';

const VALID_DAYS = 30;

// YYYY-MM-DD + n days, in local time.
function addDays(dateKey, days) {
  const [y, m, d] = String(dateKey || getToday()).split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  date.setDate(date.getDate() + days);
  return toLocalDateKey(date);
}

function statusLabel(s) {
  const map = { pending: 'รอตอบรับ', accepted: 'ตอบรับแล้ว', rejected: 'ปฏิเสธ', converted: 'แปลงเป็นใบเสร็จแล้ว' };
  return map[s] || s;
}

function statusBadge(s) {
  const map = { pending: 'badge-warning', accepted: 'badge-success', rejected: 'badge-danger', converted: 'badge-primary' };
  return map[s] || 'badge-primary';
}

export default function Quotations() {
  const { showToast, appConfirm } = useApp();
  const { busy: exportBusy, exportPdf, shareDocument } = useDocumentExport();

  const [quotations, setQuotations] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Form state
  const [quotationNumber, setQuotationNumber] = useState('');
  const [numberEdited, setNumberEdited] = useState(false);
  const [quotationDate, setQuotationDate] = useState(getToday());
  const [validUntil, setValidUntil] = useState(() => addDays(getToday(), VALID_DAYS));
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const { items, addItem, updateItem, removeItem, addProduct, resetItems } = useLineItems();
  const [notes, setNotes] = useState('');
  const [preparedBy, setPreparedBy] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const lastPreparedRef = useRef('');

  // Settings
  const [company, setCompany] = useState({});
  const [bank, setBank] = useState({});
  const [paperSize, setPaperSize] = useState('A4');
  const { fontFor, setFontFor } = usePrintFont();
  const fontPx = fontFor(paperSize);

  // Preview (a saved quotation, or the form being edited)
  const [preview, setPreview] = useState(null);

  // Convert-to-invoice guard: one conversion at a time
  const [convertingId, setConvertingId] = useState(null);
  const convertingRef = useRef(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      const [all, comp, bankSetting, lastPrepared, printSetting] = await Promise.all([
        db.quotations.toArray(),
        db.settings.get('company'),
        db.settings.get('bank'),
        db.settings.get('lastPreparedBy'),
        db.settings.get('printSettings'),
      ]);
      setQuotations(all.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))));
      setCompany(comp?.value || {});
      setBank(bankSetting?.value || {});
      lastPreparedRef.current = lastPrepared?.value || '';
      // Quotations print on full sheets; the receipt-printer sizes don't apply.
      const ps = printSetting?.value || {};
      const preferred = ps.quotationPaperSize || (!isThermalPaper(ps.paperSize) ? ps.paperSize : 'A4');
      setPaperSize(fullPagePaper(preferred));
    } catch (err) {
      showToast('โหลดข้อมูลไม่สำเร็จ: ' + (err?.message || err), 'error');
    }
  }

  const filtered = quotations.filter(q => {
    const s = search.toLowerCase();
    const matchSearch = !search ||
      q.quotationNumber?.toLowerCase().includes(s) ||
      q.customerName?.toLowerCase().includes(s);
    const matchStatus = statusFilter === 'all' || q.status === statusFilter;
    return matchSearch && matchStatus;
  });

  async function openNewForm() {
    let num = '';
    try { num = await getNextQuotationNumber(); } catch { num = ''; }
    const today = getToday();
    setQuotationNumber(num);
    setNumberEdited(false);
    setQuotationDate(today);
    setValidUntil(addDays(today, VALID_DAYS));
    setCustomerSearch('');
    setCustomerPhone('');
    setSelectedCustomer(null);
    resetItems();
    setNotes('');
    setPreparedBy(lastPreparedRef.current);
    setEditingId(null);
    setFormKey(k => k + 1);
    setShowForm(true);
  }

  // Open an existing quotation in the form for editing. Older quotations
  // didn't store the customer's tax ID/branch/shop — fill them from the
  // customer record.
  async function openEdit(qt) {
    let cust = null;
    if (qt.customerId != null) {
      try { cust = await db.customers.get(qt.customerId); } catch { cust = null; }
    }
    setEditingId(qt.id);
    setQuotationNumber(qt.quotationNumber || '');
    setNumberEdited(true); // keep its number — don't reserve a new one
    setQuotationDate(qt.date || getToday());
    setValidUntil(qt.validUntil || addDays(qt.date || getToday(), VALID_DAYS));
    setCustomerSearch(qt.customerName || '');
    setCustomerPhone(qt.customerPhone || '');
    setSelectedCustomer(qt.customerId != null ? {
      ...(cust || {}),
      id: qt.customerId,
      name: qt.customerName || cust?.name || '',
      shopName: qt.customerShopName || cust?.shopName || '',
      address: qt.customerAddress || cust?.address || '',
      phone: qt.customerPhone || cust?.phone || '',
      taxId: qt.customerTaxId || cust?.taxId || '',
      branchCode: qt.customerBranchCode || cust?.branchCode || '',
    } : null);
    resetItems(qt.items || []);
    setNotes(qt.notes || '');
    setPreparedBy(qt.preparedBy || '');
    setFormKey(k => k + 1);
    setShowForm(true);
  }

  function changeCustomerQuery(value) {
    setCustomerSearch(value);
    setSelectedCustomer(null);
  }

  function selectCustomer(customer) {
    setSelectedCustomer(customer);
    setCustomerSearch(customer.name || '');
    setCustomerPhone(customer.phone || '');
  }

  const totals = calculateInvoiceTotals({ items, docType: 'quotation' });

  // The form as a quotation record (for saving and for the preview).
  function formRecord() {
    return {
      quotationNumber: quotationNumber.trim(),
      date: quotationDate,
      validUntil,
      customerId: selectedCustomer?.id ?? null,
      customerName: selectedCustomer?.name || customerSearch.trim(),
      customerShopName: selectedCustomer?.shopName || '',
      customerAddress: selectedCustomer?.address || '',
      customerTaxId: selectedCustomer?.taxId || '',
      customerBranchCode: selectedCustomer?.branchCode || '',
      customerPhone: customerPhone.trim() || selectedCustomer?.phone || '',
      items: documentItems(items),
      subtotal: totals.subtotal,
      grandTotal: totals.subtotal,
      preparedBy,
      notes,
      company: { ...company },
    };
  }

  async function handleSave() {
    if (saving) return;
    const problem = findItemProblem(items);
    if (problem) {
      showToast(itemProblemMessage(problem), 'error');
      return;
    }
    if (!quotationNumber.trim()) {
      showToast('กรุณากรอกเลขที่ใบเสนอราคา', 'error');
      return;
    }
    if (validUntil && quotationDate && validUntil < quotationDate) {
      showToast('วันที่ "ใช้ได้ถึง" ต้องไม่ก่อนวันที่ของใบเสนอราคา', 'error');
      return;
    }
    // Quotations need a recipient — confirm before saving a nameless one.
    if (!selectedCustomer && !customerSearch.trim()) {
      const ok = await appConfirm('ยังไม่ได้ระบุชื่อลูกค้า ต้องการบันทึกใบเสนอราคาโดยไม่มีลูกค้าหรือไม่?', { okLabel: 'บันทึกต่อ' });
      if (!ok) return;
    }
    setSaving(true);
    try {
      // Duplicate-number guard (both manual numbers and the auto series).
      const existing = await db.quotations.toArray();
      let finalNumber = quotationNumber.trim();
      if (!editingId && !numberEdited) {
        finalNumber = await reserveDocumentNumber('quotation');
        let guard = 0;
        while (existing.some(q => q.quotationNumber === finalNumber) && guard++ < 500) {
          finalNumber = await reserveDocumentNumber('quotation');
        }
      } else {
        const dup = existing.some(q => q.quotationNumber === finalNumber && q.id !== editingId);
        if (dup) {
          showToast(`เลขที่ "${finalNumber}" ถูกใช้ไปแล้ว — กรุณาใช้เลขอื่น`, 'error');
          setSaving(false);
          return;
        }
      }

      const data = { ...formRecord(), quotationNumber: finalNumber };
      await db.settings.put({ key: 'lastPreparedBy', value: preparedBy });
      lastPreparedRef.current = preparedBy;

      if (editingId) {
        // Editing must NOT reset the status or reorder the list — keep the
        // existing status/createdAt and stamp updatedAt instead.
        await db.quotations.update(editingId, { ...data, updatedAt: new Date().toISOString() });
        showToast('แก้ไขใบเสนอราคาสำเร็จ');
      } else {
        await db.quotations.add({
          ...data,
          status: 'pending', // pending, accepted, rejected, converted
          createdAt: new Date().toISOString(),
        });
        showToast('บันทึกใบเสนอราคาสำเร็จ');
      }
      setShowForm(false);
      loadData();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  // Quotation → receipt. Asks first, runs once (a double click used to issue
  // two receipts and deduct stock twice), and re-checks the saved status so a
  // quotation can't be converted twice from two windows.
  async function convertToInvoice(qt) {
    if (convertingRef.current) return;
    const ok = await appConfirm(
      `แปลงใบเสนอราคา ${qt.quotationNumber} เป็นใบเสร็จ?\nระบบจะออกเลขที่ใบเสร็จใหม่ (สถานะ "ค้างชำระ") และตัดสต็อคของรายการสินค้า`,
      { okLabel: 'แปลงเป็นใบเสร็จ' });
    if (!ok || convertingRef.current) return;
    convertingRef.current = true;
    setConvertingId(qt.id);
    try {
      const fresh = await db.quotations.get(qt.id);
      if (!fresh) {
        showToast('ไม่พบใบเสนอราคานี้แล้ว', 'error');
        return;
      }
      if (fresh.status === 'converted') {
        showToast(`ใบเสนอราคา ${fresh.quotationNumber} ถูกแปลงเป็นใบเสร็จไปแล้ว`, 'warning');
        return;
      }
      const bankSetting = await db.settings.get('bank');

      // Reserve a number, skipping any already used by manual documents.
      const existingInvoices = await db.invoices.toArray();
      let invNum = await reserveDocumentNumber('invoice');
      let guard = 0;
      while (existingInvoices.some(i => i.invoiceNumber === invNum) && guard++ < 500) {
        invNum = await reserveDocumentNumber('invoice');
      }

      const qtItems = fresh.items || [];
      const total = roundMoney(fresh.grandTotal ?? fresh.subtotal ?? 0);
      const now = new Date().toISOString();
      await db.transaction('rw', db.invoices, db.quotations, db.settings, db.products, db.stockLogs, async () => {
        await db.invoices.add({
          invoiceNumber: invNum,
          date: getToday(),
          type: 'receipt',
          customerId: fresh.customerId ?? null,
          customerName: fresh.customerName || '',
          customerAddress: fresh.customerAddress || '',
          customerPhone: fresh.customerPhone || '',
          customerTaxId: fresh.customerTaxId || '',
          customerBranchCode: fresh.customerBranchCode || '',
          customerShopName: fresh.customerShopName || '',
          items: qtItems,
          subtotal: roundMoney(fresh.subtotal ?? total),
          billDiscount: 0,
          vatRate: 0,
          vatIncluded: false,
          preVatAmount: total,
          vatAmount: 0,
          grandTotal: total,
          whtEnabled: false,
          whtRate: 0,
          whtAmount: 0,
          netPayable: total,
          preparedBy: fresh.preparedBy || '',
          paymentMethod: 'cash',
          cashReceived: 0,
          changeDue: 0,
          status: 'unpaid',
          paymentNote: '',
          notes: [`จากใบเสนอราคา ${fresh.quotationNumber}`, fresh.notes].filter(Boolean).join(' · '),
          company: fresh.company || {},
          bank: bankSetting?.value || {},
          fromQuotation: fresh.quotationNumber,
          createdAt: now,
        });

        // Deduct stock exactly like a directly-created invoice would.
        for (const item of qtItems.filter(i => i.productId)) {
          await updateStock(item.productId, toNumber(item.quantity), 'sale',
            `ใบเสร็จ ${invNum} (จาก ${fresh.quotationNumber})`);
        }

        await db.quotations.update(fresh.id, { status: 'converted' });
      });

      showToast(`แปลงเป็นใบเสร็จ ${invNum} สำเร็จ`);
      loadData();
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    } finally {
      convertingRef.current = false;
      setConvertingId(null);
    }
  }

  async function updateStatus(qt, status) {
    await db.quotations.update(qt.id, { status });
    showToast(`เปลี่ยนสถานะเป็น "${statusLabel(status)}" สำเร็จ`);
    loadData();
  }

  async function handleDelete(qt) {
    if (await appConfirm(`ต้องการลบใบเสนอราคา ${qt.quotationNumber}?`, { danger: true, okLabel: 'ลบ' })) {
      await db.quotations.delete(qt.id);
      showToast('ลบสำเร็จ');
      loadData();
    }
  }

  // ---- Printing / PDF ----------------------------------------------------

  async function changePaperSize(size) {
    const next = fullPagePaper(size);
    setPaperSize(next);
    const cur = (await db.settings.get('printSettings'))?.value || {};
    await db.settings.put({ key: 'printSettings', value: { ...cur, quotationPaperSize: next } });
  }

  function printData(qt) {
    return quotationToPrintData(qt, { bank });
  }

  function documentOptions(qt) {
    const name = `ใบเสนอราคา ${qt.quotationNumber || ''}`.trim();
    return {
      html: buildQuotationPrintHtml({ data: printData(qt), paperSize, fontPx, title: name }),
      filename: pdfFileName('ใบเสนอราคา', qt.quotationNumber),
      title: name,
    };
  }

  function handlePrint(qt) {
    printHtml(documentOptions(qt).html);
  }

  function handlePdf(qt) {
    exportPdf(documentOptions(qt));
  }

  function handleShare(qt) {
    const opts = documentOptions(qt);
    const text = `${opts.title}\nลูกค้า: ${qt.customerName || '-'}\nยอดรวม: ${formatNumber(qt.grandTotal)} บาท\nใช้ได้ถึง: ${formatDateThai(qt.validUntil)}`;
    shareDocument({
      ...opts,
      text: `${opts.title} ยอด ${formatNumber(qt.grandTotal)} บาท`,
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

  // Preview of the form before saving (same item checks as saving).
  function previewForm() {
    const problem = findItemProblem(items);
    if (problem) {
      showToast(itemProblemMessage(problem), 'error');
      return;
    }
    setPreview(formRecord());
  }

  const previewModal = (
    <Modal
      isOpen={!!preview}
      onClose={() => setPreview(null)}
      title={preview ? `ใบเสนอราคา ${preview.quotationNumber || ''}` : ''}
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
  );

  // === FORM ===
  if (showForm) {
    return (
      <>
        <Header
          title={editingId ? 'แก้ไขใบเสนอราคา' : 'สร้างใบเสนอราคาใหม่'}
          subtitle={quotationNumber}
          actions={
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button className="btn btn-outline" onClick={() => setShowForm(false)}>ยกเลิก</button>
              <button className="btn btn-outline" onClick={previewForm}><Eye size={18} /> ดูตัวอย่าง</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                <Save size={18} /> {saving ? 'กำลังบันทึก...' : 'บันทึก'}
              </button>
            </div>
          }
        />
        <div className="page-content">
          <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'grid', gap: '20px' }}>
            {/* Header info */}
            <div className="card">
              <div className="card-body">
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">เลขที่ใบเสนอราคา</label>
                    <input
                      type="text"
                      className="form-input"
                      value={quotationNumber}
                      onChange={e => { setQuotationNumber(e.target.value); setNumberEdited(true); }}
                      style={{ fontFamily: 'var(--font-en)', fontWeight: 700 }}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">วันที่</label>
                    <ThaiDateInput value={quotationDate} onChange={setQuotationDate} aria-label="วันที่" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">ใช้ได้ถึง</label>
                    <ThaiDateInput value={validUntil} onChange={setValidUntil} aria-label="ใช้ได้ถึง" />
                  </div>
                </div>
              </div>
            </div>

            <CustomerPicker
              key={`customer-${formKey}`}
              query={customerSearch}
              onQueryChange={changeCustomerQuery}
              selected={selectedCustomer}
              onSelect={selectCustomer}
              phone={customerPhone}
              onPhoneChange={setCustomerPhone}
              label="ชื่อลูกค้า"
              placeholder="พิมพ์ชื่อลูกค้า, ชื่อร้าน, หรือเบอร์โทร..."
            />

            <LineItemsCard
              key={`items-${formKey}`}
              title="📦 รายการ"
              items={items}
              onAdd={addItem}
              onUpdate={updateItem}
              onRemove={removeItem}
              onProduct={addProduct}
            >
              <div style={{ padding: '16px 24px', borderTop: '2px solid var(--color-gray-200)', textAlign: 'right' }}>
                <div style={{ fontSize: '18px', fontWeight: 800 }}>รวมทั้งสิ้น: {formatNumber(totals.subtotal)} บาท</div>
                <div style={{ fontSize: '12px', color: 'var(--color-gray-500)' }}>({bahtText(totals.subtotal)})</div>
              </div>
            </LineItemsCard>

            {/* Notes */}
            <div className="card">
              <div className="card-body">
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">ผู้จัดทำ</label>
                    <input type="text" className="form-input" value={preparedBy} onChange={e => setPreparedBy(e.target.value)} placeholder="ชื่อผู้จัดทำ" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">หมายเหตุ / เงื่อนไข</label>
                    <textarea className="form-textarea" value={notes} onChange={e => setNotes(e.target.value)} placeholder="เงื่อนไข / หมายเหตุ เช่น ยืนราคา 30 วัน, มัดจำ 50%" rows={2} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {previewModal}
      </>
    );
  }

  // === LIST VIEW ===
  return (
    <>
      <Header
        title="ใบเสนอราคา"
        subtitle={`ทั้งหมด ${quotations.length} ใบ`}
        actions={<button className="btn btn-primary" onClick={openNewForm}><FilePlus size={18} /> สร้างใบเสนอราคา</button>}
      />
      <div className="page-content">
        <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
          <div className="search-wrapper" style={{ flex: 1, minWidth: '250px', maxWidth: '400px' }}>
            <Search size={18} />
            <input type="text" className="search-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="ค้นหาเลขที่ / ชื่อลูกค้า..." />
          </div>
          <select className="form-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ width: '160px' }}>
            <option value="all">ทุกสถานะ</option>
            <option value="pending">รอตอบรับ</option>
            <option value="accepted">ตอบรับแล้ว</option>
            <option value="rejected">ปฏิเสธ</option>
            <option value="converted">แปลงแล้ว</option>
          </select>
        </div>

        <div className="card">
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>เลขที่</th>
                  <th>วันที่</th>
                  <th>ลูกค้า</th>
                  <th>ใช้ได้ถึง</th>
                  <th className="text-right">ยอดรวม</th>
                  <th className="text-center">สถานะ</th>
                  <th className="text-center">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length > 0 ? filtered.map(qt => (
                  <tr key={qt.id}>
                    <td style={{ fontFamily: 'var(--font-en)', fontWeight: 700, color: 'var(--color-primary-600)' }}>{qt.quotationNumber}</td>
                    <td>{formatDateShort(qt.date)}</td>
                    <td style={{ fontWeight: 600 }}>{qt.customerName || '-'}</td>
                    <td>{formatDateShort(qt.validUntil)}</td>
                    <td className="text-right text-bold text-mono">{formatNumber(qt.grandTotal)}</td>
                    <td className="text-center"><span className={`badge ${statusBadge(qt.status)}`}>{statusLabel(qt.status)}</span></td>
                    <td className="text-center">
                      <div style={{ display: 'flex', justifyContent: 'center', gap: '4px' }}>
                        {qt.status === 'pending' && (
                          <>
                            <button className="btn btn-ghost btn-sm" onClick={() => updateStatus(qt, 'accepted')} title="ตอบรับ"><CheckCircle size={16} /></button>
                            <button className="btn btn-ghost btn-sm" onClick={() => updateStatus(qt, 'rejected')} title="ปฏิเสธ"><XCircle size={16} /></button>
                          </>
                        )}
                        {(qt.status === 'accepted' || qt.status === 'pending') && (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => convertToInvoice(qt)}
                            disabled={convertingId != null}
                            title="แปลงเป็นใบเสร็จ"
                          >
                            <ArrowRight size={16} />
                          </button>
                        )}
                        {qt.status !== 'converted' && (
                          <button className="btn btn-ghost btn-sm" onClick={() => openEdit(qt)} title="แก้ไข"><Edit2 size={16} /></button>
                        )}
                        <button className="btn btn-ghost btn-sm" onClick={() => setPreview(qt)} title="ดู / PDF"><Eye size={16} /></button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setPreview(qt)} title="พิมพ์"><Printer size={16} /></button>
                        <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(qt)} title="ลบ"><Trash2 size={16} /></button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan="7">
                    <div className="empty-state">
                      <FileText size={48} />
                      <p className="empty-state-title">ไม่พบใบเสนอราคา</p>
                      <p className="empty-state-text">{search ? 'ลองค้นหาด้วยคำอื่น' : 'สร้างใบเสนอราคาใบแรกของคุณ'}</p>
                    </div>
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {previewModal}
    </>
  );
}

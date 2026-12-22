import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Header from '../components/Layout/Header';
import Modal from '../components/Common/Modal';
import PaperSizeSelect from '../components/Common/PaperSizeSelect';
import InvoiceInfoCard from '../components/Invoice/InvoiceInfoCard';
import CustomerPicker from '../components/Invoice/CustomerPicker';
import LineItemsCard from '../components/Invoice/LineItemsCard';
import InvoiceSummary from '../components/Invoice/InvoiceSummary';
import PaymentCard from '../components/Invoice/PaymentCard';
import PrintPreviewPanel from '../components/Print/PrintPreviewPanel';
import { docTitles } from '../components/Print/InvoicePrintLayout';
import { db, getNextInvoiceNumber, getNextCustomerCode, updateStock, reserveDocumentNumber } from '../db/database';
import { useApp } from '../context/AppContext';
import { useLineItems } from '../hooks/useLineItems';
import { useDocumentExport } from '../hooks/useDocumentExport';
import { usePrintFont } from '../hooks/usePrintFont';
import { formatNumber, formatDateThai, getToday, isValidThaiTaxId } from '../utils/helpers';
import { calculateInvoiceTotals, documentItems, findItemProblem, itemProblemMessage, toNumber } from '../utils/invoiceCalc';
import { printHtml } from '../utils/print';
import { buildInvoiceHtmlForPaper, pdfFileName } from '../utils/invoicePrintDocument';
import { Printer, FileDown, Eye, Save, Share2 } from 'lucide-react';

const DEFAULT_WHT_RATE = 3;

export default function CreateInvoice() {
  const navigate = useNavigate();
  const location = useLocation();
  const editId = location.state?.editId;
  const { showToast, appConfirm } = useApp();
  const { busy: exportBusy, exportPdf, shareDocument } = useDocumentExport();

  // The form stays locked until settings (and the invoice being edited) are
  // loaded. Typing before that used to be wiped by the reset that ran when
  // loading finished.
  const [formReady, setFormReady] = useState(false);
  // Bumped on every reset so child components drop their own state
  // (open scanner, half-typed product search, customer dropdown).
  const [formKey, setFormKey] = useState(0);
  const loadSeq = useRef(0);

  // When set, we are editing an existing invoice instead of creating a new one
  const [editingId, setEditingId] = useState(null);

  // Company & Settings
  const [company, setCompany] = useState({});
  const [bank, setBank] = useState({});
  const [invoiceSettings, setInvoiceSettings] = useState({});
  const [stockSettings, setStockSettings] = useState({ trackStock: true, showStockWarning: true });

  // Invoice Data
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [numberEdited, setNumberEdited] = useState(false); // user typed a custom number
  const [invoiceDate, setInvoiceDate] = useState(getToday());
  const [docType, setDocType] = useState('receipt');

  // Withholding tax (ภาษีหัก ณ ที่จ่าย) — customer withholds, we receive net
  const [whtEnabled, setWhtEnabled] = useState(false);
  const [whtRate, setWhtRate] = useState(DEFAULT_WHT_RATE);

  // Customer
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  // Items
  const { items, addItem, updateItem, removeItem, addProduct, resetItems } = useLineItems();

  // Preview & paper size (remembered across sessions)
  const [showPreview, setShowPreview] = useState(false);
  const [paperSize, setPaperSize] = useState('A4');
  const { fontFor, setFontFor } = usePrintFont();
  const fontPx = fontFor(paperSize);

  // Payment
  const [preparedBy, setPreparedBy] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentStatus, setPaymentStatus] = useState('paid');
  const [paymentNote, setPaymentNote] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [notes, setNotes] = useState('');

  // Bill-level discount (applied to the whole bill, before VAT)
  const [billDiscount, setBillDiscount] = useState('');

  // Save guard — prevents double-submit creating duplicate invoices
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadSettings();
    // Re-run when the user clicks "สร้างใบเสร็จ" again while this page is
    // already mounted, so a saved invoice does not keep the form in edit mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  // Any form change after a save re-enables the save button — the next save
  // updates the same document (editingId was set after the first save).
  useEffect(() => {
    if (saved) setSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, customerSearch, customerPhone, selectedCustomer, invoiceDate, docType,
      paymentMethod, paymentStatus, paymentNote, cashReceived, notes, billDiscount,
      whtEnabled, whtRate, preparedBy]);

  function resetInvoiceForm(nextNumber, lastPreparedName = '') {
    setEditingId(null);
    setInvoiceNumber(nextNumber);
    setNumberEdited(false);
    setInvoiceDate(getToday());
    setDocType('receipt');
    setWhtEnabled(false);
    setWhtRate(DEFAULT_WHT_RATE);
    setCustomerSearch('');
    setCustomerPhone('');
    setSelectedCustomer(null);
    resetItems();
    setShowPreview(false);
    setPaymentMethod('cash');
    setPaymentStatus('paid');
    setPaymentNote('');
    setCashReceived('');
    setNotes('');
    setBillDiscount('');
    setPreparedBy(lastPreparedName);
    setSaved(false);
    setSaving(false);
    setFormKey(k => k + 1);
  }

  function loadInvoiceIntoForm(inv) {
    setEditingId(inv.id);
    setInvoiceNumber(inv.invoiceNumber || '');
    setNumberEdited(true); // keep its number, don't reserve a new one
    setInvoiceDate(inv.date || getToday());
    setDocType(inv.type || 'receipt');
    setSelectedCustomer({
      id: inv.customerId, name: inv.customerName, address: inv.customerAddress,
      phone: inv.customerPhone, taxId: inv.customerTaxId,
      branchCode: inv.customerBranchCode, shopName: inv.customerShopName,
    });
    setCustomerSearch(inv.customerName || '');
    setCustomerPhone(inv.customerPhone || '');
    resetItems(inv.items || []);
    setShowPreview(false);
    setPaymentMethod(inv.paymentMethod || 'cash');
    setCashReceived(inv.cashReceived ? String(inv.cashReceived) : '');
    setPaymentStatus(inv.status || 'paid');
    setPaymentNote(inv.paymentNote || '');
    setNotes(inv.notes || '');
    setBillDiscount(inv.billDiscount ? String(inv.billDiscount) : '');
    setPreparedBy(inv.preparedBy || '');
    setWhtEnabled(!!inv.whtEnabled);
    setWhtRate(inv.whtRate || DEFAULT_WHT_RATE);
    setSaved(false);
    setSaving(false);
    setFormKey(k => k + 1);
  }

  async function loadSettings() {
    const seq = ++loadSeq.current;
    setFormReady(false);
    try {
      const [companySetting, bankSetting, invSetting, lastPrepared, stockSetting, printSetting] = await Promise.all([
        db.settings.get('company'),
        db.settings.get('bank'),
        db.settings.get('invoice'),
        db.settings.get('lastPreparedBy'),
        db.settings.get('stockSettings'),
        db.settings.get('printSettings'),
      ]);
      const nextNum = await getNextInvoiceNumber();
      const inv = editId ? await db.invoices.get(editId) : null;
      // The page was opened again while this load was running — the newer
      // load wins.
      if (seq !== loadSeq.current) return;

      setCompany(companySetting?.value || {});
      setBank(bankSetting?.value || {});
      setInvoiceSettings(invSetting?.value || {});
      if (stockSetting?.value) setStockSettings(stockSetting.value);
      if (printSetting?.value?.paperSize) setPaperSize(printSetting.value.paperSize);

      if (inv) {
        loadInvoiceIntoForm(inv);
      } else {
        if (editId) showToast('ไม่พบใบเสร็จที่ต้องการแก้ไข — เปิดเป็นใบใหม่แทน', 'warning');
        resetInvoiceForm(nextNum, lastPrepared?.value || '');
      }
    } catch (err) {
      if (seq === loadSeq.current) showToast('โหลดข้อมูลไม่สำเร็จ: ' + (err?.message || err), 'error');
    } finally {
      if (seq === loadSeq.current) setFormReady(true);
    }
  }

  // Preview the next running number for the selected document type.
  async function refreshPreviewNumber(type) {
    const setting = await db.settings.get('invoice');
    if (!setting) return;
    const v = setting.value;
    if (type === 'delivery') {
      setInvoiceNumber(`${v.deliveryNotePrefix || 'DO'}-${String(v.nextDeliveryNoteNumber || 1).padStart(6, '0')}`);
    } else if (type === 'cash_bill') {
      setInvoiceNumber(`${v.cashBillPrefix || 'CSB'}-${String(v.nextCashBillNumber || 1).padStart(6, '0')}`);
    } else {
      setInvoiceNumber(`${v.prefix || 'INV'}-${String(v.nextNumber || 1).padStart(6, '0')}`);
    }
  }

  function changeDocType(type) {
    setDocType(type);
    if (!numberEdited && !editingId) refreshPreviewNumber(type);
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

  // Add a saved product as a line item (picking it again bumps the quantity)
  // and warn when it is already out of stock.
  function addProductAsItem(product) {
    addProduct(product);
    if (stockSettings.trackStock !== false && stockSettings.showStockWarning !== false &&
        product.stock != null && product.stock <= 0) {
      showToast(`"${product.name}" สต็อคหมด — เพิ่มรายการแล้ว โปรดตรวจสอบ`, 'warning');
    }
  }

  const paymentSetters = {
    paymentMethod: setPaymentMethod,
    paymentStatus: setPaymentStatus,
    preparedBy: setPreparedBy,
    whtEnabled: setWhtEnabled,
    whtRate: setWhtRate,
    cashReceived: setCashReceived,
    notes: setNotes,
  };
  function changePayment(field, value) {
    paymentSetters[field]?.(value);
  }

  // Calculations — every figure rounded to satang so the printed amounts add
  // up exactly (see utils/invoiceCalc).
  const totals = calculateInvoiceTotals({
    items,
    billDiscount,
    docType,
    vatRate: invoiceSettings.vatRate,
    includeVat: invoiceSettings.includeVat === true,
    whtEnabled,
    whtRate,
    cashReceived,
  });
  const docItems = documentItems(items);

  const invoicePrintData = {
    invoiceNumber, invoiceDate, docType,
    customer: selectedCustomer
      ? { ...selectedCustomer, phone: customerPhone || selectedCustomer.phone || '' }
      : { name: customerSearch, phone: customerPhone },
    items: docItems,
    subtotal: totals.subtotal,
    billDiscount: totals.billDiscount,
    vatRate: totals.vatRate,
    vatIncluded: totals.vatIncluded,
    preVatAmount: totals.preVatAmount,
    vatAmount: totals.vatAmount,
    grandTotal: totals.grandTotal,
    whtEnabled,
    whtRate: totals.whtRate,
    whtAmount: totals.whtAmount,
    netPayable: totals.netPayable,
    preparedBy, paymentMethod, paymentStatus,
    cashReceived: paymentMethod === 'cash' ? totals.cashReceived : 0,
    changeDue: paymentMethod === 'cash' ? totals.changeDue : 0,
    notes, company, bank,
  };

  // Shown before printing/exporting: the same item checks as saving, so an
  // unfinished bill isn't printed by accident.
  function checkItems() {
    const problem = findItemProblem(items);
    if (problem) {
      showToast(itemProblemMessage(problem), 'error');
      return false;
    }
    return true;
  }

  // Save invoice
  async function handleSave(andPrint = false) {
    if (!formReady) return;
    // Block re-entry: already saving, or this document was already saved.
    if (saving || saved) {
      if (saved && andPrint) setShowPreview(true);
      return;
    }
    if (!checkItems()) return;

    if (!invoiceNumber.trim()) {
      showToast('กรุณากรอกเลขที่เอกสาร', 'error');
      return;
    }

    // Full tax invoices must be complete & valid (Revenue Dept. ม.86/4).
    if (docType === 'tax_invoice') {
      if (!isValidThaiTaxId(company.taxId)) {
        showToast('ออกใบกำกับภาษีไม่ได้: กรุณากรอกเลขผู้เสียภาษีของบริษัทให้ถูกต้อง (ตั้งค่า → ข้อมูลบริษัท)', 'error');
        return;
      }
      const buyerTaxId = selectedCustomer?.taxId || '';
      if (!isValidThaiTaxId(buyerTaxId)) {
        showToast('ออกใบกำกับภาษีไม่ได้: เลขผู้เสียภาษีของลูกค้าไม่ถูกต้อง/ไม่ครบ 13 หลัก', 'error');
        return;
      }
      if (!(selectedCustomer?.address || '').trim()) {
        showToast('ออกใบกำกับภาษีไม่ได้: ต้องมีที่อยู่ของลูกค้า', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      // Save prepared by name for next time
      await db.settings.put({ key: 'lastPreparedBy', value: preparedBy });

      // Delivery notes do NOT touch stock: stock is deducted only by the sales
      // document (receipt/tax invoice). Issuing ใบส่งของ + ใบเสร็จ for the same
      // goods previously deducted twice.
      const deductions = docType === 'delivery' ? [] : docItems.filter(i => i.productId);

      // Warn (don't block) when selling more than the tracked stock on hand.
      if (stockSettings.trackStock !== false && stockSettings.showStockWarning !== false && !editingId) {
        const shortages = [];
        for (const item of deductions) {
          const product = await db.products.get(item.productId);
          if (product && product.stock != null && toNumber(item.quantity) > product.stock) {
            shortages.push(`• ${product.name} — สั่ง ${item.quantity} แต่คงเหลือ ${product.stock}`);
          }
        }
        if (shortages.length > 0) {
          const ok = await appConfirm(
            `สต็อคไม่พอสำหรับรายการต่อไปนี้:\n${shortages.join('\n')}\nต้องการบันทึกต่อหรือไม่? (สต็อคจะถูกตัดจนเหลือ 0)`,
            { okLabel: 'บันทึกต่อ' });
          if (!ok) { setSaving(false); return; }
        }
      }

      // Duplicate-number guard — duplicate เลขที่ใบกำกับภาษี is a compliance
      // violation, so both manual numbers and auto-reserved ones are checked.
      const existingInvoices = await db.invoices.toArray();
      let finalNumber = invoiceNumber.trim();
      let savedId = editingId;

      if (!editingId && !numberEdited) {
        // Reserve atomically; skip numbers already burned by a manually-typed
        // document so the auto series can never collide with one.
        const kind = docType === 'delivery' ? 'delivery' : docType === 'cash_bill' ? 'cash_bill' : 'invoice';
        finalNumber = await reserveDocumentNumber(kind);
        let guard = 0;
        while (existingInvoices.some(i => i.invoiceNumber === finalNumber) && guard++ < 500) {
          finalNumber = await reserveDocumentNumber(kind);
        }
      } else {
        const dup = existingInvoices.some(i =>
          i.invoiceNumber === finalNumber && i.id !== editingId);
        if (dup) {
          showToast(`เลขที่ "${finalNumber}" ถูกใช้ไปแล้ว — กรุณาใช้เลขอื่น`, 'error');
          setSaving(false);
          return;
        }
      }

      // Write the invoice + adjust stock together.
      await db.transaction('rw', db.invoices, db.settings, db.products, db.stockLogs, async () => {
        const invoiceData = {
          invoiceNumber: finalNumber,
          date: invoiceDate,
          type: docType,
          customerId: selectedCustomer?.id || null,
          customerName: selectedCustomer?.name || customerSearch.trim(),
          customerAddress: selectedCustomer?.address || '',
          customerPhone: customerPhone || selectedCustomer?.phone || '',
          customerTaxId: selectedCustomer?.taxId || '',
          customerBranchCode: selectedCustomer?.branchCode || '',
          customerShopName: selectedCustomer?.shopName || '',
          items: docItems,
          subtotal: totals.subtotal,
          billDiscount: totals.billDiscount,
          vatRate: totals.vatRate,
          vatIncluded: totals.vatIncluded,
          preVatAmount: totals.preVatAmount,
          vatAmount: totals.vatAmount,
          grandTotal: totals.grandTotal,
          whtEnabled,
          whtRate: totals.whtRate,
          whtAmount: totals.whtAmount,
          netPayable: totals.netPayable,
          preparedBy,
          paymentMethod,
          cashReceived: paymentMethod === 'cash' ? totals.cashReceived : 0,
          changeDue: paymentMethod === 'cash' ? totals.changeDue : 0,
          status: paymentStatus,
          paymentNote,
          notes,
          company: { ...company },
          bank: { ...bank },
          createdAt: new Date().toISOString(),
        };

        if (editingId) {
          // Editing: keep the number, update fields, leave stock untouched
          // (stock was already deducted when the invoice was first created).
          // eslint-disable-next-line no-unused-vars
          const { createdAt, ...fields } = invoiceData;
          await db.invoices.update(editingId, { ...fields, updatedAt: new Date().toISOString() });
        } else {
          savedId = await db.invoices.add(invoiceData);
          for (const item of deductions) {
            await updateStock(item.productId, toNumber(item.quantity), 'sale', `ใบเสร็จ ${finalNumber}`);
          }
        }
      });

      // Further edits on this screen now UPDATE the saved document instead of
      // being locked out behind a disabled "บันทึกแล้ว" button.
      if (!editingId && savedId != null) setEditingId(savedId);

      setInvoiceNumber(finalNumber);

      // Record customer + purchase time for NEW invoices only (editing an old
      // invoice shouldn't re-stamp the customer's last-purchase time).
      const purchaseTime = new Date().toISOString();
      const phone = customerPhone.trim();
      if (editingId) {
        // Editing an existing invoice — leave customer records as-is.
      } else if (selectedCustomer) {
        // Returning customer — refresh last-purchase time, backfill phone if empty.
        await db.customers.update(selectedCustomer.id, {
          lastPurchaseAt: purchaseTime,
          ...(!selectedCustomer.phone && phone ? { phone } : {}),
        });
      } else if (customerSearch.trim()) {
        const name = customerSearch.trim();
        const exists = await db.customers.where('name').equals(name).first();
        if (exists) {
          await db.customers.update(exists.id, {
            lastPurchaseAt: purchaseTime,
            ...(!exists.phone && phone ? { phone } : {}),
          });
        } else if (await appConfirm(`ต้องการบันทึก "${name}" เป็นลูกค้าใหม่หรือไม่?`, { okLabel: 'บันทึกลูกค้า' })) {
          await db.customers.add({
            code: await getNextCustomerCode(),
            name,
            phone,
            createdAt: purchaseTime,
            lastPurchaseAt: purchaseTime,
          });
        }
      }

      setSaved(true);
      showToast(editingId ? 'แก้ไขใบเสร็จสำเร็จ' : 'บันทึกใบเสร็จสำเร็จ');

      if (andPrint) {
        setShowPreview(true);
      } else {
        navigate('/invoices');
      }
    } catch (err) {
      showToast('เกิดข้อผิดพลาด: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const [docTitle] = docTitles(docType);
  const documentName = `${docTitle} ${invoiceNumber}`.trim();

  // Print on the chosen paper: 58/80mm slip or a full sheet layout at the
  // text size picked in the preview, paginated by measured height so
  // nothing runs off the page.
  function doPrint(size = paperSize) {
    if (!checkItems()) return;
    printHtml(buildInvoiceHtmlForPaper(invoicePrintData, size, { fontPx: fontFor(size) }));
  }

  // Save straight to a PDF file (no print dialog). Tax invoices get the
  // original only — the PDF is what goes to the customer.
  function handlePdf() {
    if (!checkItems()) return;
    exportPdf({
      html: buildInvoiceHtmlForPaper(invoicePrintData, paperSize, { withCopy: false, fontPx }),
      filename: pdfFileName(docTitle, invoiceNumber),
      title: documentName,
    });
  }

  // Text summary — shared when the device can't share files.
  function shareText() {
    const text = `${docTitle} ${invoiceNumber}\nลูกค้า: ${selectedCustomer?.name || customerSearch || '-'}\nยอดรวม: ${formatNumber(totals.grandTotal)} บาท\nวันที่: ${formatDateThai(invoiceDate)}`;
    if (navigator.share) {
      navigator.share({ title: documentName, text }).catch(() => {});
    } else if (window.__TAURI_INTERNALS__ || !window.open) {
      // Desktop app: window.open is unavailable — copy the text instead.
      navigator.clipboard?.writeText(text)
        .then(() => showToast('คัดลอกข้อความแล้ว — วางส่งใน LINE ได้เลย'))
        .catch(() => showToast('คัดลอกไม่สำเร็จ', 'error'));
    } else {
      window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, '_blank');
    }
  }

  // Share the bill as a PDF file (LINE, e-mail… via the share sheet); falls
  // back to the text summary where files can't be shared.
  function handleShare() {
    if (!checkItems()) return;
    shareDocument({
      html: buildInvoiceHtmlForPaper(invoicePrintData, paperSize, { withCopy: false, fontPx }),
      filename: pdfFileName(docTitle, invoiceNumber),
      title: documentName,
      text: `${documentName} ยอด ${formatNumber(totals.payable)} บาท`,
      fallback: shareText,
    });
  }

  // Remember the paper-size choice across sessions.
  async function changePaperSize(size) {
    setPaperSize(size);
    const cur = (await db.settings.get('printSettings'))?.value || {};
    await db.settings.put({ key: 'printSettings', value: { ...cur, paperSize: size } });
  }

  const pdfLabel = exportBusy === 'pdf' ? 'กำลังสร้าง PDF...' : 'PDF';

  return (
    <>
      <Header
        title={editingId ? 'แก้ไขใบเสร็จ' : 'สร้างใบเสร็จ'}
        subtitle={invoiceNumber}
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <PaperSizeSelect value={paperSize} onChange={changePaperSize} />
            <button className="btn btn-outline btn-sm" onClick={() => setShowPreview(true)} disabled={!formReady}>
              <Eye size={16} /> ดูตัวอย่าง
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => setShowPreview(true)} title="พิมพ์ตามขนาดที่เลือก" disabled={!formReady}>
              <Printer size={16} /> พิมพ์
            </button>
            <button className="btn btn-outline btn-sm" onClick={handlePdf} title="บันทึกเป็นไฟล์ PDF" disabled={!formReady || !!exportBusy}>
              <FileDown size={16} /> {pdfLabel}
            </button>
            <button className="btn btn-outline btn-sm" onClick={handleShare} title="แชร์เป็นไฟล์ PDF" disabled={!formReady || !!exportBusy}>
              <Share2 size={16} /> {exportBusy === 'share' ? 'กำลังเตรียม...' : 'แชร์'}
            </button>
            <button className="btn btn-accent" onClick={() => handleSave(true)} disabled={!formReady || saving}>
              <Printer size={18} /> {saved ? 'พิมพ์' : (saving ? 'กำลังบันทึก...' : 'บันทึก & พิมพ์')}
            </button>
            <button className="btn btn-primary" onClick={() => handleSave(false)} disabled={!formReady || saving || saved}>
              <Save size={18} /> {saved ? 'บันทึกแล้ว' : (saving ? 'กำลังบันทึก...' : 'บันทึก')}
            </button>
          </div>
        }
      />

      <div className="page-content">
        <fieldset className="form-fieldset" disabled={!formReady} aria-busy={!formReady}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '20px', maxWidth: '1100px', margin: '0 auto' }}>
            <InvoiceInfoCard
              docType={docType}
              onDocTypeChange={changeDocType}
              number={invoiceNumber}
              onNumberChange={value => { setInvoiceNumber(value); setNumberEdited(true); }}
              date={invoiceDate}
              onDateChange={setInvoiceDate}
            />

            <CustomerPicker
              key={`customer-${formKey}`}
              query={customerSearch}
              onQueryChange={changeCustomerQuery}
              selected={selectedCustomer}
              onSelect={selectCustomer}
              phone={customerPhone}
              onPhoneChange={setCustomerPhone}
            />

            <LineItemsCard
              key={`items-${formKey}`}
              items={items}
              onAdd={addItem}
              onUpdate={updateItem}
              onRemove={removeItem}
              onProduct={addProductAsItem}
            >
              <InvoiceSummary
                totals={totals}
                docType={docType}
                billDiscount={billDiscount}
                onBillDiscountChange={setBillDiscount}
                whtEnabled={whtEnabled}
              />
            </LineItemsCard>

            <PaymentCard
              value={{ paymentMethod, paymentStatus, preparedBy, whtEnabled, whtRate, cashReceived, notes }}
              onChange={changePayment}
              totals={totals}
              bank={bank}
            />
          </div>
        </fieldset>
      </div>

      {/* Preview Modal */}
      <Modal
        isOpen={showPreview}
        onClose={() => setShowPreview(false)}
        title="ตัวอย่างใบเสร็จ"
        size="xl"
        footer={
          <>
            <button className="btn btn-outline" onClick={() => setShowPreview(false)}>ปิด</button>
            <button className="btn btn-outline" onClick={handlePdf} disabled={!!exportBusy} title="บันทึกเป็นไฟล์ PDF">
              <FileDown size={18} /> {exportBusy === 'pdf' ? 'กำลังสร้าง PDF...' : 'บันทึก PDF'}
            </button>
            <button className="btn btn-accent" onClick={() => doPrint()}>
              <Printer size={18} /> พิมพ์ ({paperSize})
            </button>
          </>
        }
      >
        {showPreview && (
          <PrintPreviewPanel
            html={buildInvoiceHtmlForPaper(invoicePrintData, paperSize, { fontPx })}
            paperSize={paperSize}
            onPaperSizeChange={changePaperSize}
            fontPx={fontPx}
            onFontPxChange={px => setFontFor(paperSize, px)}
          />
        )}
      </Modal>
    </>
  );
}

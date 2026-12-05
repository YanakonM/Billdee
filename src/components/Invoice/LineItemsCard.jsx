import { lazy, Suspense, useState } from 'react';
import { Plus, ScanBarcode } from 'lucide-react';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import ProductQuickAdd from './ProductQuickAdd';
import LineItemsTable from './LineItemsTable';

const BarcodeScanner = lazy(() => import('../Scanner/BarcodeScanner'));

// "Items" card shared by the invoice and quotation forms: barcode scanner,
// product quick-search, the editable rows and (as children) the totals.
export default function LineItemsCard({
  title = '📦 รายการสินค้า / บริการ',
  items, onAdd, onUpdate, onRemove, onProduct,
  addLabel = 'เพิ่มรายการ',
  children,
}) {
  const { showToast } = useApp();
  const [showScanner, setShowScanner] = useState(false);

  async function handleScan(barcode) {
    let product = null;
    try {
      product = await db.products.where('barcode').equals(barcode).first();
    } catch { product = null; }
    if (product) {
      onProduct(product);
      setShowScanner(false);
      showToast(`เพิ่ม "${product.name}" สำเร็จ`);
    } else {
      showToast(`ไม่พบสินค้าบาร์โค้ด: ${barcode}`, 'warning');
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">{title}</h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setShowScanner(s => !s)}>
            <ScanBarcode size={16} /> สแกน
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={onAdd}>
            <Plus size={16} /> {addLabel}
          </button>
        </div>
      </div>
      <div className="card-body" style={{ padding: 0 }}>
        {showScanner && (
          <div style={{ padding: '16px', borderBottom: '1px solid var(--color-gray-100)' }}>
            <Suspense fallback={<div style={{ padding: '16px' }}>กำลังโหลดสแกนเนอร์...</div>}>
              <BarcodeScanner onScan={handleScan} onClose={() => setShowScanner(false)} />
            </Suspense>
          </div>
        )}

        <div style={{ padding: '16px', borderBottom: '1px solid var(--color-gray-100)' }}>
          <ProductQuickAdd onPick={onProduct} />
        </div>

        <LineItemsTable items={items} onUpdate={onUpdate} onRemove={onRemove} />

        {children}
      </div>
    </div>
  );
}

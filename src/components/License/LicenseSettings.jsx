import { useState } from 'react';
import { useLicense } from '../../license/LicenseGate';
import { licenseStatusMessage, licenseExpiryText } from '../../license/licenseMessages';
import { formatDateThai } from '../../utils/helpers';
import { useApp } from '../../context/AppContext';
import DeviceCodeBox from './DeviceCodeBox';

function Row({ label, children }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '12px', padding: '8px 0', borderBottom: '1px solid var(--color-gray-100)', fontSize: '14px' }}>
      <div style={{ color: 'var(--color-gray-500)' }}>{label}</div>
      <div style={{ fontWeight: 500 }}>{children}</div>
    </div>
  );
}

/** "ใบอนุญาตใช้งาน" tab in Settings: license details + change/renew key. */
export default function LicenseSettings() {
  const lic = useLicense();
  const { showToast } = useApp();
  const [key, setKey] = useState('');
  const [error, setError] = useState('');

  if (!lic) return null;
  const { license, deviceCode, daysLeft, activate } = lic;
  const devices = license.d || [];

  function handleChangeKey(e) {
    e.preventDefault();
    const next = activate(key);
    if (next.status === 'valid') {
      setKey('');
      setError('');
      showToast('ใช้ key ใหม่เรียบร้อยแล้ว', 'success');
    } else {
      setError(licenseStatusMessage(next));
    }
  }

  return (
    <>
      <h3 style={{ marginBottom: '20px', fontWeight: 700 }}>ใบอนุญาตใช้งาน</h3>

      <div data-testid="license-details" style={{ marginBottom: '20px' }}>
        <Row label="สถานะ">
          <span className={`badge ${daysLeft != null && daysLeft <= 14 ? 'badge-warning' : 'badge-success'}`}>ใช้งานได้</span>
        </Row>
        <Row label="ออกให้">{license.n}</Row>
        <Row label="เลขที่ license">{license.id}</Row>
        {license.p && <Row label="แพ็กเกจ">{license.p}</Row>}
        <Row label="วันที่ออก">{formatDateThai(license.i)}</Row>
        <Row label="หมดอายุ">{licenseExpiryText(license, daysLeft)}</Row>
        <Row label="ใช้กับเครื่อง">
          {devices.length === 0 ? 'ทุกเครื่อง' : devices.length === 1 ? 'เครื่องนี้เท่านั้น' : `${devices.length} เครื่อง (รวมเครื่องนี้)`}
        </Row>
      </div>

      <DeviceCodeBox code={deviceCode} />

      <form onSubmit={handleChangeKey} style={{ marginTop: '24px' }}>
        <label className="form-label" htmlFor="license-new-key">เปลี่ยน / ต่ออายุ key</label>
        <textarea
          id="license-new-key"
          className="form-textarea"
          rows={3}
          value={key}
          onChange={(e) => { setKey(e.target.value); setError(''); }}
          placeholder="วาง key ใหม่ที่ได้รับ (ขึ้นต้นด้วย BD1.)"
          spellCheck={false}
          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '13px', wordBreak: 'break-all' }}
        />
        {error && <div role="alert" className="form-error" style={{ marginTop: '6px' }}>{error}</div>}
        <div className="form-help" style={{ marginTop: '6px' }}>
          ถ้า key ใหม่ใช้ไม่ได้ ระบบจะใช้ key เดิมต่อ ไม่ล็อกโปรแกรม
        </div>
        <button type="submit" className="btn btn-primary" style={{ marginTop: '12px' }} disabled={!key.trim()}>
          ใช้ key ใหม่
        </button>
      </form>
    </>
  );
}

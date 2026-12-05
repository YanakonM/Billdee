import { useState } from 'react';
import { KeyRound, Phone, MessageCircle, Mail, Globe } from 'lucide-react';
import DeviceCodeBox from './DeviceCodeBox';
import { licenseStatusMessage } from '../../license/licenseMessages';
import { LICENSE_CONTACT } from '../../license/config';

const CONTACT_ROWS = [
  ['phone', Phone, 'โทร'],
  ['line', MessageCircle, 'LINE'],
  ['email', Mail, 'อีเมล'],
  ['website', Globe, 'เว็บไซต์'],
];

function SellerContact() {
  const rows = CONTACT_ROWS.filter(([key]) => LICENSE_CONTACT[key]);
  if (!LICENSE_CONTACT.name && rows.length === 0) return null;
  return (
    <div style={{ fontSize: '14px', color: 'var(--color-gray-600)', marginTop: '16px' }}>
      <div style={{ fontWeight: 600, marginBottom: '4px' }}>
        ติดต่อขอ key{LICENSE_CONTACT.name ? `: ${LICENSE_CONTACT.name}` : ''}
      </div>
      {rows.map(([key, Icon, label]) => (
        <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Icon size={14} /> {label} {LICENSE_CONTACT[key]}
        </div>
      ))}
    </div>
  );
}

/**
 * Full-screen lock shown until a valid key is entered.
 *   result      verifyLicense() result for the stored key
 *   deviceCode  this computer's code, for the customer to send to the seller
 *   onActivate  (key) => result
 *   devToken    test key offered in dev/e2e builds only (null in production)
 */
export default function ActivationScreen({ result, deviceCode, onActivate, devToken }) {
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const notConfigured = result.status === 'not-configured';
  // The stored key's problem (expired, other device...) until the user tries a new one.
  const notice = error || (result.status !== 'missing' ? licenseStatusMessage(result) : '');

  function submit(value) {
    const next = onActivate(value);
    if (next.status !== 'valid') setError(licenseStatusMessage(next));
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--color-gray-50)', padding: '24px',
    }}>
      <div className="card" style={{ width: '100%', maxWidth: '560px' }}>
        <div className="card-body" style={{ padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
            <KeyRound size={32} color="var(--color-primary-600)" />
            <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0 }}>เปิดใช้งาน Billdee</h1>
          </div>
          <p style={{ fontSize: '14px', color: 'var(--color-gray-600)', marginBottom: '20px' }}>
            โปรแกรมนี้ต้องใส่ key ก่อนใช้งาน ข้อมูลที่บันทึกไว้ในเครื่องยังอยู่ครบ
          </p>

          {notice && (
            <div role="alert" style={{
              background: 'var(--color-danger-50)', color: 'var(--color-danger-700)',
              border: '1px solid var(--color-danger-500)', borderRadius: 'var(--radius-md)',
              padding: '10px 14px', fontSize: '14px', marginBottom: '20px',
            }}>
              {notice}
            </div>
          )}

          {!notConfigured && (
            <>
              <DeviceCodeBox code={deviceCode} />
              <ol style={{ fontSize: '14px', color: 'var(--color-gray-700)', margin: '16px 0', paddingLeft: '20px' }}>
                <li>ส่งรหัสเครื่องด้านบนให้ผู้ขายเพื่อขอ key</li>
                <li>วาง key ที่ได้รับในช่องด้านล่าง แล้วกด "เปิดใช้งาน"</li>
              </ol>

              <form onSubmit={(e) => { e.preventDefault(); submit(key); }}>
                <label className="form-label" htmlFor="license-key-input">License key</label>
                <textarea
                  id="license-key-input"
                  className="form-textarea"
                  rows={4}
                  value={key}
                  onChange={(e) => { setKey(e.target.value); setError(''); }}
                  placeholder="วาง key ที่ได้รับ (ขึ้นต้นด้วย BD1.)"
                  spellCheck={false}
                  autoFocus
                  style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '13px', wordBreak: 'break-all' }}
                />
                <button type="submit" className="btn btn-primary w-full" style={{ marginTop: '12px', justifyContent: 'center' }}
                  disabled={!key.trim()}>
                  เปิดใช้งาน
                </button>
              </form>

              <SellerContact />

              {devToken && (
                <div style={{
                  marginTop: '20px', padding: '10px 14px', border: '1px dashed var(--color-gray-300)',
                  borderRadius: 'var(--radius-md)', fontSize: '13px', color: 'var(--color-gray-500)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
                }}>
                  <span>โหมดพัฒนา: มี key ทดสอบให้ใช้ (ไม่มีในตัวที่ build จริง)</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => submit(devToken)}>
                    ใช้ key ทดสอบ
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

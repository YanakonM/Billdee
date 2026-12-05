import { useState } from 'react';
import { Copy, Check } from 'lucide-react';

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API blocked (e.g. plain http on a LAN address): old fallback.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }
}

/** This computer's device code with a copy button. */
export default function DeviceCodeBox({ code }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (await copyText(code)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap',
      background: 'var(--color-gray-50)', border: '1px solid var(--color-gray-200)',
      borderRadius: 'var(--radius-md)', padding: '12px 14px',
    }}>
      <div style={{ flex: 1, minWidth: '200px' }}>
        <div style={{ fontSize: '12px', color: 'var(--color-gray-500)' }}>รหัสเครื่องนี้</div>
        <div data-testid="device-code" style={{
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: '20px', fontWeight: 700, letterSpacing: '1px', color: 'var(--color-gray-800)',
          userSelect: 'all',
        }}>
          {code}
        </div>
      </div>
      <button type="button" className="btn btn-outline btn-sm" onClick={handleCopy}>
        {copied ? <Check size={16} /> : <Copy size={16} />}
        {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
      </button>
    </div>
  );
}

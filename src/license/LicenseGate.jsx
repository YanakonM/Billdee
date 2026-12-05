// Blocks the app until a valid license key is activated on this device.
//
// <LicenseGate> works out this computer's device code, checks the stored key
// and renders either the app or the activation screen. Inside the app,
// useLicense() gives the license details and activate() for changing the key.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { verifyLicense, daysRemaining, localDateString } from './licenseCore';
import { TRUSTED_PUBLIC_KEYS, DEV_TOKEN } from './trustedKeys';
import { getDeviceCode } from './deviceId';
import { loadStoredToken, storeToken } from './licenseStore';
import ActivationScreen from '../components/License/ActivationScreen';

const LicenseContext = createContext(null);

export function useLicense() {
  return useContext(LicenseContext);
}

function check(token, deviceCode, today) {
  return verifyLicense(token, { publicKeys: TRUSTED_PUBLIC_KEYS, deviceCode, today });
}

export function LicenseGate({ children }) {
  const [deviceCode, setDeviceCode] = useState(null);
  const [result, setResult] = useState(null);
  const [today, setToday] = useState(localDateString);

  useEffect(() => {
    let alive = true;
    getDeviceCode().then((code) => {
      if (!alive) return;
      setDeviceCode(code);
      setResult(check(loadStoredToken(), code, localDateString()));
    });
    return () => { alive = false; };
  }, []);

  // Keep "days left" current when the app stays open for days. An expiry
  // that passes mid-session only shows a warning; the app locks on the next
  // start, so nobody loses a half-written invoice.
  useEffect(() => {
    const timer = setInterval(() => setToday(localDateString()), 30 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  /** Check a new key; on success store it and use it. Returns the result. */
  const activate = useCallback((input) => {
    const next = check(input, deviceCode, localDateString());
    if (next.status === 'valid') {
      storeToken(next.token);
      setToday(localDateString());
      setResult(next);
    }
    return next;
  }, [deviceCode]);

  const value = useMemo(() => (result?.status === 'valid' ? {
    license: result.license,
    deviceCode,
    daysLeft: daysRemaining(result.license, today),
    activate,
  } : null), [result, deviceCode, today, activate]);

  if (!result) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-gray-500)' }}>
        กำลังตรวจสอบสิทธิ์การใช้งาน...
      </div>
    );
  }

  if (result.status !== 'valid') {
    return (
      <ActivationScreen
        result={result}
        deviceCode={deviceCode}
        onActivate={activate}
        devToken={DEV_TOKEN}
      />
    );
  }

  return <LicenseContext.Provider value={value}>{children}</LicenseContext.Provider>;
}

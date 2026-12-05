// Where the activated key is kept on this device.
export const LICENSE_STORAGE_KEY = 'billdee.license';

export function loadStoredToken() {
  try { return localStorage.getItem(LICENSE_STORAGE_KEY) || ''; } catch { return ''; }
}

export function storeToken(token) {
  try { localStorage.setItem(LICENSE_STORAGE_KEY, token); return true; } catch { return false; }
}

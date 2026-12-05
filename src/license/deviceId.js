// This computer's device code (see deviceCodeFromId in licenseCore.js).
//   Desktop app: derived from the OS machine id (Windows MachineGuid, macOS
//     IOPlatformUUID, Linux machine-id) via the Rust command
//     `license_machine_id`, so reinstalling Billdee keeps the same code.
//   Browser / PWA: derived from a random id kept in localStorage, so the code
//     changes if the browser's site data is cleared.
import { isTauri } from '../db/sqlStore';
import { deviceCodeFromId } from './licenseCore';

const INSTALL_ID_KEY = 'billdee.installId';

function randomHex(bytes = 16) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
}

function installId() {
  try {
    let id = localStorage.getItem(INSTALL_ID_KEY);
    if (!id) {
      id = randomHex();
      localStorage.setItem(INSTALL_ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

async function machineId() {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const id = await invoke('license_machine_id');
    return typeof id === 'string' && id.trim() ? id.trim() : null;
  } catch {
    return null; // older desktop build or no machine id: use the install id
  }
}

let cached = null;

export async function getDeviceCode() {
  if (cached) return cached;
  const machine = await machineId();
  const install = machine ? null : installId();
  // Last resort (storage blocked): a code for this session only.
  const raw = machine ? `machine:${machine}` : install ? `install:${install}` : `session:${randomHex()}`;
  cached = deviceCodeFromId(raw);
  return cached;
}

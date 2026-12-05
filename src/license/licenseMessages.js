// Thai wording for license states, shared by the activation screen and the
// license tab in Settings.
import { formatDateThai } from '../utils/helpers';

export function licenseStatusMessage(result) {
  const license = result?.license;
  switch (result?.status) {
    case 'valid':
      return 'ใช้งานได้';
    case 'missing':
      return 'ยังไม่ได้เปิดใช้งาน';
    case 'invalid':
      return 'key ไม่ถูกต้อง กรุณาตรวจว่าคัดลอกมาครบทุกตัวอักษร (ขึ้นต้นด้วย BD1.)';
    case 'unsupported':
      return 'key นี้ใช้กับโปรแกรมเวอร์ชันนี้ไม่ได้ กรุณาติดต่อผู้ขาย';
    case 'wrong-device':
      return 'key นี้ออกให้เครื่องอื่น ไม่ใช่เครื่องนี้ (รหัสเครื่องไม่ตรง) กรุณาส่งรหัสเครื่องนี้ให้ผู้ขายเพื่อขอ key ใหม่';
    case 'expired':
      return `key นี้หมดอายุแล้วเมื่อ ${formatDateThai(license?.e)} กรุณาติดต่อผู้ขายเพื่อต่ออายุ`;
    case 'not-configured':
      return 'โปรแกรมนี้ยังไม่ได้ตั้งค่าระบบ key (ผู้พัฒนาต้องรัน npm run license -- keygen แล้ว build ใหม่)';
    default:
      return 'ตรวจสอบ key ไม่สำเร็จ';
  }
}

/** "หมดอายุ 05/12/2570 (อีก 30 วัน)" style summary of the expiry. */
export function licenseExpiryText(license, daysLeft) {
  if (!license?.e) return 'ไม่มีวันหมดอายุ';
  const date = formatDateThai(license.e);
  if (daysLeft == null) return date;
  if (daysLeft < 0) return `${date} (หมดอายุแล้ว)`;
  if (daysLeft === 0) return `${date} (วันนี้วันสุดท้าย)`;
  return `${date} (อีก ${daysLeft} วัน)`;
}

import { describe, it, expect } from 'vitest';
import { buildImagePdf } from './pdfExport';

async function pdfText(blob) {
  return Buffer.from(await blob.arrayBuffer()).toString('latin1');
}

describe('buildImagePdf — ตัวเขียนไฟล์ PDF', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pages = [
    { jpeg, pixelWidth: 1588, pixelHeight: 2244, widthMm: 210, heightMm: 297, imageHeightMm: 296.7 },
    { jpeg, pixelWidth: 605, pixelHeight: 900, widthMm: 80, heightMm: 119 },
  ];

  it('โครงสร้าง PDF ถูกต้อง: หัว/ท้ายไฟล์ จำนวนหน้า ขนาดหน้าเป็น pt', async () => {
    const blob = buildImagePdf(pages, { title: 'ใบเสร็จ INV-000001' });
    expect(blob.type).toBe('application/pdf');
    const text = await pdfText(blob);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(text).toContain('/MediaBox [0 0 226.77 337.32]');
    expect((text.match(/\/Subtype \/Image/g) || []).length).toBe(2);
    expect(text).toContain('/Width 1588 /Height 2244');
    expect(text).toContain('/Filter /DCTDecode');
    // Thai title as UTF-16BE ("ใ" = U+0E43)
    expect(text).toMatch(/\/Title <FEFF0E43[0-9A-F]+>/);
  });

  it('ตาราง xref ชี้ตำแหน่งวัตถุถูกทุกตัว (เปิดได้ในทุกโปรแกรมอ่าน PDF)', async () => {
    const text = await pdfText(buildImagePdf(pages, { title: 'x' }));
    const startxref = parseInt(/startxref\n(\d+)\n%%EOF/.exec(text)[1], 10);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const lines = text.slice(startxref).split('\n');
    const count = parseInt(lines[1].split(' ')[1], 10);
    expect(count).toBe(4 + pages.length * 3);
    for (let n = 1; n < count; n++) {
      const offset = parseInt(lines[2 + n].slice(0, 10), 10);
      expect(text.slice(offset, offset + `${n} 0 obj`.length)).toBe(`${n} 0 obj`);
    }
    expect(text).toContain(`/Size ${count}`);
  });

  it('ภาพสั้นกว่าหน้า → วางชิดขอบบน', async () => {
    const text = await pdfText(buildImagePdf([pages[0]]));
    // 297 - 296.7 mm = 0.85 pt from the bottom
    expect(text).toContain('q 595.28 0 0 841.04 0 0.85 cm /Im0 Do Q');
  });
});

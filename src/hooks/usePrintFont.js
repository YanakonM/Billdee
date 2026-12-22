import { useCallback, useEffect, useState } from 'react';
import { db } from '../db/database';
import { clampPrintFontPx } from '../utils/print';

// The item text size picked in the print preview, remembered per paper size
// in the "printSettings" setting (fontSizes: { A4: 12, '9x11': 17 }), so the
// next print on the same paper starts from the same size.
export function usePrintFont() {
  const [sizes, setSizes] = useState({});

  useEffect(() => {
    let alive = true;
    db.settings.get('printSettings')
      .then(s => { if (alive) setSizes(s?.value?.fontSizes || {}); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const fontFor = useCallback(paper => clampPrintFontPx(sizes[paper], paper), [sizes]);

  const setFontFor = useCallback(async (paper, px) => {
    const value = clampPrintFontPx(px, paper);
    setSizes(prev => ({ ...prev, [paper]: value }));
    const cur = (await db.settings.get('printSettings'))?.value || {};
    await db.settings.put({
      key: 'printSettings',
      value: { ...cur, fontSizes: { ...(cur.fontSizes || {}), [paper]: value } },
    });
  }, []);

  return { fontFor, setFontFor };
}

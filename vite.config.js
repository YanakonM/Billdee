import { defineConfig } from 'vite';
import { LICENSE_PUBLIC_KEYS } from './src/license/publicKey.js';
import { TEST_PUBLIC_KEY } from './src/license/testKey.js';

// License system safety net for production builds:
//  - no public key yet → the app could never be unlocked. `tauri build`
//    (the desktop installer) stops; a plain web build only warns, so CI keeps
//    working until you run `npm run license -- keygen`.
//  - the public test key must never end up in a production bundle, or anyone
//    could unlock the app with the test private key in e2e/fixtures.
function licenseBuildGuard() {
  let mode = 'production';
  return {
    name: 'billdee-license-guard',
    apply: 'build',
    configResolved(config) { mode = config.mode; },
    buildStart() {
      if (mode !== 'production' || LICENSE_PUBLIC_KEYS.length > 0) return;
      const msg = 'ยังไม่ได้ตั้ง public key ของระบบ license: รัน "npm run license -- keygen" ก่อน (ดู README-LICENSE.md). ' +
        'แอปที่ build ออกไปจะเปิดใช้งานไม่ได้';
      if (process.env.TAURI_ENV_PLATFORM) this.error(msg);
      this.warn(msg);
    },
    generateBundle(_options, bundle) {
      if (mode !== 'production') return;
      for (const file of Object.values(bundle)) {
        const text = file.type === 'chunk' ? file.code : String(file.source ?? '');
        if (text.includes(TEST_PUBLIC_KEY)) {
          this.error(`License test key found in ${file.fileName}. Production builds must only trust LICENSE_PUBLIC_KEYS.`);
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [licenseBuildGuard()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-data',
              test: /node_modules[\\/](dexie|pocketbase|@supabase)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-scanner',
              test: /node_modules[\\/](html5-qrcode)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-qr',
              test: /node_modules[\\/](qrcode.react)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});

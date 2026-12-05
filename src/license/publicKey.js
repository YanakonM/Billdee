// Public key(s) the app trusts for license keys (base64url, 32 bytes each).
//
// Filled in by `npm run license -- keygen`, which keeps the matching private
// key outside this repository (default: ~/.billdee-license). Commit this file;
// never commit or share the private key. Keep old keys in the list when you
// rotate, so keys you already issued keep working.
//
// While this list is empty a production build shows "not configured" instead
// of the app, and `tauri build` refuses to build.
export const LICENSE_PUBLIC_KEYS = [
  'fla2nmjrNLIzKdeJQnVSqEeGhhthvkhmSmAXn-KvQPk', // สร้างเมื่อ 2026-12-05
];

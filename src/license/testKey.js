// TEST ONLY. This key pair is public (its private half is in
// e2e/fixtures/licenseTestKey.js) and is trusted only in `vite` dev mode and
// in the e2e build (`vite build --mode e2e`). Production builds never include
// it: see trustedKeys.js, and the check in vite.config.js fails the build if
// it ever shows up in the bundle.
export const TEST_PUBLIC_KEY = 'Dc17odpbx9zcFUniht0HW_TtpqxxqJghz6J31JpP2ss';

// License for any device with no expiry, signed by the test key.
export const DEV_TEST_TOKEN =
  'BD1.eyJ2IjoxLCJpZCI6IlRFU1QtREVWIiwibiI6IuC4l-C4lOC4quC4reC4muC4o-C4sOC4muC4miAo4LmC4Lir4Lih4LiU4Lie4Lix4LiS4LiZ4LiyKSIsImkiOiIyMDI2LTEyLTA1In0' +
  '.ZMkwbkbJ0JpRS6-O07JDatJo_xGAvf2o8hg4wiRFafqS1mF_uw8O-4Hu78wPJyEJiq1MLTIIoO38CkHPXX4lBg';

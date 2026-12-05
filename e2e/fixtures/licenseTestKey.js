// TEST ONLY private key matching TEST_PUBLIC_KEY in src/license/testKey.js.
// It is public on purpose: only dev mode and the e2e build trust it, so it
// cannot unlock a production build. Never put a real key here.
export const TEST_PRIVATE_KEY_PEM = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIFFhsaTQYCfX0UF5PxXYEqDAGkGWXFi3PKsYq96euN07
-----END PRIVATE KEY-----
`;

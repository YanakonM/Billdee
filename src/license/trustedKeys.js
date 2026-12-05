// Which public keys this build trusts. Vite replaces import.meta.env.MODE at
// build time, so in a production build ALLOW_TEST_KEY is the constant false
// and the test key + dev token are dropped from the bundle.
import { LICENSE_PUBLIC_KEYS } from './publicKey.js';
import { TEST_PUBLIC_KEY, DEV_TEST_TOKEN } from './testKey.js';

export const ALLOW_TEST_KEY = import.meta.env.MODE === 'development' || import.meta.env.MODE === 'e2e';

export const TRUSTED_PUBLIC_KEYS = ALLOW_TEST_KEY
  ? [...LICENSE_PUBLIC_KEYS, TEST_PUBLIC_KEY]
  : [...LICENSE_PUBLIC_KEYS];

/** Ready-made test license offered on the activation screen in dev mode. */
export const DEV_TOKEN = ALLOW_TEST_KEY ? DEV_TEST_TOKEN : null;

import { config } from '../config.js';

/**
 * Internal error messages help during development but must not be exposed to
 * clients in production (they can leak SQL, file paths or library internals).
 * JSON.stringify omits `undefined`, so the `details` key simply disappears.
 */
export function errorDetails(err) {
  if (config.isProduction) return undefined;
  return err?.message;
}

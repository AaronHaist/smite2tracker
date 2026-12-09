/**
 * Update rollback: each start is written down before anything else, and
 * marked good once the window has loaded. When a version fails to get that
 * far twice in a row, the third start offers to go back to the last version
 * that worked.
 */

/** How long the window must stay up after loading before the start counts as good. */
export const BOOT_OK_AFTER_MS = 8000;

export function bootStart(prev, version) {
  const p = prev && typeof prev === "object" ? prev : {};
  const again = p.version === version && p.pending === true;
  return { version, attempts: again ? (Number(p.attempts) || 0) + 1 : 1, pending: true, lastGood: typeof p.lastGood === "string" ? p.lastGood : null };
}

export function bootOk(version) {
  return { version, attempts: 0, pending: false, lastGood: version };
}

/** The version to offer going back to, or null. */
export function rollbackTarget(boot, version) {
  if (!boot || boot.version !== version || boot.attempts < 3) return null;
  return boot.lastGood && boot.lastGood !== version ? boot.lastGood : null;
}

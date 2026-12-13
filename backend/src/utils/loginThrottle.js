/**
 * Small in-memory throttle for FAILED logins (brute-force protection).
 * - 10 failures per 15 minutes for the same IP + account
 * - 100 failures per 15 minutes for the same IP overall
 * A successful login clears the per-account counter.
 * In-memory is enough for a single instance; use a shared store (e.g. Redis) if you scale out.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_ACCOUNT = 10;
const MAX_PER_IP = 100;

const buckets = new Map();

function prune(now) {
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

function read(key, now) {
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) return { count: 0, resetAt: now + WINDOW_MS };
  return entry;
}

function keys(ip, account) {
  return { acct: `a:${ip}:${String(account).toLowerCase()}`, ip: `i:${ip}` };
}

export function isThrottled(ip, account, now = Date.now()) {
  const k = keys(ip, account);
  return read(k.acct, now).count >= MAX_PER_ACCOUNT || read(k.ip, now).count >= MAX_PER_IP;
}

export function recordFailure(ip, account, now = Date.now()) {
  prune(now);
  const k = keys(ip, account);
  for (const key of [k.acct, k.ip]) {
    const entry = read(key, now);
    buckets.set(key, { count: entry.count + 1, resetAt: entry.resetAt });
  }
}

export function clearFailures(ip, account) {
  buckets.delete(keys(ip, account).acct);
}

export function resetThrottleForTests() {
  buckets.clear();
}

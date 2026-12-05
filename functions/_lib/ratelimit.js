// Per-isolate rate limit. Pages Functions have no Rate Limiting binding, so this is best effort:
// each isolate counts on its own and forgets when it is recycled. The Workers AI daily cap is the hard stop.
import { RATE_MAX_KEYS, RATE_PER_DAY, RATE_PER_MINUTE } from './config.js';

const MINUTE_MS = 60000;

export function createLimiter({ perMinute = RATE_PER_MINUTE, perDay = RATE_PER_DAY, maxKeys = RATE_MAX_KEYS } = {}) {
  const entries = new Map(); // key -> { day, count, recent }

  return function check(key, now = Date.now()) {
    const day = new Date(now).toISOString().slice(0, 10);
    const previous = entries.get(key);
    const base = previous && previous.day === day ? previous : { day, count: 0, recent: [] };
    const recent = base.recent.filter((time) => now - time < MINUTE_MS);

    if (base.count >= perDay) {
      const midnight = Date.parse(`${day}T00:00:00Z`) + 24 * 60 * MINUTE_MS;
      return { ok: false, scope: 'day', retryAfter: Math.ceil((midnight - now) / 1000) };
    }
    if (recent.length >= perMinute) {
      return { ok: false, scope: 'minute', retryAfter: Math.ceil((recent[0] + MINUTE_MS - now) / 1000) };
    }
    if (!previous && entries.size >= maxKeys) entries.delete(entries.keys().next().value); // drop the oldest key
    entries.set(key, { day, count: base.count + 1, recent: [...recent, now] });
    return { ok: true };
  };
}

/** Rate-limit key: the address itself for IPv4, the /64 network for IPv6 (one visitor holds a whole /64). */
export function rateKey(ip) {
  if (!ip) return 'unknown';
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.toLowerCase().split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** Never log a full address: keep the network part only. */
export function maskIp(ip) {
  if (!ip) return 'unknown';
  if (ip.includes(':')) return `${ip.split(':').slice(0, 2).join(':')}::x`;
  const parts = ip.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.x.x` : 'unknown';
}

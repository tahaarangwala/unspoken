/* Namespaced, versioned localStorage access.
 *
 * Every service in this folder goes through here rather than touching
 * localStorage directly, so that swapping this prototype for a real backend
 * means reimplementing the services against fetch() and deleting this file.
 *
 * Reads and writes are defensive: storage can be unavailable (private mode,
 * blocked site data, quota) and must never take the app down. */

const NS = "unspoken.v1";

export const KEYS = {
  users: `${NS}.users`,
  session: `${NS}.session`,
  counters: `${NS}.counters`,
  moderation: `${NS}.moderation`,
  assessments: `${NS}.assessments`,
  sessions: `${NS}.therapySessions`,
  threads: `${NS}.threads`,
  content: `${NS}.content`,
  outbox: `${NS}.devOutbox`,
};

export function read(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    // Corrupt JSON or storage unavailable — fall back rather than crash.
    return fallback;
  }
}

export function write(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* nothing to do */
  }
}

/* Read-modify-write a collection in one call. */
export function update(key, fallback, fn) {
  const next = fn(read(key, fallback));
  write(key, next);
  return next;
}

/* Monotonic counters (anonymous identity numbers, ids). */
export function nextCounter(name, start = 1) {
  const counters = read(KEYS.counters, {});
  const value = typeof counters[name] === "number" ? counters[name] + 1 : start;
  counters[name] = value;
  write(KEYS.counters, counters);
  return value;
}

export function newId(prefix) {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

/* Wipe everything this prototype owns. Used by "delete account" and by the
 * dev reset control. */
export function clearAll() {
  Object.values(KEYS).forEach(remove);
}

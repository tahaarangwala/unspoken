/* Password hashing and token generation via the Web Crypto API.
 *
 * IMPORTANT — read before trusting this:
 * Hashing in the browser does not make a password secret from whoever controls
 * the browser. It means the stored record is not plaintext, and that the same
 * derivation can be moved to a server unchanged. In a real deployment this
 * exact derivation belongs behind an API, never in client code. */

const ITERATIONS = 210000;
const KEY_LENGTH = 32; // bytes
const SALT_LENGTH = 16; // bytes
const ALGO = "pbkdf2";

const enc = new TextEncoder();

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function derive(password, salt, iterations) {
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    KEY_LENGTH * 8,
  );
  return new Uint8Array(bits);
}

/* Returns "pbkdf2$<iterations>$<saltB64>$<hashB64>" */
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const hash = await derive(password, salt, ITERATIONS);
  return `${ALGO}$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

/* Constant-time-ish comparison: always walks the full length so that a
 * mismatch position is not observable through timing. */
function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function verifyPassword(password, stored) {
  if (typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== ALGO) return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1) return false;
  try {
    const salt = fromBase64(parts[2]);
    const expected = fromBase64(parts[3]);
    const actual = await derive(password, salt, iterations);
    return equalBytes(actual, expected);
  } catch {
    return false;
  }
}

/* URL-safe random token for email verification and password reset. */
export function randomToken(bytes = 24) {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return toBase64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/* Password strength, used for inline signup feedback. */
export function passwordIssues(password) {
  const issues = [];
  if (password.length < 8) issues.push("at least 8 characters");
  if (!/[a-z]/i.test(password)) issues.push("a letter");
  if (!/[0-9]/.test(password)) issues.push("a number");
  return issues;
}

/* Accounts, sessions and the anonymous public identity.
 *
 * The defining rule of this file: an email address goes in at registration and
 * is never handed back out to the UI. Components receive a *public user* —
 * id, anonymous display name, role — and nothing else. `toPublicUser()` below
 * is the one place that projection happens, which makes it the one place to
 * audit.
 *
 * PROTOTYPE BOUNDARY: this runs in the browser against localStorage. The
 * function signatures are deliberately async and shaped like network calls, so
 * that replacing the bodies with fetch() to a real API is the whole migration. */

import { KEYS, read, write, remove, newId, nextCounter } from "./storage.js";
import { hashPassword, verifyPassword, randomToken, passwordIssues } from "./crypto.js";
import { getAccountState, ACCOUNT_STATUS } from "./moderationService.js";

export const ROLE = { MEMBER: "member", PROFESSIONAL: "professional", ADMIN: "admin" };

const SESSION_HOURS = 24;
const TOKEN_MINUTES = 30;
export const CONSENT_VERSION = "2026-09-18";

/* RFC-shaped enough to catch real typos without rejecting valid addresses. */
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

function loadUsers() {
  return read(KEYS.users, []);
}

function saveUsers(users) {
  write(KEYS.users, users);
}

function findByEmail(users, email) {
  const needle = String(email).trim().toLowerCase();
  return users.find((u) => u.email === needle) ?? null;
}

function findById(users, id) {
  return users.find((u) => u.id === id) ?? null;
}

/* ---------------------------------------------------------------- *
 * The privacy boundary
 * ---------------------------------------------------------------- */

/** The ONLY shape of a user that may reach a component or another user.
 *  Note what is absent: email, password hash, tokens, consent records. */
export function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    displayName: user.displayName,
    anonNumber: user.anonNumber,
    role: user.role,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
    moderation: getAccountState(user.id),
  };
}

/* Shown only to the account holder, on their own settings page, and masked
 * even there. "alex@example.com" -> "al•••@example.com" */
export function maskedEmail(userId) {
  const user = findById(loadUsers(), userId);
  if (!user) return null;
  const [name, domain] = user.email.split("@");
  const head = name.slice(0, 2);
  return `${head}${"•".repeat(Math.max(3, name.length - 2))}@${domain}`;
}

function nextIdentity() {
  // Starts at a four-digit number so the first account reads as
  // "Anonymous User #4821" rather than "#1", which would leak signup order.
  const n = nextCounter("anonUser", 4821);
  return { anonNumber: n, displayName: `Anonymous User #${n}` };
}

/* ---------------------------------------------------------------- *
 * Dev outbox — stands in for an email service
 * ---------------------------------------------------------------- */

function queueMail({ kind, userId, token }) {
  const outbox = read(KEYS.outbox, []);
  outbox.unshift({ id: newId("mail"), kind, userId, token, at: Date.now() });
  write(KEYS.outbox, outbox.slice(0, 20));
}

export function devOutbox() {
  // Never exposed outside development; see DevInbox.jsx.
  return read(KEYS.outbox, []);
}

export function clearDevOutbox() {
  write(KEYS.outbox, []);
}

/* ---------------------------------------------------------------- *
 * Registration
 * ---------------------------------------------------------------- */

export function validateRegistration({ email, password, ageConfirmed, consentAccepted }) {
  const errors = {};
  if (!String(email ?? "").trim()) errors.email = "Please enter your email address.";
  else if (!EMAIL_RE.test(String(email).trim())) errors.email = "That doesn't look like a valid email address.";

  const issues = passwordIssues(String(password ?? ""));
  if (!password) errors.password = "Please choose a password.";
  else if (issues.length) errors.password = `Your password needs ${issues.join(", ")}.`;

  if (ageConfirmed !== true) errors.ageConfirmed = "You must confirm that you are 18 or older.";
  if (consentAccepted !== true) errors.consentAccepted = "You must agree to the Privacy Policy and Terms & Conditions.";
  return errors;
}

export async function register({ email, password, ageConfirmed, consentAccepted }) {
  // Validated here as well as in the form, so that disabling the button in
  // devtools does not get anyone past the age or consent gate.
  const errors = validateRegistration({ email, password, ageConfirmed, consentAccepted });
  if (Object.keys(errors).length) return { ok: false, errors };

  const users = loadUsers();
  const normalisedEmail = String(email).trim().toLowerCase();
  if (findByEmail(users, normalisedEmail)) {
    return { ok: false, errors: { email: "An account already exists for this email address." } };
  }

  const now = Date.now();
  const identity = nextIdentity();
  const token = randomToken();

  const user = {
    id: newId("usr"),
    email: normalisedEmail,
    passwordHash: await hashPassword(String(password)),
    ...identity,
    role: ROLE.MEMBER,
    emailVerified: false,
    verifyToken: token,
    verifyExpires: now + TOKEN_MINUTES * 60000,
    resetToken: null,
    resetExpires: null,
    ageConfirmedAt: now,
    consent: { acceptedAt: now, version: CONSENT_VERSION },
    createdAt: now,
  };

  users.push(user);
  saveUsers(users);
  queueMail({ kind: "verify", userId: user.id, token });

  startSession(user.id);
  return { ok: true, user: toPublicUser(user) };
}

/* ---------------------------------------------------------------- *
 * Email verification
 * ---------------------------------------------------------------- */

export function verifyEmail(token) {
  const users = loadUsers();
  const user = users.find((u) => u.verifyToken && u.verifyToken === token);
  if (!user) return { ok: false, error: "That verification link is not valid." };
  if (Date.now() > user.verifyExpires) return { ok: false, error: "That verification link has expired. Please request a new one." };

  user.emailVerified = true;
  user.verifyToken = null;
  user.verifyExpires = null;
  saveUsers(users);
  return { ok: true, user: toPublicUser(user) };
}

export function resendVerification(userId) {
  const users = loadUsers();
  const user = findById(users, userId);
  if (!user || user.emailVerified) return { ok: false };
  user.verifyToken = randomToken();
  user.verifyExpires = Date.now() + TOKEN_MINUTES * 60000;
  saveUsers(users);
  queueMail({ kind: "verify", userId: user.id, token: user.verifyToken });
  return { ok: true };
}

/* ---------------------------------------------------------------- *
 * Login / logout
 * ---------------------------------------------------------------- */

export async function login({ email, password }) {
  const users = loadUsers();
  const user = findByEmail(users, email ?? "");

  // Same message and a real hash comparison either way, so this cannot be
  // used to discover which email addresses have accounts.
  const stored = user?.passwordHash ?? "pbkdf2$210000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
  const matches = await verifyPassword(String(password ?? ""), stored);
  if (!user || !matches) return { ok: false, errors: { form: "That email address and password don't match an account." } };

  if (getAccountState(user.id).status === ACCOUNT_STATUS.BANNED) {
    return { ok: false, errors: { form: "This account has been suspended. If you think that's a mistake, please contact support." } };
  }

  startSession(user.id);
  return { ok: true, user: toPublicUser(user) };
}

export function logout() {
  remove(KEYS.session);
}

/* ---------------------------------------------------------------- *
 * Password reset
 * ---------------------------------------------------------------- */

export function requestPasswordReset(email) {
  const users = loadUsers();
  const user = findByEmail(users, email ?? "");
  if (user) {
    user.resetToken = randomToken();
    user.resetExpires = Date.now() + TOKEN_MINUTES * 60000;
    saveUsers(users);
    queueMail({ kind: "reset", userId: user.id, token: user.resetToken });
  }
  // Always the same answer, whether or not the address is registered.
  return { ok: true };
}

export async function resetPassword({ token, password }) {
  const issues = passwordIssues(String(password ?? ""));
  if (issues.length) return { ok: false, errors: { password: `Your password needs ${issues.join(", ")}.` } };

  const users = loadUsers();
  const user = users.find((u) => u.resetToken && u.resetToken === token);
  if (!user) return { ok: false, errors: { form: "That reset link is not valid." } };
  if (Date.now() > user.resetExpires) return { ok: false, errors: { form: "That reset link has expired. Please request a new one." } };

  user.passwordHash = await hashPassword(String(password));
  user.resetToken = null;
  user.resetExpires = null;
  saveUsers(users);
  logout(); // any existing session is invalidated by a password change
  return { ok: true };
}

export async function changePassword({ userId, currentPassword, newPassword }) {
  const issues = passwordIssues(String(newPassword ?? ""));
  if (issues.length) return { ok: false, errors: { newPassword: `Your password needs ${issues.join(", ")}.` } };

  const users = loadUsers();
  const user = findById(users, userId);
  if (!user) return { ok: false, errors: { form: "Account not found." } };
  if (!(await verifyPassword(String(currentPassword ?? ""), user.passwordHash))) {
    return { ok: false, errors: { currentPassword: "That isn't your current password." } };
  }
  user.passwordHash = await hashPassword(String(newPassword));
  saveUsers(users);
  return { ok: true };
}

/* ---------------------------------------------------------------- *
 * Sessions
 * ---------------------------------------------------------------- */

function startSession(userId) {
  // Rotated on every login; holds an id and a token, never an email.
  write(KEYS.session, {
    token: randomToken(32),
    userId,
    issuedAt: Date.now(),
    expiresAt: Date.now() + SESSION_HOURS * 3600000,
  });
}

export function currentUser() {
  const session = read(KEYS.session, null);
  if (!session?.userId) return null;
  if (!session.expiresAt || Date.now() > session.expiresAt) {
    remove(KEYS.session);
    return null;
  }
  const user = findById(loadUsers(), session.userId);
  if (!user) {
    remove(KEYS.session);
    return null;
  }
  if (getAccountState(user.id).status === ACCOUNT_STATUS.BANNED) {
    remove(KEYS.session);
    return null;
  }
  return toPublicUser(user);
}

export function refreshUser(userId) {
  return toPublicUser(findById(loadUsers(), userId));
}

/* ---------------------------------------------------------------- *
 * Account management
 * ---------------------------------------------------------------- */

export function regenerateIdentity(userId) {
  const users = loadUsers();
  const user = findById(users, userId);
  if (!user) return null;
  Object.assign(user, nextIdentity());
  saveUsers(users);
  return toPublicUser(user);
}

export function deleteAccount(userId) {
  saveUsers(loadUsers().filter((u) => u.id !== userId));
  logout();
}

/* ---------------------------------------------------------------- *
 * Demo accounts
 * ---------------------------------------------------------------- */

/* Seeded once so the admin queue and the professional side are reachable in a
 * fresh browser. Dev only — see the README before shipping anything like this. */
export const DEMO_ACCOUNTS = [
  { email: "admin@unspoken.local", password: "AdminDemo123", role: ROLE.ADMIN, label: "Administrator" },
  { email: "dr.maya@unspoken.local", password: "DoctorDemo123", role: ROLE.PROFESSIONAL, label: "Dr. Maya" },
];

export async function ensureDemoAccounts() {
  if (!import.meta.env?.DEV) return;
  const users = loadUsers();
  let changed = false;

  for (const demo of DEMO_ACCOUNTS) {
    if (findByEmail(users, demo.email)) continue;
    const now = Date.now();
    users.push({
      id: newId("usr"),
      email: demo.email,
      passwordHash: await hashPassword(demo.password),
      ...nextIdentity(),
      role: demo.role,
      emailVerified: true,
      verifyToken: null,
      verifyExpires: null,
      resetToken: null,
      resetExpires: null,
      ageConfirmedAt: now,
      consent: { acceptedAt: now, version: CONSENT_VERSION },
      createdAt: now,
    });
    changed = true;
  }
  if (changed) saveUsers(users);
}

// Shared account service for every screen. The API, never this cache, authorizes access.
import { api } from './api.js';
import { passwordIssues } from './crypto.js';
import { getAccountState, ACCOUNT_STATUS } from './moderationService.js';
export const ROLE = { MEMBER: 'member', PROFESSIONAL: 'professional', ADMIN: 'admin', PHARMACIST: 'pharmacist' };
export const CONSENT_VERSION = '2026-09-18';
let cachedUser = null; let emailLabel = ''; let outbox = [];
export function toPublicUser(u) { return u ? { id: u.id, displayName: u.displayName, anonNumber: u.anonNumber, role: u.role, emailVerified: u.emailVerified, createdAt: u.createdAt, moderation: getAccountState(u.id) } : null; }
export function currentUser() { return cachedUser && getAccountState(cachedUser.id).status !== ACCOUNT_STATUS.BANNED ? toPublicUser(cachedUser) : null; }
export function refreshUser() { return currentUser(); }
export function maskedEmail() { return emailLabel; }
export function validateRegistration({ email, password, ageConfirmed, consentAccepted }) {
  const errors = {};
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(String(email || '').trim())) errors.email = 'Enter a valid email address.';
  if (passwordIssues(String(password || '')).length) errors.password = 'Use at least 8 characters, a letter and a number.';
  if (ageConfirmed !== true) errors.ageConfirmed = 'You must confirm that you are 18 or older.';
  if (consentAccepted !== true) errors.consentAccepted = 'Please accept the required consent.';
  return errors;
}
async function action(path, body, method = 'POST') {
  try {
    const result = await api(`/auth/${path}`, method, body);
    if (result.user) cachedUser = toPublicUser(result.user);
    return { ...result, user: result.user ? currentUser() : undefined };
  } catch (e) { return { ok: false, errors: { form: e.message }, error: e.message }; }
}
export async function restoreSession() {
  try { const result = await api('/auth/me'); cachedUser = toPublicUser(result.user); emailLabel = result.maskedEmail; } catch { cachedUser = null; }
  return currentUser();
}
export async function register(values) {
  const errors = validateRegistration(values); if (Object.keys(errors).length) return { ok: false, errors };
  const result = await action('register', values); if (result.ok) await restoreSession(); await refreshDevOutbox(); return result;
}
export async function login(values) {
  const result = await action('login', values);
  if (result.ok && !currentUser()) { await logout(); return { ok: false, errors: { form: 'This account has been suspended. Please contact support.' } }; }
  if (result.ok) await restoreSession(); return result;
}
export async function logout() { const result = await action('logout'); if (result.ok) { cachedUser = null; emailLabel = ''; } return result; }
export async function requestPasswordReset(email) { const result = await action('forgot', { email }); await refreshDevOutbox(); return result; }
export async function resetPassword(values) { const result = await action('reset', values); if (result.ok) cachedUser = null; return result; }
export const verifyEmail = token => action('verify', { token });
export async function resendVerification() { const result = await action('resend'); await refreshDevOutbox(); return result; }
export const changePassword = ({ currentPassword, newPassword }) => action('password', { currentPassword, newPassword });
export async function regenerateIdentity() { const result = await action('identity'); return result.ok ? result.user : null; }
export async function deleteAccount() { const result = await action('account', undefined, 'DELETE'); if (result.ok) cachedUser = null; return result; }
export const ensureDemoAccounts = restoreSession;
export function devOutbox() { return outbox; }
export async function refreshDevOutbox() { if (!import.meta.env.DEV) return; try { outbox = (await api('/auth/dev-outbox')).items; } catch { outbox = []; } }
export async function clearDevOutbox() { const result = await action('dev-outbox', undefined, 'DELETE'); if (result.ok) outbox = []; }
export const DEMO_ACCOUNTS = [
  { email: 'beneficiary@unspoken.local', password: 'SupportDemo123', label: 'Monitoring beneficiary' },
  { email: 'counsellor@unspoken.local', password: 'SupportDemo123', label: 'Assigned counsellor' },
  { email: 'district@unspoken.local', password: 'SupportDemo123', label: 'District officer' },
  { email: 'state@unspoken.local', password: 'SupportDemo123', label: 'State administrator' },
  { email: 'national@unspoken.local', password: 'SupportDemo123', label: 'National administrator' },
  { email: 'patient@unspoken.local', password: 'PatientDemo123', label: 'Adult patient' },
  { email: 'minor@unspoken.local', password: 'MinorDemo123', label: 'Under-18 test patient' },
  { email: 'pharmacy@unspoken.local', password: 'PharmacyDemo123', label: 'Pharmacist' },
  { email: 'admin@unspoken.local', password: 'AdminDemo123', label: 'Administrator' },
  { email: 'dr.maya@unspoken.local', password: 'DoctorDemo123', label: 'Professional' },
];

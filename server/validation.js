export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export const fail = (status, code, message) => { throw new ApiError(status, code, message); };
export function only(body, keys) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !keys.includes(k))) fail(400, 'INVALID_INPUT', 'Unexpected request fields.');
}
export function clean(value, label, min = 1, max = 200) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max || /[<>]/.test(value) || [...value].some(c => c.charCodeAt(0) < 32)) fail(400, 'INVALID_INPUT', `Enter a valid ${label}.`);
  return value.trim();
}
export function dateOfBirth(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(400, 'INCOMPLETE_PROFILE', 'Enter your date of birth.');
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value || date > new Date() || date.getUTCFullYear() < 1900) fail(400, 'INVALID_INPUT', 'Enter a valid date of birth.');
  return value;
}
export function eligible(user) {
  if (user.role !== 'member') fail(403, 'PATIENT_REQUIRED', 'Only patient accounts can order medicines.');
  dateOfBirth(user.dateOfBirth);
  const now = new Date(); const dob = new Date(`${user.dateOfBirth}T00:00:00Z`);
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  if (now.getUTCMonth() < dob.getUTCMonth() || (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate())) age--;
  if (age < 18) fail(403, 'UNDER_18', 'Pharmacy ordering is available only to patients aged 18 or older.');
}
export const deliveryFields = ['fullName', 'phone', 'address', 'city', 'state', 'postalCode'];
export function validateDelivery(body) {
  only(body, deliveryFields);
  const result = Object.fromEntries(deliveryFields.map(k => [k, clean(body[k], k, k === 'address' ? 8 : 2)]));
  if (!/^\+?[0-9 ()-]{10,18}$/.test(result.phone) || result.phone.replace(/\D/g, '').length < 10) fail(400, 'INVALID_INPUT', 'Enter a valid phone number.');
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{2,11}$/.test(result.postalCode)) fail(400, 'INVALID_INPUT', 'Enter a valid postal code.');
  return result;
}

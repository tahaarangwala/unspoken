// End-to-end HTTP smoke check of the running local demo. Adds one fictional order.
import { demoMedicine, demoDelivery } from './seed.js';
const base = 'http://127.0.0.1:3001/api';
async function call(path, method = 'GET', body, cookie) {
  const response = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Unspoken-Client': 'web', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
function assert(ok, message) { if (!ok) throw new Error(message); }
async function login(email, password) { const result = await call('/auth/login', 'POST', { email, password }); assert(result.status === 200, 'Demo sign in failed'); return result; }
const health = await call('/health'); assert(health.data.ok, 'Database is not connected');
const patient = await login('patient@unspoken.local', 'PatientDemo123');
const doctor = await login('dr.maya@unspoken.local', 'DoctorDemo123');
const staff = await login('pharmacy@unspoken.local', 'PharmacyDemo123');
const issued = await call('/prescriptions', 'POST', { patientId: patient.data.user.id, medicines: [{ ...demoMedicine, requiresPharmacistReview: true }], instructions: 'Live local smoke test fixture' }, doctor.cookie);
assert(issued.status === 201, 'Doctor prescription creation failed');
const prescriptionId = issued.data.prescription.prescriptionId;
const verified = await call(`/prescriptions/${prescriptionId}/verify`, 'POST', {}, patient.cookie);
assert(verified.data.verification?.status === 'REQUIRES_PHARMACIST_REVIEW', 'Mock verification failed');
const orderBody = { prescriptionId, delivery: demoDelivery, paymentMethod: 'UPI' };
const created = await call('/orders', 'POST', orderBody, patient.cookie); assert(created.status === 201, 'Order creation failed');
const orderId = created.data.order.orderId;
assert((await call('/orders', 'POST', orderBody, patient.cookie)).status === 409, 'Duplicate order was not blocked');
assert((await call('/pharmacy/orders', 'GET', undefined, patient.cookie)).status === 403, 'Staff authorization failed');
for (const status of ['CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
  assert((await call(`/pharmacy/orders/${orderId}/status`, 'PATCH', { status }, staff.cookie)).status === 200, `Status ${status} failed`);
}
const tracking = await call(`/orders/${orderId}`, 'GET', undefined, patient.cookie);
assert(tracking.data.order.status === 'DELIVERED' && tracking.data.order.statusHistory.length === 6, 'Tracking failed');
const minor = await login('minor@unspoken.local', 'MinorDemo123');
assert((await call('/orders', 'POST', orderBody, minor.cookie)).status === 403, 'Backend age check failed');
for (const session of [patient, doctor, staff, minor]) await call('/auth/logout', 'POST', {}, session.cookie);
console.log('PASS: live local database, shared login, prescription issuance, mock review, demo order, duplicate prevention, staff approval, delivery tracking, under-18 and role restrictions.');

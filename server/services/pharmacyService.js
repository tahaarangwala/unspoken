import mongoose from 'mongoose';
import { Prescription, Order, User, transitions, id } from '../models.js';
import { eligible, fail, only, validateDelivery } from '../validation.js';
import { wellnessPharmacyService as provider } from './wellnessPharmacyService.js';
export async function ownedPrescription(patient, prescriptionId, session = null) {
  const p = await Prescription.findOne({ prescriptionId, patientId: patient.id }).session(session);
  if (!p) fail(404, 'NOT_FOUND', 'Prescription not found.');
  return p;
}
export function checkPrescription(p) {
  if (p.status === 'USED' || p.orderId) fail(409, 'ALREADY_USED', 'This prescription has already been used. A new doctor prescription is required.');
  if (p.status === 'CANCELLED') fail(409, 'CANCELLED', 'This prescription was cancelled.');
  if (p.expiryDate <= new Date() || p.status === 'EXPIRED') fail(409, 'EXPIRED', 'This prescription has expired.');
  if (!['ACTIVE', 'ISSUED'].includes(p.status)) fail(409, 'INVALID', 'This prescription is not active.');
}
export async function verify(patient, prescriptionId) {
  eligible(patient);
  const p = await ownedPrescription(patient, prescriptionId); checkPrescription(p);
  const result = await provider.verifyPrescription(p, patient);
  await Prescription.updateOne({ _id: p._id, status: p.status }, { $set: { verificationStatus: result.status } });
  return result;
}
export async function createOrder(patient, body) {
  only(body, ['prescriptionId', 'delivery', 'paymentMethod']); eligible(patient);
  if (typeof body.prescriptionId !== 'string') fail(400, 'INVALID_INPUT', 'Prescription ID is required.');
  const delivery = validateDelivery(body.delivery);
  if (!['UPI', 'COD'].includes(body.paymentMethod)) fail(400, 'INVALID_INPUT', 'Choose a demo payment method.');
  let result;
  await mongoose.connection.transaction(async session => {
    const currentPatient = await User.findOne({ id: patient.id }).session(session);
    if (!currentPatient) fail(401, 'UNAUTHORIZED', 'Sign in again.');
    eligible(currentPatient);
    const p = await ownedPrescription(currentPatient, body.prescriptionId, session); checkPrescription(p);
    const verification = await provider.verifyPrescription(p, currentPatient);
    if (!['VERIFIED', 'REQUIRES_PHARMACIST_REVIEW'].includes(verification.status)) fail(422, verification.status, verification.message);
    const review = verification.status === 'REQUIRES_PHARMACIST_REVIEW';
    const now = new Date(); const orderId = id('UNP-ORD');
    const status = review ? 'PHARMACIST_REVIEW_REQUIRED' : 'PRESCRIPTION_RECEIVED';
    const draft = { orderId, patientId: patient.id, prescriptionId: p.prescriptionId, medicines: p.medicines.toObject(), delivery, paymentMethod: body.paymentMethod,
      paymentStatus: body.paymentMethod === 'UPI' ? 'DEMO_SUCCESS' : 'PENDING', status, verificationStatus: verification.status,
      pharmacistReviewStatus: review ? 'PENDING' : 'NOT_REQUIRED', estimatedDelivery: new Date(+now + 5 * 86400000),
      statusHistory: [{ status, at: now, actor: 'PATIENT' }] };
    const external = await provider.createOrder(draft);
    const claimed = await Prescription.updateOne({ _id: p._id, status: { $in: ['ACTIVE', 'ISSUED'] }, orderId: null, expiryDate: { $gt: now } }, { $set: { status: 'USED', usedAt: now, orderId, verificationStatus: verification.status } }, { session });
    if (claimed.modifiedCount !== 1) fail(409, 'ALREADY_USED', 'This prescription already has an order.');
    [result] = await Order.create([{ ...draft, providerReference: external.reference, total: external.total }], { session });
  });
  return result;
}
export async function updateStatus(orderId, status) {
  const order = await Order.findOne({ orderId });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  if (!transitions[order.status]?.includes(status)) fail(409, 'INVALID_TRANSITION', 'That status change is not allowed. Refresh the order.');
  const patch = { status };
  if (order.status === 'PHARMACIST_REVIEW_REQUIRED') patch.pharmacistReviewStatus = status === 'CONFIRMED' ? 'APPROVED' : 'REJECTED';
  if (['REJECTED', 'CANCELLED'].includes(status) && order.paymentStatus === 'DEMO_SUCCESS') patch.paymentStatus = 'REFUNDED';
  const updated = await Order.findOneAndUpdate({ _id: order._id, status: order.status }, { $set: patch, $push: { statusHistory: { status, at: new Date(), actor: 'PHARMACIST' } } }, { new: true, runValidators: true });
  if (!updated) fail(409, 'CONFLICT', 'Order changed. Refresh and try again.');
  return updated;
}

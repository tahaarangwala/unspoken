import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
const { Schema } = mongoose;
const options = { timestamps: true, strict: 'throw' };
export const id = (prefix) => `${prefix}-${randomUUID()}`;
const text = { type: String, trim: true, maxlength: 500 };
const medicine = new Schema({
  medicineName: { ...text, required: true }, strength: { ...text, required: true },
  dosage: { ...text, required: true }, frequency: { ...text, required: true },
  duration: { ...text, required: true }, quantity: { type: Number, min: 1, max: 1000, required: true, validate: Number.isInteger },
  instructions: text, route: text, requiresPharmacistReview: { type: Boolean, default: false },
  orderable: { type: Boolean, default: true },
}, { _id: false, strict: 'throw' });
const address = new Schema({ fullName: text, phone: text, address: text, city: text, state: text, postalCode: text }, { _id: false, strict: 'throw' });
export const User = mongoose.model('User', new Schema({
  id: { type: String, unique: true, default: () => id('usr') }, email: { type: String, unique: true, required: true },
  passwordHash: { type: String, required: true }, role: { type: String, enum: ['member', 'professional', 'admin', 'pharmacist', 'counsellor', 'district_officer', 'state_admin', 'national_admin'], default: 'member' },
  monitoringScope: { state: String, district: String },
  displayName: String, anonNumber: Number, emailVerified: { type: Boolean, default: false },
  dateOfBirth: String, fullName: text, phone: text, delivery: address,
  consent: { acceptedAt: Date, version: String }, ageConfirmedAt: Date,
  verifyToken: String, verifyExpires: Date, resetToken: String, resetExpires: Date,
}, options));
export const Session = mongoose.model('Session', new Schema({
  tokenHash: { type: String, unique: true }, userId: { type: String, index: true },
  expiresAt: { type: Date, index: { expires: 0 } },
}, options));
export const Prescription = mongoose.model('Prescription', new Schema({
  prescriptionId: { type: String, unique: true, default: () => id(`USP-${new Date().getFullYear()}`) },
  patientId: { type: String, required: true, index: true }, doctorId: { type: String, required: true }, doctorName: String,
  issuedAt: { type: Date, default: Date.now }, expiryDate: { type: Date, required: true },
  status: { type: String, enum: ['ISSUED', 'ACTIVE', 'EXPIRED', 'USED', 'CANCELLED'], default: 'ACTIVE' },
  medicines: { type: [medicine], required: true, validate: v => v.length > 0 && v.length <= 30 }, instructions: text,
  verificationStatus: { type: String, default: 'UNVERIFIED' }, usedAt: Date, orderId: String,
}, options));
export const transitions = {
  PRESCRIPTION_RECEIVED: ['VERIFICATION', 'CANCELLED', 'REJECTED'],
  VERIFICATION: ['CONFIRMED', 'REJECTED', 'CANCELLED'],
  PHARMACIST_REVIEW_REQUIRED: ['CONFIRMED', 'REJECTED', 'CANCELLED'],
  CONFIRMED: ['PACKED', 'CANCELLED'], PACKED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['OUT_FOR_DELIVERY'], OUT_FOR_DELIVERY: ['DELIVERED'], DELIVERED: [], CANCELLED: [], REJECTED: [],
};
export const Order = mongoose.model('Order', new Schema({
  orderId: { type: String, unique: true, default: () => id('UNP-ORD') },
  patientId: { type: String, index: true, required: true }, prescriptionId: { type: String, unique: true, required: true },
  medicines: [medicine], delivery: address, paymentMethod: { type: String, enum: ['UPI', 'COD'] },
  paymentStatus: { type: String, enum: ['PENDING', 'DEMO_SUCCESS', 'FAILED', 'REFUNDED'] },
  status: { type: String, enum: Object.keys(transitions) }, verificationStatus: String,
  pharmacistReviewStatus: { type: String, enum: ['NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED'] },
  providerReference: String, estimatedDelivery: Date, total: Number, currency: { type: String, default: 'INR' },
  statusHistory: [{ _id: false, status: String, at: Date, actor: String }],
}, options));

import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
const { Schema } = mongoose;
const base = { timestamps: true, strict: 'throw' };
const uuid = { type: String, default: randomUUID, unique: true };
export const MonitoringCase = mongoose.model('MonitoringCase', new Schema({
  caseId: uuid, userId: { type: String, required: true, unique: true }, reference: String,
  state: { type: String, required: true }, district: { type: String, required: true },
  counsellorId: { type: String, index: true }, consentActive: { type: Boolean, default: true },
  payload: { type: String, required: true }, version: { type: Number, default: 0 },
}, base));
MonitoringCase.schema.index({ state: 1, district: 1 });
export const CheckIn = mongoose.model('MonitoringCheckIn', new Schema({
  checkInId: uuid, caseId: { type: String, required: true, index: true },
  submissionId: { type: String, required: true }, payload: { type: String, required: true },
  expiresAt: { type: Date, index: { expires: 0 } },
}, base));
CheckIn.schema.index({ caseId: 1, submissionId: 1 }, { unique: true });
export const WorkItem = mongoose.model('MonitoringWorkItem', new Schema({
  itemId: uuid, caseId: { type: String, required: true, index: true },
  kind: { type: String, enum: ['alert', 'support', 'intervention', 'appointment', 'note', 'correction', 'notification', 'communication'], required: true },
  status: { type: String, enum: ['OPEN', 'ACKNOWLEDGED', 'ESCALATED', 'ASSIGNED', 'SCHEDULED', 'COMPLETED', 'RESOLVED', 'CANCELLED'], default: 'OPEN' },
  payload: { type: String, required: true }, dueAt: Date,
  expiresAt: { type: Date, index: { expires: 0 } },
}, base));
export const ConsentRecord = mongoose.model('MonitoringConsent', new Schema({
  consentId: uuid, caseId: { type: String, required: true, index: true }, userId: String,
  version: String, processing: Boolean, voice: Boolean, language: String,
}, base));
const auditSchema = new Schema({
  auditId: uuid, caseId: { type: String, index: true }, actorId: String, role: String,
  action: String, previousStatus: String, newStatus: String, payload: String,
  expiresAt: { type: Date, default: () => new Date(Date.now() + Number(process.env.MONITORING_AUDIT_RETENTION_DAYS || 365) * 86400000), index: { expires: 0 } },
}, { ...base, timestamps: { createdAt: true, updatedAt: false } });
// Application append-only boundary; DB administrators still require separate access controls.
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne']) auditSchema.pre(op, function () { throw new Error('Audit records are append-only'); });
export const AuditLog = mongoose.model('MonitoringAudit', auditSchema);
export const monitoringModels = [MonitoringCase, CheckIn, WorkItem, ConsentRecord, AuditLog];

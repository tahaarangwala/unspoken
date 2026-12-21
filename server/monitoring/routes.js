import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { User } from '../models.js';
import { clean, fail, only } from '../validation.js';
import { MonitoringCase, CheckIn, WorkItem, ConsentRecord, AuditLog } from './models.js';
import { seal, reveal } from './crypto.js';
import { analyzeCheckIn, questions, thresholds, modelVersion } from './analysis.js';
import { channelReceipt, channels } from './channels.js';
export const geography = [{ state: 'Maharashtra', districts: ['Pune', 'Nagpur'] }, { state: 'Madhya Pradesh', districts: ['Bhopal', 'Indore'] }];
export const consentVersion = 'monitoring-demo-2026-09-v1';
const retention = () => new Date(Date.now() + Math.max(1, Number(process.env.MONITORING_RETENTION_DAYS || 180)) * 86400000);
const staffRoles = ['counsellor', 'district_officer', 'state_admin', 'national_admin'];
export function scopeFor(user) {
  if (user.role === 'member') return { userId: user.id };
  if (user.role === 'counsellor') return { counsellorId: user.id, consentActive: true };
  if (user.role === 'district_officer' && user.monitoringScope?.district && user.monitoringScope?.state) return { state: user.monitoringScope.state, district: user.monitoringScope.district, consentActive: true };
  if (user.role === 'state_admin' && user.monitoringScope?.state) return { state: user.monitoringScope.state, consentActive: true };
  if (user.role === 'national_admin') return { consentActive: true };
  fail(403, 'FORBIDDEN', 'This account is not authorized for well-being monitoring.');
}
export async function audit(user, action, caseId, previousStatus = '', newStatus = '', detail = '', session = null) {
  await AuditLog.create([{ actorId: user.id, role: user.role, action, caseId, previousStatus, newStatus, payload: seal({ detail }) }], { session });
}
const caseView = c => ({ caseId: c.caseId, reference: c.reference, state: c.state, district: c.district, consentActive: c.consentActive, assigned: !!c.counsellorId, ...reveal(c.payload) });
const itemView = i => ({ itemId: i.itemId, kind: i.kind, status: i.status, dueAt: i.dueAt, createdAt: i.createdAt, updatedAt: i.updatedAt, ...reveal(i.payload) });
async function getCase(user, caseId, session = null) {
  if (['state_admin', 'national_admin'].includes(user.role)) fail(403, 'AGGREGATE_ONLY', 'This role has aggregate access only.');
  const c = await MonitoringCase.findOne({ ...scopeFor(user), caseId }).session(session);
  if (!c) fail(404, 'NOT_FOUND', 'Case not found or access is not authorized.');
  return c;
}
async function historyFor(caseId, session = null) {
  const records = await CheckIn.find({ caseId }).sort({ createdAt: -1 }).limit(60).session(session);
  return records.reverse().map(r => ({ checkInId: r.checkInId, at: r.createdAt, ...reveal(r.payload) }));
}
async function createItem(caseId, kind, payload, session, dueAt) {
  const [item] = await WorkItem.create([{ caseId, kind, payload: seal(payload), expiresAt: retention(), dueAt }], { session }); return item;
}
export const monitoringRouter = Router();
monitoringRouter.use((req, _res, next) => { scopeFor(req.user); next(); });
monitoringRouter.get('/options', (_req, res) => res.json({ ok: true, geography, channels, thresholds: thresholds(), modelVersion, consentVersion }));
monitoringRouter.post('/enroll', async (req, res) => {
  if (req.user.role !== 'member') fail(403, 'FORBIDDEN', 'Beneficiary account required.');
  if (!req.user.emailVerified) fail(403, 'VERIFY_EMAIL', 'Verify your account email before enrolling. Use the local Dev inbox for this demo.');
  only(req.body, ['state', 'district', 'language', 'communication', 'channel', 'processing', 'privacy', 'terms', 'voice']);
  const b = req.body;
  if (b.processing !== true || b.privacy !== true || b.terms !== true) fail(400, 'CONSENT_REQUIRED', 'Read and acknowledge the demo privacy, terms and sensitive-data consent.');
  if (!geography.some(g => g.state === b.state && g.districts.includes(b.district)) || !['en', 'hi', 'mr'].includes(b.language) || !['TEXT', 'VOICE', 'VIDEO'].includes(b.communication) || !channels.includes(b.channel) || typeof b.voice !== 'boolean') fail(400, 'INVALID_INPUT', 'Choose valid location, language and communication preferences.');
  let record;
  await mongoose.connection.transaction(async session => {
    const counsellor = await User.findOne({ role: 'counsellor', 'monitoringScope.state': b.state, 'monitoringScope.district': b.district }).session(session);
    [record] = await MonitoringCase.create([{ userId: req.user.id, state: b.state, district: b.district, counsellorId: counsellor?.id,
      reference: `SUP-${randomUUID().slice(0, 8).toUpperCase()}`, payload: seal({ language: b.language, communication: b.communication, channel: b.channel, voiceConsent: b.voice,
        stage: 'Support intake', supportStatus: 'Awaiting case-worker follow-up', lastAssessment: null, nextCheckIn: new Date().toISOString(), demo: true }) }], { session });
    await ConsentRecord.create([{ caseId: record.caseId, userId: req.user.id, version: consentVersion, processing: true, voice: b.voice, language: b.language }], { session });
    await audit(req.user, 'CONSENT_AND_ENROLLMENT', record.caseId, '', 'ACTIVE', consentVersion, session);
  });
  res.status(201).json({ ok: true, case: caseView(record) });
});
monitoringRouter.get('/home', async (req, res) => {
  const cases = await MonitoringCase.find(scopeFor(req.user)).sort({ updatedAt: -1 }).limit(500);
  if (req.user.role === 'member') {
    const c = cases[0]; return res.json({ ok: true, role: req.user.role, case: c ? caseView(c) : null });
  }
  if (['state_admin', 'national_admin'].includes(req.user.role)) {
    const groupKey = req.user.role === 'national_admin' ? 'state' : 'district';
    const groups = Object.groupBy(cases, c => c[groupKey]);
    const rows = [];
    for (const [name, list] of Object.entries(groups)) {
      if (list.length < 5) { rows.push({ name, suppressed: true }); continue; }
      const ids = list.map(c => c.caseId); const items = await WorkItem.find({ caseId: { $in: ids } });
      const values = list.map(c => reveal(c.payload).lastAssessment?.score).filter(n => typeof n === 'number');
      const alerts = items.filter(i => i.kind === 'alert');
      const resolved = alerts.filter(i => ['RESOLVED', 'COMPLETED'].includes(i.status));
      rows.push({ name, cases: list.length, averageScore: values.length >= 5 ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null,
        pendingAlerts: alerts.filter(i => !['RESOLVED', 'CANCELLED'].includes(i.status)).length,
        completedInterventions: items.filter(i => i.kind === 'intervention' && i.status === 'COMPLETED').length,
        supportRequests: items.filter(i => i.kind === 'support').length,
        responseHours: resolved.length ? Math.round(resolved.reduce((sum, i) => sum + (i.updatedAt - i.createdAt) / 3600000, 0) / resolved.length) : null });
    }
    const authorizedIds = cases.map(c => c.caseId);
    const checks = await CheckIn.find({ caseId: { $in: authorizedIds }, createdAt: { $gte: new Date(Date.now() - 90 * 86400000) } }).sort({ createdAt: 1 });
    const weeks = new Map();
    for (const check of checks) {
      const date = new Date(check.createdAt); date.setUTCHours(0, 0, 0, 0); date.setUTCDate(date.getUTCDate() - date.getUTCDay());
      const key = date.toISOString(); const score = reveal(check.payload).assessment.score;
      if (!weeks.has(key)) weeks.set(key, new Map());
      if (typeof score === 'number') weeks.get(key).set(check.caseId, score);
    }
    const trend = [...weeks].filter(([, scores]) => scores.size >= 5).map(([at, scores]) => ({ at, assessment: { score: Math.round([...scores.values()].reduce((a,b) => a+b, 0) / scores.size), change: null } }));
    await audit(req.user, 'AGGREGATE_DASHBOARD_READ', 'AGGREGATE');
    return res.json({ ok: true, role: req.user.role, groups: rows, trend, suppression: 'Groups smaller than five are suppressed. Demo aggregates only; no individual narratives.', modelVersion });
  }
  const rows = [];
  for (const c of cases) {
    const view = caseView(c); const items = await WorkItem.find({ caseId: c.caseId, kind: { $in: ['alert', 'support', 'appointment', 'intervention'] } });
    rows.push({ caseId: c.caseId, reference: c.reference, state: c.state, district: c.district, stage: view.stage, assigned: view.assigned,
      score: view.lastAssessment?.score ?? null, category: view.lastAssessment?.category || 'INSUFFICIENT_DATA',
      priority: view.override?.priority || view.lastAssessment?.prediction.priority || 'ROUTINE', trend: view.lastAssessment?.trend || 'No check-ins yet',
      pendingAlerts: items.filter(i => i.kind === 'alert' && !['RESOLVED', 'CANCELLED'].includes(i.status)).length,
      requests: items.filter(i => i.kind === 'support').length, completed: items.filter(i => i.kind === 'intervention' && i.status === 'COMPLETED').length,
      dueAt: items.filter(i => i.kind === 'appointment' && !['COMPLETED', 'CANCELLED'].includes(i.status)).sort((a,b) => a.dueAt - b.dueAt)[0]?.dueAt,
      updatedAt: c.updatedAt });
  }
  await audit(req.user, 'WORK_QUEUE_READ', 'SCOPED_QUEUE');
  res.json({ ok: true, role: req.user.role, cases: rows });
});
monitoringRouter.get('/cases/:id', async (req, res) => {
  const c = await getCase(req.user, req.params.id); const view = caseView(c);
  const district = req.user.role === 'district_officer';
  const allowedKinds = req.user.role === 'member' ? ['support', 'intervention', 'appointment', 'correction', 'notification', 'communication'] : district ? ['alert', 'support', 'intervention', 'appointment', 'correction'] : null;
  const items = await WorkItem.find({ caseId: c.caseId, ...(allowedKinds ? { kind: { $in: allowedKinds } } : {}) }).sort({ createdAt: -1 }).limit(100);
  const history = district ? [] : await historyFor(c.caseId);
  const caseData = district ? { caseId: c.caseId, reference: c.reference, state: c.state, district: c.district, assigned: !!c.counsellorId, stage: view.stage, supportStatus: view.supportStatus, priority: view.override?.priority || view.lastAssessment?.prediction.priority } : view;
  const safeItems = items.map(itemView).map(i => district || req.user.role === 'member' ? { itemId: i.itemId, kind: i.kind, status: i.status, dueAt: i.dueAt, createdAt: i.createdAt, type: i.type, summary: i.publicSummary || 'Private record available to assigned counsellor.', outcome: i.publicOutcome } : i);
  const auditRows = req.user.role === 'member' ? [] : await AuditLog.find({ caseId: c.caseId }).sort({ createdAt: -1 }).limit(100).select('action role previousStatus newStatus createdAt -_id').lean();
  await audit(req.user, 'CASE_READ', c.caseId);
  res.json({ ok: true, case: caseData, history, items: safeItems, audit: auditRows });
});
monitoringRouter.post('/cases/:id/check-ins', async (req, res) => {
  only(req.body, ['answers', 'text', 'wantsCounsellor', 'voiceDemo', 'channel', 'submissionId']);
  const b = req.body; only(b.answers, questions);
  if (Object.values(b.answers).some(v => v !== null && (!Number.isInteger(v) || v < 0 || v > 3)) || typeof b.wantsCounsellor !== 'boolean' || typeof b.voiceDemo !== 'boolean' || !channels.includes(b.channel) || !/^[a-f0-9-]{36}$/i.test(b.submissionId || '')) fail(400, 'INVALID_INPUT', 'Check the check-in answers and submission reference.');
  const text = b.text === '' ? '' : clean(b.text, 'optional response', 1, 2000);
  if (req.user.role !== 'member') fail(403, 'FORBIDDEN', 'Only the person can submit their check-in.');
  let assessment;
  await mongoose.connection.transaction(async session => {
    const c = await getCase(req.user, req.params.id, session); const data = reveal(c.payload);
    if (!c.consentActive || (b.voiceDemo && !data.voiceConsent)) fail(403, 'CONSENT_REQUIRED', 'Active processing consent and separate voice consent are required.');
    const prior = await CheckIn.findOne({ caseId: c.caseId, submissionId: b.submissionId }).session(session);
    if (prior) { assessment = reveal(prior.payload).assessment; return; }
    const history = await historyFor(c.caseId, session);
    const openRequests = await WorkItem.countDocuments({ caseId: c.caseId, kind: 'support', status: { $in: ['OPEN', 'ASSIGNED'] } }).session(session);
    const upcomingEvent = !!await WorkItem.exists({ caseId: c.caseId, kind: 'appointment', dueAt: { $gt: new Date(), $lt: new Date(Date.now() + 7 * 86400000) }, status: { $nin: ['COMPLETED', 'CANCELLED'] } }).session(session);
    assessment = analyzeCheckIn({ ...b, text }, history, { openRequests, upcomingEvent });
    await CheckIn.create([{ caseId: c.caseId, submissionId: b.submissionId, payload: seal({ answers: b.answers, text, wantsCounsellor: b.wantsCounsellor, receipt: channelReceipt(b.channel), assessment }), expiresAt: retention() }], { session });
    c.payload = seal({ ...data, lastAssessment: assessment, nextCheckIn: new Date(Date.now() + 7 * 86400000).toISOString(), override: null }); c.version++; await c.save({ session });
    if (assessment.needsAlert) await createItem(c.caseId, 'alert', { type: assessment.prediction.priority, assessment, publicSummary: 'A trained person can review your recent support needs.', protocol: 'Demo queue only. Contact a human responder immediately for urgent safety; no external responder is notified.' }, session);
    if (b.wantsCounsellor) await createItem(c.caseId, 'support', { type: 'Counselling', publicSummary: 'Counsellor follow-up requested by you.' }, session);
    await createItem(c.caseId, 'communication', { type: b.channel, publicSummary: channelReceipt(b.channel).message }, session);
    await audit(req.user, 'CHECK_IN_ANALYZED', c.caseId, '', assessment.prediction.priority, modelVersion, session);
  });
  res.status(201).json({ ok: true, assessment, message: 'Your check-in is saved. You can request support at any time. No real responder has been contacted by this demo.' });
});
monitoringRouter.post('/cases/:id/consent', async (req, res) => {
  only(req.body, ['processing', 'voice']);
  if (req.user.role !== 'member' || typeof req.body.processing !== 'boolean' || typeof req.body.voice !== 'boolean') fail(400, 'INVALID_INPUT', 'Choose your consent preferences.');
  await mongoose.connection.transaction(async session => {
    const c = await getCase(req.user, req.params.id, session); const data = reveal(c.payload); const old = c.consentActive;
    c.consentActive = req.body.processing; c.payload = seal({ ...data, voiceConsent: req.body.processing && req.body.voice }); c.version++; await c.save({ session });
    await ConsentRecord.create([{ caseId: c.caseId, userId: req.user.id, version: consentVersion, processing: c.consentActive, voice: req.body.processing && req.body.voice, language: data.language }], { session });
    await audit(req.user, 'CONSENT_CHANGED', c.caseId, String(old), String(c.consentActive), '', session);
  }); res.json({ ok: true });
});
monitoringRouter.post('/cases/:id/requests', async (req, res) => {
  only(req.body, ['type', 'text']);
  if (req.user.role !== 'member' || !['Counselling', 'Safety / threat', 'Legal aid', 'Financial assistance', 'Rehabilitation', 'Correction'].includes(req.body.type)) fail(400, 'INVALID_INPUT', 'Choose a support request type.');
  const text = req.body.text === '' ? '' : clean(req.body.text, 'request', 1, 1000);
  await mongoose.connection.transaction(async session => {
    const c = await getCase(req.user, req.params.id, session); if (!c.consentActive) fail(403, 'CONSENT_REQUIRED', 'Restore monitoring consent to submit requests, or contact support directly.');
    const item = await createItem(c.caseId, req.body.type === 'Correction' ? 'correction' : 'support', { type: req.body.type, text, publicSummary: `${req.body.type} requested by you.` }, session);
    if (req.body.type === 'Safety / threat') await createItem(c.caseId, 'alert', { type: 'URGENT', publicSummary: 'Safety review requested', protocol: 'Human response required. This prototype does not contact emergency services.' }, session);
    c.version++; await c.save({ session }); await audit(req.user, 'SUPPORT_REQUESTED', c.caseId, '', item.status, req.body.type, session);
  }); res.status(201).json({ ok: true });
});
monitoringRouter.get('/staff', async (req, res) => {
  if (req.user.role !== 'district_officer') fail(403, 'FORBIDDEN', 'District assignment permission required.');
  const users = await User.find({ role: 'counsellor', 'monitoringScope.state': req.user.monitoringScope.state, 'monitoringScope.district': req.user.monitoringScope.district }).select('id -_id');
  res.json({ ok: true, staff: users.map((u, i) => ({ id: u.id, label: `Authorized district counsellor ${i + 1}` })) });
});
monitoringRouter.post('/cases/:id/assign', async (req, res) => {
  only(req.body, ['counsellorId']); if (req.user.role !== 'district_officer') fail(403, 'FORBIDDEN', 'District assignment permission required.');
  const counsellorId = clean(req.body.counsellorId, 'counsellor reference');
  await mongoose.connection.transaction(async session => {
    const c = await getCase(req.user, req.params.id, session);
    if (!await User.exists({ id: counsellorId, role: 'counsellor', 'monitoringScope.state': c.state, 'monitoringScope.district': c.district }).session(session)) fail(403, 'FORBIDDEN', 'Counsellor must be authorized for this district.');
    const previous = c.counsellorId; c.counsellorId = counsellorId; c.version++; await c.save({ session }); await audit(req.user, 'CASE_ASSIGNED', c.caseId, previous || 'UNASSIGNED', counsellorId, '', session);
  }); res.json({ ok: true });
});
monitoringRouter.post('/cases/:id/actions', async (req, res) => {
  only(req.body, ['kind', 'type', 'text', 'dueAt', 'authorized', 'priority', 'stage']);
  if (!['counsellor', 'district_officer'].includes(req.user.role)) fail(403, 'FORBIDDEN', 'Human-review permission required.');
  const b = req.body; const type = clean(b.type, 'action type', 2, 100); const text = clean(b.text, 'reason or note', 3, 1500);
  if (!['note', 'intervention', 'appointment', 'override', 'stage'].includes(b.kind)) fail(400, 'INVALID_INPUT', 'Unknown action.');
  if (req.user.role === 'district_officer' && !['intervention', 'stage'].includes(b.kind)) fail(403, 'FORBIDDEN', 'Clinical notes and prioritization are restricted to assigned counsellors.');
  if (b.authorized !== true) fail(400, 'HUMAN_AUTHORIZATION', 'Explicit human authorization is required.');
  if (b.kind === 'override' && !['ROUTINE', 'FOLLOW_UP', 'PRIORITY', 'URGENT'].includes(b.priority)) fail(400, 'INVALID_INPUT', 'Choose a review priority.');
  const stages = ['Support intake', 'Investigation', 'Trial', 'Rehabilitation', 'Compensation', 'Protection'];
  if (b.kind === 'stage' && !stages.includes(b.stage)) fail(400, 'INVALID_INPUT', 'Choose a case-support stage.');
  const dueAt = b.dueAt ? new Date(b.dueAt) : null;
  if (b.kind === 'appointment' && (!dueAt || !Number.isFinite(+dueAt) || dueAt <= new Date())) fail(400, 'INVALID_INPUT', 'Choose a future appointment time.');
  await mongoose.connection.transaction(async session => {
    const c = await getCase(req.user, req.params.id, session); const data = reveal(c.payload);
    let previous = ''; let next = b.kind;
    if (b.kind === 'override') { previous = data.override?.priority || data.lastAssessment?.prediction.priority || 'ROUTINE'; next = b.priority; data.override = { priority: b.priority, reason: text, at: new Date().toISOString() }; }
    else if (b.kind === 'stage') { previous = data.stage; next = b.stage; data.stage = b.stage; data.supportStatus = type; }
    else await createItem(c.caseId, b.kind, { type, text, publicSummary: b.kind === 'note' ? undefined : `Human-authorized ${type}. Demo coordination only.`, authorizedBy: req.user.id, authorizedAt: new Date().toISOString() }, session, dueAt);
    c.payload = seal(data); c.version++; await c.save({ session });
    await audit(req.user, `HUMAN_${b.kind.toUpperCase()}`, c.caseId, previous, next, text, session);
  }); res.status(201).json({ ok: true });
});
const transitions = { OPEN: ['ACKNOWLEDGED', 'ASSIGNED', 'ESCALATED', 'RESOLVED', 'COMPLETED', 'CANCELLED'], ACKNOWLEDGED: ['ASSIGNED', 'ESCALATED', 'RESOLVED'], ASSIGNED: ['COMPLETED', 'ESCALATED', 'CANCELLED'], ESCALATED: ['ACKNOWLEDGED', 'ASSIGNED', 'RESOLVED'], SCHEDULED: ['COMPLETED', 'CANCELLED'], COMPLETED: [], RESOLVED: [], CANCELLED: [] };
monitoringRouter.patch('/cases/:id/items/:itemId', async (req, res) => {
  only(req.body, ['status', 'note']); if (!['counsellor', 'district_officer'].includes(req.user.role)) fail(403, 'FORBIDDEN', 'Human-review permission required.');
  const note = clean(req.body.note, 'outcome or reason', 3, 1000);
  await mongoose.connection.transaction(async session => {
    const c = await getCase(req.user, req.params.id, session);
    const item = await WorkItem.findOne({ itemId: req.params.itemId, caseId: c.caseId }).session(session);
    if (!item || !['alert', 'support', 'intervention', 'appointment', 'correction'].includes(item.kind)) fail(404, 'NOT_FOUND', 'Actionable item not found.');
    if (req.user.role === 'district_officer' && item.kind === 'appointment') fail(403, 'FORBIDDEN', 'Assigned counsellor manages appointments.');
    if (!transitions[item.status].includes(req.body.status)) fail(409, 'INVALID_TRANSITION', 'This item changed or the transition is not allowed.');
    const previous = item.status; item.status = req.body.status; item.payload = seal({ ...reveal(item.payload), outcome: note, publicOutcome: ['RESOLVED', 'COMPLETED'].includes(item.status) ? 'Human review completed; follow-up outcome recorded.' : undefined }); await item.save({ session });
    c.version++; await c.save({ session });
    await createItem(c.caseId, 'notification', { type: 'Support update', publicSummary: `${item.kind} status updated to ${item.status.toLowerCase()}.` }, session);
    await audit(req.user, 'ITEM_STATUS_CHANGED', c.caseId, previous, item.status, note, session);
  }); res.json({ ok: true });
});
export { staffRoles };

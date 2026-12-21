import { beforeAll, beforeEach, afterAll, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { app } from '../app.js';
import { connectDatabase } from '../db.js';
import { User, Session } from '../models.js';
import { hashPassword } from '../../src/services/crypto.js';
import { MonitoringCase, CheckIn, WorkItem, ConsentRecord, AuditLog } from './models.js';
import { reveal, seal } from './crypto.js';
import { questions } from './analysis.js';
import { scanOverdueCheckIns } from './scheduler.js';
let mongo, member, stranger, counsellor, outsideCounsellor, district, state, national, agent, record;
const send = (a, method, url, data) => a[method](`/api/monitoring${url}`).set('X-Unspoken-Client', 'web').send(data);
async function login(u) { const a = request.agent(app); expect((await a.post('/api/auth/login').set('X-Unspoken-Client', 'web').send({ email: u.email, password: 'SupportDemo123' })).status).toBe(200); return a; }
const enrollment = { state: 'Maharashtra', district: 'Pune', language: 'en', communication: 'TEXT', channel: 'WEB', privacy: true, terms: true, processing: true, voice: false };
const checkin = (n = 3) => ({ answers: Object.fromEntries(questions.map(q => [q, n])), text: '', wantsCounsellor: true, voiceDemo: false, channel: 'CHATBOT', submissionId: randomUUID() });
beforeAll(async () => {
  process.env.MONITORING_ENCRYPTION_KEY ||= '1'.repeat(64);
  mongo = await MongoMemoryReplSet.create({ binary: { version: '7.0.14', downloadDir: path.resolve('.mongo/bin') }, replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDatabase(mongo.getUri('monitoring_test'));
}, 180000);
afterAll(async () => { await mongoose.disconnect(); if (mongo) await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([User, Session, MonitoringCase, CheckIn, WorkItem, ConsentRecord].map(m => m.deleteMany({})));
  const passwordHash = await hashPassword('SupportDemo123');
  [member, stranger, counsellor, outsideCounsellor, district, state, national] = await User.create([
    ['person', 'member', {}], ['stranger', 'member', {}], ['counsellor', 'counsellor', { state: 'Maharashtra', district: 'Pune' }],
    ['outside', 'counsellor', { state: 'Maharashtra', district: 'Nagpur' }], ['district', 'district_officer', { state: 'Maharashtra', district: 'Pune' }],
    ['state', 'state_admin', { state: 'Maharashtra' }], ['national', 'national_admin', {}],
  ].map(([name, role, monitoringScope]) => ({ email: `${name}@example.test`, role, monitoringScope, passwordHash, emailVerified: true })));
  agent = await login(member);
  const result = await send(agent, 'post', '/enroll', enrollment); expect(result.status).toBe(201); record = result.body.case;
});
it('stores explicit consent and encrypted check-ins with human review alerts and no automatic intervention', async () => {
  const result = await send(agent, 'post', `/cases/${record.caseId}/check-ins`, checkin()); expect(result.status).toBe(201); expect(result.body.assessment.prediction.priority).toBe('URGENT');
  expect(await ConsentRecord.countDocuments({ caseId: record.caseId })).toBe(1);
  expect(await WorkItem.countDocuments({ caseId: record.caseId, kind: 'alert' })).toBe(1);
  expect(await WorkItem.countDocuments({ caseId: record.caseId, kind: 'intervention' })).toBe(0);
  const saved = await CheckIn.findOne(); expect(saved.payload).not.toContain('answers'); expect(reveal(saved.payload).assessment.score).toBeGreaterThan(80);
});
it('protects ownership, assigned-counsellor access and aggregate-only roles', async () => {
  for (const u of [stranger, outsideCounsellor, state, national]) {
    const a = await login(u); const r = await send(a, 'get', `/cases/${record.caseId}`); expect([403,404]).toContain(r.status);
  }
  const a = await login(counsellor); expect((await send(a, 'get', `/cases/${record.caseId}`)).status).toBe(200);
});
it('withdrawal blocks submissions and staff access; voice simulation needs separate consent', async () => {
  expect((await send(agent, 'post', `/cases/${record.caseId}/check-ins`, { ...checkin(), voiceDemo: true })).status).toBe(403);
  expect((await send(agent, 'post', `/cases/${record.caseId}/consent`, { processing: false, voice: false })).status).toBe(200);
  expect((await send(agent, 'post', `/cases/${record.caseId}/check-ins`, checkin())).status).toBe(403);
  const a = await login(counsellor); expect((await send(a, 'get', `/cases/${record.caseId}`)).status).toBe(404);
});
it('deduplicates concurrent submissions and rejects client-supplied scores', async () => {
  const b = checkin(); const r = await Promise.all([send(agent, 'post', `/cases/${record.caseId}/check-ins`, b), send(agent, 'post', `/cases/${record.caseId}/check-ins`, b)]);
  expect(r.map(x => x.status)).toEqual([201,201]); expect(await CheckIn.countDocuments()).toBe(1);
  expect((await send(agent, 'post', `/cases/${record.caseId}/check-ins`, { ...checkin(), score: 0 })).status).toBe(400);
});
it('supports human acknowledgement, intervention, appointment, override and outcome with an audit trail', async () => {
  await send(agent, 'post', `/cases/${record.caseId}/check-ins`, checkin()); const a = await login(counsellor);
  const item = await WorkItem.findOne({ caseId: record.caseId, kind: 'alert' });
  expect((await send(a, 'patch', `/cases/${record.caseId}/items/${item.itemId}`, { status: 'ACKNOWLEDGED', note: 'Reviewed by demo counsellor' })).status).toBe(200);
  const action = { kind: 'intervention', type: 'Counsellor follow-up', text: 'Human review completed; person requested follow-up', authorized: true };
  expect((await send(a, 'post', `/cases/${record.caseId}/actions`, { ...action, authorized: false })).status).toBe(400);
  expect((await send(a, 'post', `/cases/${record.caseId}/actions`, action)).status).toBe(201);
  expect((await send(a, 'post', `/cases/${record.caseId}/actions`, { ...action, kind: 'appointment', dueAt: new Date(Date.now() + 86400000).toISOString() })).status).toBe(201);
  expect((await send(a, 'post', `/cases/${record.caseId}/actions`, { ...action, kind: 'override', priority: 'FOLLOW_UP' })).status).toBe(201);
  expect((await send(a, 'patch', `/cases/${record.caseId}/items/${item.itemId}`, { status: 'RESOLVED', note: 'Follow-up arranged by human reviewer' })).status).toBe(200);
  expect(await AuditLog.countDocuments({ caseId: record.caseId, action: 'HUMAN_OVERRIDE' })).toBe(1);
  await expect(AuditLog.deleteMany({ caseId: record.caseId })).rejects.toThrow('append-only');
});
it('redacts narratives from district staff and enforces district assignment boundaries', async () => {
  await send(agent, 'post', `/cases/${record.caseId}/requests`, { type: 'Safety / threat', text: 'Private narrative that must not reach district staff' });
  const a = await login(district); const detail = await send(a, 'get', `/cases/${record.caseId}`);
  expect(JSON.stringify(detail.body)).not.toContain('Private narrative'); expect(detail.body.history).toEqual([]);
  expect((await send(a, 'post', `/cases/${record.caseId}/assign`, { counsellorId: outsideCounsellor.id })).status).toBe(403);
  expect((await send(a, 'post', `/cases/${record.caseId}/assign`, { counsellorId: counsellor.id })).status).toBe(200);
});
it('suppresses small aggregate groups and does not expose case or user IDs', async () => {
  const a = await login(state); const result = await send(a, 'get', '/home'); expect(result.body.groups[0].suppressed).toBe(true);
  expect(JSON.stringify(result.body)).not.toContain(record.caseId); expect(JSON.stringify(result.body)).not.toContain(member.id);
});
it('schedules one access-aware follow-up without increasing the distress score', async () => {
  const c = await MonitoringCase.findOne({ caseId: record.caseId }); const data = reveal(c.payload); data.nextCheckIn = new Date(Date.now() - 86400000).toISOString(); c.payload = seal(data); await c.save();
  await scanOverdueCheckIns(); await scanOverdueCheckIns(); expect(await WorkItem.countDocuments({ caseId: c.caseId, kind: 'alert' })).toBe(1);
  expect(reveal((await MonitoringCase.findById(c._id)).payload).lastAssessment).toBeNull();
});

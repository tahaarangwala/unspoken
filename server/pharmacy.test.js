import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import path from 'node:path';
import { app } from './app.js';
import { connectDatabase } from './db.js';
import { User, Prescription, Order, Session } from './models.js';
import { hashPassword } from '../src/services/crypto.js';
import { demoMedicine, demoDelivery } from './seed.js';
import { importLegacyPatients } from './import-legacy.js';
let mongo, patient, other, minor, pharmacist, doctor, prescription, patientAgent, staffAgent;
const send = (agent, method, url, body) => agent[method](url).set('X-Unspoken-Client', 'web').send(body);
async function login(user) {
  const agent = request.agent(app); const result = await send(agent, 'post', '/api/auth/login', { email: user.email, password: 'DemoPassword123' });
  expect(result.status).toBe(200); return agent;
}
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ binary: { version: '7.0.14', downloadDir: path.resolve('.mongo/bin') }, replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDatabase(mongo.getUri('unspoken_test'));
}, 180000);
afterAll(async () => { await mongoose.disconnect(); if (mongo) await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Prescription.deleteMany({}), Order.deleteMany({}), Session.deleteMany({})]);
  const passwordHash = await hashPassword('DemoPassword123');
  [patient, other, minor, pharmacist, doctor] = await User.create([
    { email: 'adult@example.test', role: 'member', dateOfBirth: '1995-01-01' },
    { email: 'other@example.test', role: 'member', dateOfBirth: '1995-01-01' },
    { email: 'minor@example.test', role: 'member', dateOfBirth: `${new Date().getUTCFullYear() - 15}-01-01` },
    { email: 'staff@example.test', role: 'pharmacist' },
    { email: 'doctor@example.test', role: 'professional' },
  ].map(u => ({ ...u, passwordHash, fullName: 'Test Person', phone: '0000000000', displayName: 'Anonymous test identity' })));
  prescription = await Prescription.create({ patientId: patient.id, doctorId: doctor.id, medicines: [demoMedicine], expiryDate: new Date(Date.now() + 86400000) });
  patientAgent = await login(patient); staffAgent = await login(pharmacist);
});
const orderBody = () => ({ prescriptionId: prescription.prescriptionId, delivery: demoDelivery, paymentMethod: 'UPI' });
describe('real MongoDB and HTTP pharmacy boundaries', () => {
  it('allows an authenticated adult to list and verify prescriptions', async () => {
    expect((await patientAgent.get('/api/prescriptions')).body.prescriptions).toHaveLength(1);
    expect((await send(patientAgent, 'post', `/api/prescriptions/${prescription.prescriptionId}/verify`, {})).body.verification.status).toBe('VERIFIED');
  });
  it('blocks under-18 ordering and verification even through direct requests', async () => {
    const agent = await login(minor); prescription.patientId = minor.id; await prescription.save();
    expect((await send(agent, 'post', '/api/orders', orderBody())).status).toBe(403);
    expect((await send(agent, 'post', `/api/prescriptions/${prescription.prescriptionId}/verify`, {})).status).toBe(403);
  });
  it('rejects changing a recorded minor DOB and ignores no client eligibility flags', async () => {
    const agent = await login(minor);
    expect((await send(agent, 'patch', '/api/profile', { fullName: 'Demo Person', phone: '0000000000', dateOfBirth: '1990-01-01' })).status).toBe(409);
    expect((await send(agent, 'post', '/api/orders', { ...orderBody(), age: 30 })).status).toBe(400);
  });
  it('does not disclose or order another patient prescription', async () => {
    const agent = await login(other);
    expect((await agent.get(`/api/prescriptions/${prescription.prescriptionId}`)).status).toBe(404);
    expect((await send(agent, 'post', '/api/orders', orderBody())).status).toBe(404);
  });
  it.each([['EXPIRED', 'EXPIRED'], ['USED', 'ALREADY_USED'], ['CANCELLED', 'CANCELLED']])('rejects %s prescriptions', async (status, code) => {
    prescription.status = status; await prescription.save();
    const res = await send(patientAgent, 'post', `/api/prescriptions/${prescription.prescriptionId}/verify`, {});
    expect(res.status).toBe(409); expect(res.body.error.code).toBe(code);
    expect((await send(patientAgent, 'post', '/api/orders', orderBody())).status).toBe(409);
  });
  it('checks expiry timestamp even when the state still says ACTIVE', async () => {
    prescription.expiryDate = new Date(Date.now() - 1); await prescription.save();
    expect((await send(patientAgent, 'post', '/api/orders', orderBody())).body.error.code).toBe('EXPIRED');
  });
  it('creates exactly one order under concurrent requests, including database uniqueness', async () => {
    const responses = await Promise.all(Array.from({ length: 6 }, () => send(patientAgent, 'post', '/api/orders', orderBody())));
    expect(responses.filter(r => r.status === 201)).toHaveLength(1);
    expect(responses.filter(r => r.status === 409)).toHaveLength(5);
    expect(await Order.countDocuments()).toBe(1);
    const p = await Prescription.findById(prescription._id); expect(p.status).toBe('USED'); expect(p.usedAt).toBeTruthy();
    const o = await Order.findOne(); expect(p.orderId).toBe(o.orderId);
    await expect(Order.create({ patientId: patient.id, prescriptionId: p.prescriptionId })).rejects.toMatchObject({ code: 11000 });
  });
  it('rejects arbitrary medicines, patient IDs and prices from the frontend', async () => {
    for (const extra of [{ medicines: [{ medicineName: 'anything' }] }, { patientId: other.id }, { total: 1 }]) expect((await send(patientAgent, 'post', '/api/orders', { ...orderBody(), ...extra })).status).toBe(400);
    const result = await send(patientAgent, 'post', '/api/orders', orderBody()); expect(result.body.order.medicines[0].medicineName).toBe(demoMedicine.medicineName); expect(result.body.order.total).toBe(100);
  });
  it('routes review medicines to staff and prevents skipping fulfillment states', async () => {
    prescription.medicines[0].requiresPharmacistReview = true; await prescription.save();
    expect((await send(patientAgent, 'post', `/api/prescriptions/${prescription.prescriptionId}/verify`, {})).body.verification.status).toBe('REQUIRES_PHARMACIST_REVIEW');
    const { body } = await send(patientAgent, 'post', '/api/orders', orderBody()); expect(body.order.status).toBe('PHARMACIST_REVIEW_REQUIRED');
    const url = `/api/pharmacy/orders/${body.order.orderId}/status`;
    expect((await send(staffAgent, 'patch', url, { status: 'SHIPPED' })).status).toBe(409);
    expect((await send(staffAgent, 'patch', url, { status: 'CONFIRMED' })).body.order.pharmacistReviewStatus).toBe('APPROVED');
  });
  it('staff can advance an order; owner can track; staff cannot see anonymous identity', async () => {
    const { body } = await send(patientAgent, 'post', '/api/orders', orderBody()); const id = body.order.orderId;
    for (const status of ['VERIFICATION', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) expect((await send(staffAgent, 'patch', `/api/pharmacy/orders/${id}/status`, { status })).status).toBe(200);
    const result = await patientAgent.get(`/api/orders/${id}`); expect(result.body.order.status).toBe('DELIVERED'); expect(result.body.order.statusHistory).toHaveLength(7);
    const staff = await staffAgent.get('/api/pharmacy/orders'); expect(JSON.stringify(staff.body)).not.toContain(patient.id); expect(JSON.stringify(staff.body)).not.toContain('Anonymous');
    const outsider = await login(other); expect((await outsider.get(`/api/orders/${id}`)).status).toBe(404);
  });
  it('protects every staff operation and signed-out patient access', async () => {
    expect((await request(app).get('/api/prescriptions')).status).toBe(401);
    expect((await patientAgent.get('/api/pharmacy/orders')).status).toBe(403);
    expect((await send(patientAgent, 'patch', '/api/pharmacy/orders/example/status', { status: 'CONFIRMED' })).status).toBe(403);
    expect((await send(patientAgent, 'post', '/api/prescriptions', {})).status).toBe(403);
  });
  it('validates address, payment, profile and non-orderable medicine rules', async () => {
    expect((await send(patientAgent, 'post', '/api/orders', { ...orderBody(), delivery: {} })).status).toBe(400);
    expect((await send(patientAgent, 'post', '/api/orders', { ...orderBody(), paymentMethod: 'REAL_CARD' })).status).toBe(400);
    patient.dateOfBirth = undefined; await patient.save(); expect((await send(patientAgent, 'post', '/api/orders', orderBody())).body.error.code).toBe('INCOMPLETE_PROFILE');
    patient.dateOfBirth = '1990-01-01'; await patient.save(); prescription.medicines[0].orderable = false; await prescription.save();
    expect((await send(patientAgent, 'post', '/api/orders', orderBody())).status).toBe(422);
  });
  it('requires CSRF header, rejects foreign origins and invalidates logged-out sessions', async () => {
    expect((await patientAgent.post('/api/orders').send(orderBody())).status).toBe(403);
    expect((await send(patientAgent, 'post', '/api/orders', orderBody()).set('Origin', 'https://other.example')).status).toBe(403);
    await send(patientAgent, 'post', '/api/auth/logout', {}); expect((await patientAgent.get('/api/prescriptions')).status).toBe(401);
  });
  it('uses shared registration and login without exposing email in the public identity', async () => {
    const agent = request.agent(app); const values = { email: 'new@example.test', password: 'NewPassword123', ageConfirmed: true, consentAccepted: true };
    expect((await send(agent, 'post', '/api/auth/register', { ...values, consentAccepted: false })).status).toBe(400);
    const result = await send(agent, 'post', '/api/auth/register', values); expect(result.status).toBe(201); expect(result.body.user.email).toBeUndefined(); expect(result.headers['set-cookie'][0]).toContain('HttpOnly');
    expect((await agent.get('/api/auth/me')).body.user.id).toBe(result.body.user.id);
  });
  it('imports legacy patient credentials and preserves IDs without importing staff privileges', async () => {
    const record = { id: 'usr_0123456789abcdef', email: 'legacy@example.test', passwordHash: await hashPassword('DemoPassword123'), role: 'member', anonNumber: 4821 };
    const result = await importLegacyPatients([record, { ...record, role: 'admin', email: 'legacy-admin@example.test' }]);
    expect(result).toEqual({ imported: 1, skippedStaff: 1 });
    const agent = await login(record); expect((await agent.get('/api/auth/me')).body.user.id).toBe(record.id);
    expect((await agent.get('/api/pharmacy/orders')).status).toBe(403);
    expect((await importLegacyPatients([record])).imported).toBe(0);
  });
});

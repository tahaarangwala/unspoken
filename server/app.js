import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { authRouter, authenticate, pharmacyAdmin } from './auth.js';
import { User, Session, Prescription, Order, transitions } from './models.js';
import { config } from './config.js';
import { ApiError, fail, only, clean, dateOfBirth, eligible, validateDelivery, deliveryFields } from './validation.js';
import { ownedPrescription, verify, createOrder, updateStatus } from './services/pharmacyService.js';
import { wellnessPharmacyService } from './services/wellnessPharmacyService.js';
import { monitoringRouter } from './monitoring/routes.js';
import { MonitoringCase, CheckIn, WorkItem, ConsentRecord } from './monitoring/models.js';
export const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }), cookieParser());
app.use('/api', (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Unspoken-Client') !== 'web') fail(403, 'CSRF', 'Missing request protection header.');
  if (req.get('origin') && !config.origins.includes(req.get('origin'))) fail(403, 'ORIGIN', 'Origin is not allowed.');
  next();
});
app.use('/api', rateLimit({ windowMs: 60000, limit: 240, message: { ok: false, error: { code: 'RATE_LIMIT', message: 'Too many requests. Try again shortly.' } } }));
app.locals.deleteAccount = async userId => mongoose.connection.transaction(async session => {
  const monitoringCase = await MonitoringCase.findOne({ userId }).session(session);
  if (monitoringCase) {
    const filter = { caseId: monitoringCase.caseId };
    await CheckIn.deleteMany(filter, { session }); await WorkItem.deleteMany(filter, { session });
    await ConsentRecord.deleteMany(filter, { session }); await MonitoringCase.deleteOne(filter, { session });
  }
  await Order.deleteMany({ patientId: userId }, { session }); await Prescription.deleteMany({ patientId: userId }, { session });
  await Session.deleteMany({ userId }, { session }); await User.deleteOne({ id: userId }, { session });
});
app.get('/api/health', (_req, res) => res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({ ok: mongoose.connection.readyState === 1, demo: true }));
app.use('/api/auth', authRouter);
app.use('/api', authenticate);
app.use('/api/monitoring', monitoringRouter);
app.get('/api/profile', (req, res) => res.json({ ok: true, profile: { fullName: req.user.fullName || '', dateOfBirth: req.user.dateOfBirth || '', phone: req.user.phone || '', email: req.user.email, delivery: req.user.delivery || {} }, deliveryFields }));
app.patch('/api/profile', async (req, res) => {
  only(req.body, ['fullName', 'dateOfBirth', 'phone', 'delivery']);
  const fullName = clean(req.body.fullName, 'full legal name', 2); const dob = dateOfBirth(req.body.dateOfBirth);
  // Birth date becomes immutable once recorded. A future verified support workflow can correct it.
  if (req.user.dateOfBirth && req.user.dateOfBirth !== dob) fail(409, 'DOB_LOCKED', 'Date of birth is already recorded and cannot be changed here.');
  const phone = clean(req.body.phone, 'phone', 10, 18);
  if (!/^\+?[0-9 ()-]{10,18}$/.test(phone) || phone.replace(/\D/g, '').length < 10) fail(400, 'INVALID_INPUT', 'Enter a valid phone number.');
  const patch = { fullName, phone, dateOfBirth: dob };
  if (req.body.delivery) patch.delivery = validateDelivery(req.body.delivery);
  const updated = await User.findOneAndUpdate({ id: req.user.id, dateOfBirth: req.user.dateOfBirth ?? null }, { $set: patch }, { new: true, runValidators: true });
  if (!updated) fail(409, 'CONFLICT', 'Profile changed. Refresh and try again.');
  res.json({ ok: true });
});
app.get('/api/prescriptions', async (req, res) => {
  eligible(req.user);
  await Prescription.updateMany({ patientId: req.user.id, status: { $in: ['ACTIVE', 'ISSUED'] }, expiryDate: { $lte: new Date() } }, { $set: { status: 'EXPIRED', verificationStatus: 'EXPIRED' } });
  res.json({ ok: true, prescriptions: await Prescription.find({ patientId: req.user.id }).sort({ createdAt: -1 }).limit(100) });
});
app.get('/api/prescriptions/:id', async (req, res) => { eligible(req.user); res.json({ ok: true, prescription: await ownedPrescription(req.user, req.params.id) }); });
app.post('/api/prescriptions/:id/verify', async (req, res) => res.json({ ok: true, verification: await verify(req.user, req.params.id) }));
// Future doctor clients use this contract. Only an existing professional role may issue;
// there is deliberately no doctor dashboard or patient self-issuance endpoint.
app.post('/api/prescriptions', async (req, res) => {
  if (req.user.role !== 'professional') fail(403, 'FORBIDDEN', 'Only an authorized doctor may issue prescriptions.');
  only(req.body, ['patientId', 'medicines', 'instructions', 'expiryDate']);
  const patientId = clean(req.body.patientId, 'patient reference');
  if (!await User.exists({ id: patientId, role: 'member' })) fail(404, 'NOT_FOUND', 'Patient not found.');
  const expiryDate = req.body.expiryDate ? new Date(req.body.expiryDate) : new Date(Date.now() + config.validityDays * 86400000);
  if (!Number.isFinite(+expiryDate) || expiryDate <= new Date()) fail(400, 'INVALID_INPUT', 'Expiry must be in the future.');
  const prescription = await Prescription.create({ patientId, doctorId: req.user.id, doctorName: 'Unspoken professional', medicines: req.body.medicines, instructions: req.body.instructions, expiryDate });
  res.status(201).json({ ok: true, prescription });
});
app.patch('/api/prescriptions/:id/cancel', async (req, res) => {
  if (req.user.role !== 'professional') fail(403, 'FORBIDDEN', 'Only the issuing doctor may cancel this prescription.');
  const p = await Prescription.findOneAndUpdate({ prescriptionId: req.params.id, doctorId: req.user.id, status: { $in: ['ISSUED', 'ACTIVE'] }, orderId: null }, { $set: { status: 'CANCELLED' } }, { new: true });
  if (!p) fail(409, 'INVALID', 'Prescription cannot be cancelled.'); res.json({ ok: true, prescription: p });
});
app.post('/api/orders', async (req, res) => res.status(201).json({ ok: true, order: await createOrder(req.user, req.body) }));
app.get('/api/orders', async (req, res) => { eligible(req.user); res.json({ ok: true, orders: await Order.find({ patientId: req.user.id }).sort({ createdAt: -1 }).limit(100) }); });
app.get('/api/orders/:id', async (req, res) => {
  eligible(req.user); const order = await Order.findOne({ orderId: req.params.id, patientId: req.user.id });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.'); res.json({ ok: true, order, provider: await wellnessPharmacyService.getOrderStatus(order) });
});
function staffOrder(o) { const { patientId: _patientId, _id, __v, ...safe } = o.toObject(); return { ...safe, patientReference: o.orderId, allowedStatuses: transitions[o.status] }; }
app.get('/api/pharmacy/orders', pharmacyAdmin, async (_req, res) => res.json({ ok: true, orders: (await Order.find().sort({ createdAt: -1 }).limit(100)).map(staffOrder) }));
app.get('/api/pharmacy/orders/:id', pharmacyAdmin, async (req, res) => {
  const order = await Order.findOne({ orderId: req.params.id }); if (!order) fail(404, 'NOT_FOUND', 'Order not found.'); res.json({ ok: true, order: staffOrder(order) });
});
app.patch('/api/pharmacy/orders/:id/status', pharmacyAdmin, async (req, res) => {
  only(req.body, ['status']); const status = clean(req.body.status, 'order status'); res.json({ ok: true, order: staffOrder(await updateStatus(req.params.id, status)) });
});
app.use('/api', (_req, _res) => fail(404, 'NOT_FOUND', 'Not found.'));
app.use((err, _req, res, _next) => {
  let status = 503; let code = 'SERVICE_UNAVAILABLE'; let message = 'The local service is unavailable. Check the database and server configuration, then retry.';
  if (err instanceof ApiError) ({ status, code, message } = err);
  else if (err.code === 11000) { status = 409; code = 'DUPLICATE'; message = 'This account or prescription order already exists.'; }
  else if (['ValidationError', 'StrictModeError', 'CastError'].includes(err.name) || err instanceof SyntaxError) { status = 400; code = 'INVALID_INPUT'; message = 'Check the submitted information and try again.'; }
  res.status(status).json({ ok: false, error: { code, message } });
});

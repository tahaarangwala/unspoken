import { Router } from 'express';
import { createHash, randomInt } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { User, Session } from './models.js';
import { hashPassword, verifyPassword, randomToken, passwordIssues } from '../src/services/crypto.js';
import { clean, fail, only } from './validation.js';
import { config } from './config.js';
export const digest = token => createHash('sha256').update(token).digest('hex');
export const publicUser = u => ({ id: u.id, displayName: u.displayName, anonNumber: u.anonNumber, role: u.role, emailVerified: u.emailVerified, createdAt: u.createdAt });
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 86400000 };
const outbox = [];
function mail(kind, user, token) {
  if (config.demo) { outbox.unshift({ id: randomToken(), kind, userId: user.id, token, at: Date.now() }); outbox.splice(20); }
}
export async function authenticate(req, _res, next) {
  const token = req.cookies.unspoken_session;
  const session = typeof token === 'string' && await Session.findOne({ tokenHash: digest(token), expiresAt: { $gt: new Date() } });
  req.user = session && await User.findOne({ id: session.userId });
  if (!req.user) fail(401, 'UNAUTHORIZED', 'Please sign in to continue.');
  next();
}
export function pharmacyAdmin(req, _res, next) {
  if (!['admin', 'pharmacist'].includes(req.user.role)) fail(403, 'FORBIDDEN', 'Pharmacy staff access is required.');
  next();
}
async function startSession(user, req, res) {
  if (req.cookies.unspoken_session) await Session.deleteOne({ tokenHash: digest(req.cookies.unspoken_session) });
  const token = randomToken(32);
  await Session.create({ tokenHash: digest(token), userId: user.id, expiresAt: new Date(Date.now() + 86400000) });
  res.cookie('unspoken_session', token, cookieOptions);
}
function email(value) {
  const e = clean(value, 'email', 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(e)) fail(400, 'INVALID_INPUT', 'Enter a valid email.');
  return e;
}
function password(value) {
  if (typeof value !== 'string' || value.length > 128 || passwordIssues(value).length) fail(400, 'INVALID_INPUT', 'Password needs 8–128 characters, a letter and a number.');
  return value;
}
export const authRouter = Router();
authRouter.use(rateLimit({ windowMs: 60000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, message: { ok: false, error: { code: 'RATE_LIMIT', message: 'Too many attempts. Try again in a minute.' } } }));
authRouter.post('/register', async (req, res) => {
  only(req.body, ['email', 'password', 'ageConfirmed', 'consentAccepted']);
  if (req.body.ageConfirmed !== true || req.body.consentAccepted !== true) fail(400, 'CONSENT_REQUIRED', 'Confirm age and consent to continue.');
  const anonNumber = randomInt(10000, 99999999); const token = randomToken();
  const user = await User.create({ email: email(req.body.email), passwordHash: await hashPassword(password(req.body.password)), anonNumber,
    displayName: `Anonymous User #${anonNumber}`, verifyToken: digest(token), verifyExpires: new Date(Date.now() + 1800000),
    ageConfirmedAt: new Date(), consent: { acceptedAt: new Date(), version: '2026-09-18' } });
  mail('verify', user, token); await startSession(user, req, res);
  res.status(201).json({ ok: true, user: publicUser(user) });
});
authRouter.post('/login', async (req, res) => {
  only(req.body, ['email', 'password']);
  const user = await User.findOne({ email: email(req.body.email) });
  const stored = user?.passwordHash || 'pbkdf2$210000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
  if (typeof req.body.password !== 'string' || req.body.password.length > 128 || !await verifyPassword(req.body.password, stored) || !user) fail(401, 'INVALID_CREDENTIALS', "That email address and password don't match an account.");
  await startSession(user, req, res); res.json({ ok: true, user: publicUser(user) });
});
authRouter.post('/logout', async (req, res) => {
  if (req.cookies.unspoken_session) await Session.deleteOne({ tokenHash: digest(req.cookies.unspoken_session) });
  res.clearCookie('unspoken_session', cookieOptions).json({ ok: true });
});
authRouter.get('/me', authenticate, (req, res) => {
  const [name, domain] = req.user.email.split('@');
  res.json({ ok: true, user: publicUser(req.user), maskedEmail: `${name.slice(0, 2)}•••@${domain}` });
});
authRouter.post('/forgot', async (req, res) => {
  const user = await User.findOne({ email: email(req.body.email) });
  if (user) { const token = randomToken(); user.resetToken = digest(token); user.resetExpires = new Date(Date.now() + 1800000); await user.save(); mail('reset', user, token); }
  res.json({ ok: true });
});
authRouter.post('/reset', async (req, res) => {
  const nextPassword = password(req.body.password); const token = clean(req.body.token, 'token', 10, 100);
  const user = await User.findOneAndUpdate({ resetToken: digest(token), resetExpires: { $gt: new Date() } }, { $set: { passwordHash: await hashPassword(nextPassword) }, $unset: { resetToken: 1, resetExpires: 1 } }, { new: true });
  if (!user) fail(400, 'INVALID_TOKEN', 'This reset link is invalid or expired.');
  await Session.deleteMany({ userId: user.id }); res.clearCookie('unspoken_session', cookieOptions).json({ ok: true });
});
authRouter.post('/verify', async (req, res) => {
  const user = await User.findOneAndUpdate({ verifyToken: digest(clean(req.body.token, 'token', 10, 100)), verifyExpires: { $gt: new Date() } }, { $set: { emailVerified: true }, $unset: { verifyToken: 1, verifyExpires: 1 } }, { new: true });
  if (!user) fail(400, 'INVALID_TOKEN', 'This verification link is invalid or expired.');
  res.json({ ok: true, user: publicUser(user) });
});
authRouter.post('/resend', authenticate, async (req, res) => {
  const token = randomToken(); req.user.verifyToken = digest(token); req.user.verifyExpires = new Date(Date.now() + 1800000); await req.user.save(); mail('verify', req.user, token); res.json({ ok: true });
});
authRouter.post('/identity', authenticate, async (req, res) => {
  req.user.anonNumber = randomInt(10000, 99999999); req.user.displayName = `Anonymous User #${req.user.anonNumber}`; await req.user.save(); res.json({ ok: true, user: publicUser(req.user) });
});
authRouter.post('/password', authenticate, async (req, res) => {
  const next = password(req.body.newPassword);
  if (typeof req.body.currentPassword !== 'string' || !await verifyPassword(req.body.currentPassword, req.user.passwordHash)) fail(400, 'INVALID_PASSWORD', 'Current password is incorrect.');
  req.user.passwordHash = await hashPassword(next); await req.user.save(); await Session.deleteMany({ userId: req.user.id }); res.json({ ok: true });
});
authRouter.delete('/account', authenticate, async (req, res) => {
  // Health records are removed transactionally by the account service in app.js.
  await req.app.locals.deleteAccount(req.user.id); res.clearCookie('unspoken_session', cookieOptions).json({ ok: true });
});
authRouter.get('/dev-outbox', (_req, res) => {
  if (!config.demo) fail(404, 'NOT_FOUND', 'Not found.');
  res.json({ ok: true, items: outbox });
});
authRouter.delete('/dev-outbox', (_req, res) => {
  if (!config.demo) fail(404, 'NOT_FOUND', 'Not found.'); outbox.length = 0; res.json({ ok: true });
});

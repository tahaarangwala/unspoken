import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { User } from '../models.js';
import { hashPassword } from '../../src/services/crypto.js';
import { connectDatabase } from '../db.js';
import { config } from '../config.js';
import { MonitoringCase, CheckIn, WorkItem, ConsentRecord } from './models.js';
import { seal } from './crypto.js';
import { analyzeCheckIn, questions } from './analysis.js';
import { geography, consentVersion, audit } from './routes.js';
export async function seedMonitoring() {
  if (!config.demo) throw new Error('DEMO_MODE=true required');
  const passwordHash = await hashPassword('SupportDemo123');
  async function user(email, role, scope = {}) {
    let u = await User.findOne({ email });
    if (!u) u = await User.create({ email, role, passwordHash, displayName: 'Anonymous demo account', emailVerified: true, monitoringScope: scope });
    return u;
  }
  await user('national@unspoken.local', 'national_admin');
  await user('state@unspoken.local', 'state_admin', { state: 'Maharashtra' });
  const useCases = ['Witness protection support', 'Rehabilitation assistance', 'Compensation follow-up', 'Family bereavement support', 'Violence survivor support', 'Relief beneficiary support'];
  let index = 0;
  for (const region of geography) for (const district of region.districts) {
    const scope = { state: region.state, district };
    const counsellor = await user(district === 'Pune' ? 'counsellor@unspoken.local' : `counsellor.${district.toLowerCase()}@unspoken.local`, 'counsellor', scope);
    await user(district === 'Pune' ? 'district@unspoken.local' : `district.${district.toLowerCase()}@unspoken.local`, 'district_officer', scope);
    for (let n = 0; n < 6; n++, index++) {
      const beneficiary = await user(index === 0 ? 'beneficiary@unspoken.local' : `beneficiary${index + 1}@unspoken.local`, 'member');
      if (await MonitoringCase.exists({ userId: beneficiary.id })) continue;
      await mongoose.connection.transaction(async session => {
        const caseId = randomUUID(); const history = [];
        for (let week = 0; week < 5; week++) {
          const answers = Object.fromEntries(questions.map((q, qi) => [q, Math.min(3, Math.max(0, Math.floor((n + qi % 2 + week * (n % 2 ? 0.5 : -0.2)) / 2)))]));
          const at = new Date(Date.now() - (4 - week) * 7 * 86400000);
          const assessment = analyzeCheckIn({ answers, text: '', wantsCounsellor: n % 3 === 0, voiceDemo: false }, history, {}, at);
          history.push({ at, assessment });
          await CheckIn.create([{ caseId, submissionId: randomUUID(), createdAt: at, payload: seal({ answers, text: '', assessment, receipt: { channel: 'WEB', deliveredExternally: false } }), expiresAt: new Date(Date.now() + 180 * 86400000) }], { session });
        }
        const lastAssessment = history.at(-1).assessment;
        await MonitoringCase.create([{ caseId, userId: beneficiary.id, state: region.state, district, counsellorId: counsellor.id, reference: `DEMO-${String(index + 1).padStart(3, '0')}`,
          payload: seal({ demo: true, language: ['en', 'hi', 'mr'][n % 3], communication: 'TEXT', channel: ['WEB', 'CHATBOT', 'SMS', 'IVRS', 'MOBILE', 'HELPLINE'][n], voiceConsent: false,
            stage: ['Investigation', 'Trial', 'Rehabilitation', 'Compensation', 'Protection', 'Support intake'][n], supportStatus: useCases[n], lastAssessment, nextCheckIn: new Date(Date.now() + 7 * 86400000).toISOString() }) }], { session });
        await ConsentRecord.create([{ caseId, userId: beneficiary.id, version: consentVersion, processing: true, voice: false, language: 'en' }], { session });
        const items = [
          { kind: 'support', status: n % 2 ? 'OPEN' : 'ASSIGNED', payload: seal({ type: useCases[n], publicSummary: 'Fictional support request for demonstration.' }) },
          { kind: 'intervention', status: n % 2 ? 'COMPLETED' : 'ASSIGNED', payload: seal({ type: 'Case-worker follow-up', publicSummary: 'Demo human-authorized follow-up', authorizedBy: counsellor.id, outcome: n % 2 ? 'Demo follow-up completed; next contact offered.' : '' }) },
          { kind: 'appointment', dueAt: new Date(Date.now() + (n + 1) * 86400000), status: 'SCHEDULED', payload: seal({ type: 'Counsellor appointment (demo)', publicSummary: 'Optional text conversation with your assigned counsellor. No real call is booked.' }) },
        ];
        if (lastAssessment.needsAlert) items.push({ kind: 'alert', status: 'OPEN', payload: seal({ type: lastAssessment.prediction.priority, assessment: lastAssessment, publicSummary: 'Additional support review suggested.' }) });
        await WorkItem.create(items.map(i => ({ ...i, caseId, expiresAt: new Date(Date.now() + 180 * 86400000) })), { session, ordered: true });
        await audit(counsellor, 'DEMO_CASE_INITIALIZED', caseId, '', 'ACTIVE', 'Fictional fixture', session);
      });
    }
  }
}
if (process.argv[1]?.replaceAll('\\', '/').endsWith('/monitoring/seed.js')) {
  try { await connectDatabase(); await seedMonitoring(); console.log('24 fictional monitoring cases ready. All monitoring demo accounts use SupportDemo123.'); }
  catch (e) { console.error('Monitoring seed failed:', e.code || e.name); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
}

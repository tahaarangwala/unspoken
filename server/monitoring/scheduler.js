import mongoose from 'mongoose';
import { MonitoringCase, WorkItem } from './models.js';
import { reveal, seal } from './crypto.js';
import { audit } from './routes.js';
// Non-response never raises a clinical score: it creates only an access-aware follow-up.
export async function scanOverdueCheckIns(now = new Date()) {
  if (!process.env.MONITORING_ENCRYPTION_KEY) return;
  const cases = await MonitoringCase.find({ consentActive: true });
  for (const record of cases) {
    const data = reveal(record.payload);
    if (!data.nextCheckIn || new Date(data.nextCheckIn) > now || data.overdueFor === data.nextCheckIn) continue;
    await mongoose.connection.transaction(async session => {
      const c = await MonitoringCase.findById(record._id).session(session); if (!c?.consentActive) return;
      const current = reveal(c.payload);
      if (current.overdueFor === current.nextCheckIn || new Date(current.nextCheckIn) > now) return;
      await WorkItem.create([{ caseId: c.caseId, kind: 'alert', payload: seal({ type: 'FOLLOW_UP', publicSummary: 'Optional check-in follow-up suggested.', protocol: 'Ask about access or communication barriers. Missing a check-in does not establish distress or justify penalties.' }), expiresAt: new Date(+now + Number(process.env.MONITORING_RETENTION_DAYS || 180) * 86400000) }], { session });
      current.overdueFor = current.nextCheckIn; c.payload = seal(current); c.version++; await c.save({ session });
      await audit({ id: 'monitoring-scheduler', role: 'SYSTEM' }, 'OPTIONAL_CHECK_IN_OVERDUE', c.caseId, '', 'FOLLOW_UP', 'No clinical score change', session);
    });
  }
}

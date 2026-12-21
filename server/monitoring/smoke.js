// Checks the running local prototype. Adds one fictional check-in and human follow-up.
import { randomUUID } from 'node:crypto';
import { questions } from './analysis.js';
const base = 'http://127.0.0.1:3001/api';
function assert(value, message) { if (!value) throw new Error(message); }
async function call(path, method = 'GET', body, cookie) {
  const r = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Unspoken-Client': 'web', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
async function login(name) { const result = await call('/auth/login', 'POST', { email: `${name}@unspoken.local`, password: 'SupportDemo123' }); assert(result.status === 200, 'Demo sign-in failed'); return result.cookie; }
const patient = await login('beneficiary'); const counsellor = await login('counsellor'); const district = await login('district'); const state = await login('state'); const national = await login('national');
const home = await call('/monitoring/home', 'GET', undefined, patient); const id = home.data.case.caseId;
const submitted = await call(`/monitoring/cases/${id}/check-ins`, 'POST', { answers: Object.fromEntries(questions.map(q => [q, 3])), text: 'Fictional demo check-in only', wantsCounsellor: true, voiceDemo: false, channel: 'CHATBOT', submissionId: randomUUID() }, patient);
assert(submitted.status === 201 && submitted.data.assessment.prediction.priority === 'URGENT', 'Check-in analysis failed');
const detail = await call(`/monitoring/cases/${id}`, 'GET', undefined, counsellor); const alert = detail.data.items.find(i => i.kind === 'alert' && i.status === 'OPEN'); assert(alert, 'Human alert missing');
assert((await call(`/monitoring/cases/${id}/items/${alert.itemId}`, 'PATCH', { status: 'ACKNOWLEDGED', note: 'Demo professional reviewed the indicators' }, counsellor)).status === 200, 'Acknowledgement failed');
assert((await call(`/monitoring/cases/${id}/actions`, 'POST', { kind: 'intervention', type: 'Optional counsellor follow-up', text: 'Human-approved demo follow-up, with no external action', authorized: true }, counsellor)).status === 201, 'Intervention failed');
assert((await call(`/monitoring/cases/${id}/actions`, 'POST', { kind: 'appointment', type: 'Demo text appointment', text: 'Person requested a follow-up conversation', authorized: true, dueAt: new Date(Date.now() + 86400000).toISOString() }, counsellor)).status === 201, 'Follow-up failed');
assert((await call(`/monitoring/cases/${id}/items/${alert.itemId}`, 'PATCH', { status: 'RESOLVED', note: 'Demo follow-up recorded; outcome reviewed by counsellor' }, counsellor)).status === 200, 'Outcome failed');
assert((await call('/monitoring/home', 'GET', undefined, district)).data.cases.length === 6, 'District scope failed');
for (const cookie of [state, national]) { const analytics = await call('/monitoring/home', 'GET', undefined, cookie); assert(analytics.data.groups.length === 2 && analytics.data.trend.length > 0, 'Aggregate dashboard failed'); assert((await call(`/monitoring/cases/${id}`, 'GET', undefined, cookie)).status === 403, 'Aggregate-only boundary failed'); }
for (const cookie of [patient, counsellor, district, state, national]) await call('/auth/logout', 'POST', {}, cookie);
console.log('PASS: beneficiary check-in → explained score → alert → counsellor acknowledgement → authorized intervention → follow-up → outcome → district/state/national analytics.');

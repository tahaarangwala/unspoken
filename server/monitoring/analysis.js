export const modelVersion = 'unspoken-support-rules-1.0-demo';
export const questions = ['wellbeing', 'stress', 'sleep', 'safety', 'intimidation', 'activities', 'financial', 'legal'];
export const thresholds = () => {
  const values = (process.env.DISTRESS_THRESHOLDS || '30,60,80').split(',').map(Number);
  if (values.length !== 3 || values.some((n, i) => !Number.isInteger(n) || n < 1 || n > 99 || (i > 0 && n <= values[i - 1]))) throw new Error('Invalid distress thresholds');
  return values;
};
// Deterministic demonstration, not a validated clinical model or escalation probability.
// Only explicit, consented check-ins are inputs. Never reads community/pharmacy/caste data.
export function analyzeCheckIn(input, history = [], context = {}, now = new Date()) {
  const answered = questions.filter(k => Number.isInteger(input.answers[k]));
  const factors = answered.filter(k => input.answers[k] >= 2).map(k => ({ signal: k, detail: `Reported ${k} difficulty`, contribution: input.answers[k] * (['safety', 'intimidation'].includes(k) ? 5 : 3) }));
  const text = String(input.text || '').normalize('NFKC').toLowerCase();
  const concernWords = ['afraid', 'unsafe', 'threat', 'worried', 'overwhelmed', 'डर', 'धमकी', 'चिंता', 'भीती', 'असुरक्षित'];
  const indicators = concernWords.filter(w => text.includes(w));
  const sentiment = indicators.length ? 'Possible distress language; context needs human interpretation' : 'No matching demo text indicators; this does not establish safety';
  if (indicators.length) factors.push({ signal: 'text', detail: 'Optional text contains a demo concern-language match; negation/context may be misread', contribution: Math.min(8, indicators.length * 2) });
  const base = answered.reduce((sum, k) => sum + input.answers[k] * (['safety', 'intimidation'].includes(k) ? 5 : 3), 0);
  let score = Math.min(100, base + Math.min(8, indicators.length * 2) + (input.wantsCounsellor ? 3 : 0));
  // Text alone cannot establish a distress score or a low-concern category.
  if (answered.length < 3) score = null;
  const [low, moderate, elevated] = thresholds();
  const category = score === null ? 'INSUFFICIENT_DATA' : score <= low ? 'LOW' : score <= moderate ? 'MODERATE' : score <= elevated ? 'ELEVATED' : 'CRITICAL_REVIEW';
  const previous = history.filter(h => h.assessment.score !== null).at(-1)?.assessment.score ?? null;
  const change = score !== null && previous !== null ? score - previous : null;
  const trend = change === null ? 'Insufficient history' : change >= 10 ? 'Increasing indicators' : change <= -10 ? 'Decreasing indicators' : 'Broadly stable';
  const lastAt = history.at(-1)?.at;
  const missed = lastAt ? Math.max(0, Math.floor((+now - +new Date(lastAt)) / (7 * 86400000)) - 1) : 0;
  const reasons = [];
  if (change >= 15) reasons.push('Substantial increase since previous check-in');
  if (missed) reasons.push(`${missed} weekly check-in interval(s) missed; access barriers may explain this`);
  if (context.openRequests >= 2) reasons.push('Multiple unresolved support requests');
  if (context.upcomingEvent) reasons.push('Known upcoming case-support event');
  const safety = input.answers.safety >= 2 || input.answers.intimidation >= 2;
  if (safety) reasons.push('Person reported a safety or intimidation concern');
  if (input.wantsCounsellor) reasons.push('Person requested a counsellor');
  if (indicators.length && answered.length < 3) reasons.push('Optional text should be interpreted by a person; insufficient structured answers for scoring');
  const priority = safety || category === 'CRITICAL_REVIEW' ? 'URGENT' : category === 'ELEVATED' || change >= 15 ? 'PRIORITY' : input.wantsCounsellor || reasons.length ? 'FOLLOW_UP' : 'ROUTINE';
  const recommendations = [{ type: 'Counselling', reason: input.wantsCounsellor ? 'Requested by the person' : 'Offer an optional trained-person follow-up' }];
  if (safety) recommendations.push({ type: 'Safety assessment', reason: 'Reported safety concern; trained human review required' }, { type: 'Protection review', reason: 'Review appropriate protection options with consent; no automatic referral' });
  if (input.answers.financial >= 2) recommendations.push({ type: 'Financial / rehabilitation assistance', reason: 'Reported difficulty accessing support' });
  if (input.answers.legal >= 2) recommendations.push({ type: 'Legal aid', reason: 'Reported court or investigation-related difficulty' });
  return { score, category, previous, change, trend, factors, sentiment,
    emotion: indicators.length ? 'Possible worry/fear indicators (rule-based demo)' : 'Not inferred',
    prediction: { priority, reasons, estimate: 'Demo review priority only; no calibrated probability' }, recommendations,
    uncertainty: `${answered.length}/8 structured questions answered. Not clinically validated; language, disability, connectivity and context can affect signals. Missing answers are not evidence of wellness.`,
    dataUsed: ['Consented structured answers', 'Optional text', 'Previous check-ins', 'Open support counts and upcoming follow-up metadata'],
    dataNotUsed: ['Community posts', 'Pharmacy records', 'Protected attributes', 'Raw audio', 'Biometric identity'],
    voice: input.voiceDemo ? { simulated: true, speechRate: 112, pauseRatio: 0.21, note: 'Synthetic acoustic fixture only; no microphone recording, lie detection, or score contribution' } : null,
    modelVersion, generatedAt: now.toISOString(), needsAlert: priority !== 'ROUTINE',
  };
}

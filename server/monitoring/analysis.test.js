import { describe, expect, it, beforeAll } from 'vitest';
import { analyzeCheckIn, questions } from './analysis.js';
import { seal, reveal } from './crypto.js';
const input = value => ({ answers: Object.fromEntries(questions.map(q => [q, value])), text: '', wantsCounsellor: false, voiceDemo: false });
beforeAll(() => { process.env.MONITORING_ENCRYPTION_KEY = '2'.repeat(64); });
describe('explainable demo indicators', () => {
  it('is deterministic, bounded, explained and marked unvalidated', () => {
    const date = new Date('2026-09-01'); const a = analyzeCheckIn(input(3), [], {}, date);
    expect(a).toEqual(analyzeCheckIn(input(3), [], {}, date)); expect(a.score).toBeGreaterThan(80); expect(a.score).toBeLessThanOrEqual(100);
    expect(a.prediction.priority).toBe('URGENT'); expect(a.factors).toHaveLength(8); expect(a.uncertainty).toContain('Not clinically validated');
  });
  it('does not equate missing answers with wellness or score text alone', () => {
    expect(analyzeCheckIn(input(null)).category).toBe('INSUFFICIENT_DATA');
    const a = analyzeCheckIn({ ...input(null), text: 'afraid डर भीती' });
    expect(a.score).toBeNull(); expect(a.prediction.priority).toBe('FOLLOW_UP');
  });
  it('supports multilingual text signals and excludes synthetic voice from scoring', () => {
    const a = analyzeCheckIn({ ...input(1), text: 'धमकी चिंता' }); expect(a.factors.some(f => f.signal === 'text')).toBe(true);
    expect(analyzeCheckIn({ ...input(1), voiceDemo: true }).score).toBe(analyzeCheckIn(input(1)).score);
  });
  it('shows change and uncertainty instead of claiming escalation probability', () => {
    const a = analyzeCheckIn(input(2), [{ at: new Date(Date.now() - 30 * 86400000), assessment: { score: 10 } }]);
    expect(a.change).toBeGreaterThan(15); expect(a.prediction.reasons.some(r => r.includes('access barriers'))).toBe(true); expect(a.prediction.estimate).toContain('no calibrated probability');
  });
  it('authenticates encrypted payloads and never stores plaintext', () => {
    const value = seal({ note: 'private example' }); expect(value).not.toContain('private'); expect(reveal(value).note).toBe('private example');
    const parts = value.split('.'); parts[1] = Buffer.alloc(16).toString('base64'); expect(() => reveal(parts.join('.'))).toThrow();
  });
});

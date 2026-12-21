import { afterEach, expect, it, vi } from 'vitest';
import { eligible, dateOfBirth } from './validation.js';
afterEach(() => vi.useRealTimers());
it('requires the eighteenth birthday, including the day before it on leap years', () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2024-02-29T12:00:00Z'));
  expect(() => eligible({ role: 'member', dateOfBirth: '2006-03-01' })).toThrow('18 or older');
  expect(() => eligible({ role: 'member', dateOfBirth: '2006-02-28' })).not.toThrow();
  vi.setSystemTime(new Date('2024-03-01T00:00:00Z'));
  expect(() => eligible({ role: 'member', dateOfBirth: '2006-03-01' })).not.toThrow();
});
it('rejects impossible birth dates rather than normalizing them', () => {
  expect(() => dateOfBirth('2006-02-29')).toThrow('valid date');
  expect(() => dateOfBirth('')).toThrow('date of birth');
});

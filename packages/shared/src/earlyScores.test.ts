import { describe, expect, it } from 'vitest';
import { timestampOf } from './earlyScores.js';

describe('timestampOf', () => {
  it.each([
    [0, '0:00'],
    [65.9, '1:05'],
    [3600, '1:00:00'],
    [6130, '1:42:10'],
  ])('%d s is %s', (seconds, text) => {
    expect(timestampOf(seconds)).toBe(text);
  });
});

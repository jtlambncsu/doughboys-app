import { describe, expect, it } from 'vitest';
import {
  assertOrigins,
  federatedSignIn,
  listSetting,
  optionalEmail,
  positiveInt,
} from '../lib/config.js';

describe('listSetting', () => {
  it('splits and trims a comma-separated value', () => {
    expect(listSetting(' https://a.example , https://b.example ')).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });

  it('falls through blank values, like an unset GitHub variable', () => {
    expect(listSetting(undefined, '', '  ', 'https://default.example')).toEqual([
      'https://default.example',
    ]);
  });

  it('returns undefined when nothing is set', () => {
    expect(listSetting(undefined, '')).toBeUndefined();
  });
});

describe('assertOrigins', () => {
  it('accepts bare origins', () => {
    const origins = ['https://doughboysapp.com', 'http://localhost:5173'];
    expect(assertOrigins(origins, 'ALLOWED_ORIGINS')).toEqual(origins);
  });

  it.each([
    'https//www.doughboysapp.com', // the real typo that failed a deploy
    'https://doughboysapp.com/',
    'doughboysapp.com',
    'ftp://doughboysapp.com',
  ])('rejects %j with a clear message', (origin) => {
    expect(() => assertOrigins([origin], 'ALLOWED_ORIGINS')).toThrow(/isn't a valid origin/);
  });
});

describe('optionalEmail and positiveInt', () => {
  it('treat blanks as unset and reject typos', () => {
    expect(optionalEmail('', 'ALERT_EMAIL')).toBeUndefined();
    expect(optionalEmail(' me@example.com ', 'ALERT_EMAIL')).toBe('me@example.com');
    expect(() => optionalEmail('me@example', 'ALERT_EMAIL')).toThrow(/valid email/);
    expect(positiveInt(undefined, 'X')).toBeUndefined();
    expect(positiveInt('25', 'X')).toBe(25);
    expect(() => positiveInt('0', 'X')).toThrow(/positive whole number/);
    expect(() => positiveInt('1.5', 'X')).toThrow(/positive whole number/);
  });
});

describe('federatedSignIn', () => {
  it('turns on each provider only when its IDs are set', () => {
    expect(federatedSignIn({})).toEqual({});
    expect(federatedSignIn({ GOOGLE_CLIENT_ID: ' abc ', APPLE_TEAM_ID: '' })).toEqual({
      google: { clientId: 'abc' },
    });
    expect(
      federatedSignIn({ APPLE_SERVICES_ID: 's', APPLE_TEAM_ID: 't', APPLE_KEY_ID: 'k' }),
    ).toEqual({ apple: { servicesId: 's', teamId: 't', keyId: 'k' } });
  });

  it('rejects a half-done Apple setup', () => {
    expect(() => federatedSignIn({ APPLE_SERVICES_ID: 's' })).toThrow(/APPLE_TEAM_ID/);
  });
});

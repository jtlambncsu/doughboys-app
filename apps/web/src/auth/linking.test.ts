import { describe, expect, it, vi } from 'vitest';
import { isLinkedSignInError, retryLinkedSignIn } from './linking';

const memory = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
};

describe('linked sign-in retry (ADR 0023)', () => {
  const error = 'Already found an entry for username google_1098';

  it("recognizes Cognito's linking error", () => {
    expect(isLinkedSignInError(error)).toBe(true);
    expect(isLinkedSignInError('access_denied')).toBe(false);
    expect(isLinkedSignInError(undefined)).toBe(false);
  });

  it('signs in again once, and never loops', () => {
    const storage = memory();
    const signIn = vi.fn();
    expect(retryLinkedSignIn(error, signIn, storage)).toBe(true);
    expect(retryLinkedSignIn(error, signIn, storage)).toBe(false);
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('leaves other errors alone', () => {
    const signIn = vi.fn();
    expect(
      retryLinkedSignIn('PreSignUp failed with error New sign-ups are paused', signIn, memory()),
    ).toBe(false);
    expect(signIn).not.toHaveBeenCalled();
  });
});

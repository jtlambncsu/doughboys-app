import { act, renderHook, waitFor } from '@testing-library/react';
import type { AuthContextProps } from 'react-oidc-context';
import { describe, expect, it, vi } from 'vitest';
import { useResumeSession } from './resume';

const auth = (user: { expired: boolean; refresh_token?: string } | null, extra = {}) =>
  ({
    isLoading: false,
    user,
    activeNavigator: undefined,
    signinSilent: vi.fn().mockResolvedValue(null),
    removeUser: vi.fn().mockResolvedValue(undefined),
    ...extra,
  }) as unknown as AuthContextProps;

describe('useResumeSession', () => {
  it('renews an expired session with the refresh token, once, as loading meanwhile', async () => {
    let finish!: () => void;
    const value = auth(
      { expired: true, refresh_token: 'r' },
      { signinSilent: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))) },
    );
    const { result, rerender } = renderHook(() => useResumeSession(value));
    expect(result.current).toBe(true);
    rerender();
    expect(value.signinSilent).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(result.current).toBe(false);
  });

  it('forgets the session when the refresh token no longer works', async () => {
    const value = auth(
      { expired: true, refresh_token: 'r' },
      { signinSilent: vi.fn().mockRejectedValue(new Error('invalid_grant')) },
    );
    const { result } = renderHook(() => useResumeSession(value));
    await waitFor(() => expect(value.removeUser).toHaveBeenCalled());
    await waitFor(() => expect(result.current).toBe(false));
  });

  it('does nothing for a valid session, or with nothing to renew with', () => {
    for (const user of [{ expired: false, refresh_token: 'r' }, { expired: true }, null]) {
      const value = auth(user);
      const { result } = renderHook(() => useResumeSession(value));
      expect(result.current).toBe(false);
      expect(value.signinSilent).not.toHaveBeenCalled();
    }
  });

  it('waits while the library is still loading or redirecting', () => {
    const value = auth({ expired: true, refresh_token: 'r' }, { isLoading: true });
    renderHook(() => useResumeSession(value));
    expect(value.signinSilent).not.toHaveBeenCalled();
  });
});

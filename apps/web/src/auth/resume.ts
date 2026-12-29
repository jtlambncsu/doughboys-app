import { useEffect, useRef, useState } from 'react';
import type { AuthContextProps } from 'react-oidc-context';

/**
 * Picks the session back up when the app opens with an expired access token.
 *
 * Access tokens last an hour, refresh tokens 30 days. `automaticSilentRenew` only renews
 * while a page stays open: opened later, the saved token is already expired, so the library
 * reports "signed out" and never tries. This uses the saved refresh token once on load, and
 * reports the session as still loading meanwhile so no "Sign in" button flashes.
 */
export function useResumeSession(auth: AuthContextProps): boolean {
  const started = useRef(false);
  const [done, setDone] = useState(false);
  const { isLoading, user, activeNavigator, signinSilent, removeUser } = auth;
  const canResume = Boolean(user?.expired && user.refresh_token);

  useEffect(() => {
    if (isLoading || activeNavigator || !canResume || started.current) return;
    started.current = true;
    signinSilent()
      // The refresh token expired or was revoked: forget it and show "Sign in".
      .catch(() => removeUser())
      .finally(() => setDone(true));
  }, [isLoading, activeNavigator, canResume, signinSilent, removeUser]);

  // Still loading until the one try has finished; after it the user is fresh or gone.
  return canResume && !done;
}

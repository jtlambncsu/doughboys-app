/**
 * The first Google or Apple sign-in that links to an existing account (ADR 0023) fails at
 * the callback with Cognito's "Already found an entry for username …", a long-standing
 * Cognito quirk: the link is made, and signing in again works. So the app retries once,
 * and the fan lands signed in to their own account.
 */
const RETRY_KEY = 'doughboys-linked-sign-in-retry';

export const isLinkedSignInError = (message: string | undefined) =>
  /already found an entry for username/i.test(message ?? '');

/** Starts sign-in again, once per browser session, after that error. True if it retried. */
export function retryLinkedSignIn(
  message: string | undefined,
  signIn: () => void,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeSessionStorage(),
): boolean {
  if (!isLinkedSignInError(message)) return false;
  try {
    if (storage?.getItem(RETRY_KEY)) return false; // already tried: don't loop
    storage?.setItem(RETRY_KEY, '1');
  } catch {
    return false; // no storage: don't risk a loop
  }
  signIn();
  return true;
}

/** After a successful sign-in, a later link may retry again. */
export function clearLinkedSignInRetry(storage = safeSessionStorage()) {
  try {
    storage?.removeItem(RETRY_KEY);
  } catch {
    // nothing to clear
  }
}

function safeSessionStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

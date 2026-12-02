import type { BeforeSendEvent } from '@vercel/analytics/react';

/** One-time sign-in values Cognito puts in the address on the way back (never send these). */
const PRIVATE_PARAMS = ['code', 'state', 'session_state', 'iss', 'error', 'error_description'];

/**
 * Vercel Web Analytics (ADR 0018) sees each page's address. Strip anything sign-in related
 * from it first; everything else (paths, search terms) is fine to count.
 */
export function withoutPrivateParams(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url);
  for (const name of PRIVATE_PARAMS) url.searchParams.delete(name);
  return { ...event, url: url.toString() };
}

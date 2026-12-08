/**
 * Parses a comma-separated list from the first source that has a non-blank value.
 *
 * Blank counts as missing on purpose: GitHub Actions passes an unset repository variable
 * (`${{ vars.X }}`) as an empty string, which `??` would treat as a real value.
 */
export function listSetting(...sources: (string | undefined)[]): string[] | undefined {
  const value = sources.find((source) => source?.trim());
  return value
    ?.split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function isOrigin(value: string) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
}

/**
 * Checks that each entry is a bare web origin, like `https://doughboysapp.com`, so a typo in
 * a GitHub variable fails here with a clear message instead of halfway through a deploy.
 */
export function assertOrigins(origins: string[] | undefined, name: string) {
  for (const origin of origins ?? []) {
    if (!isOrigin(origin)) {
      throw new Error(
        `${name}: "${origin}" isn't a valid origin. Use the form https://example.com ` +
          '(with "://", and no path or trailing slash).',
      );
    }
  }
  return origins;
}

/** A blank value means "not set"; anything else must look like an email address. */
export function optionalEmail(value: string | undefined, name: string) {
  const email = value?.trim();
  if (!email) return undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`${name}: "${email}" isn't a valid email address.`);
  }
  return email;
}

/** A blank value means "use the default"; anything else must be a positive whole number. */
export function positiveInt(value: string | undefined, name: string) {
  if (!value?.trim()) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0)
    throw new Error(`${name}: "${value}" isn't a positive whole number.`);
  return n;
}

/**
 * Google and Apple sign-in settings (ADR 0023) from GitHub variables. Each provider is on
 * only when its IDs are set; Apple needs all three, so a half-done setup fails here, clearly.
 * The secrets themselves are in Secrets Manager, never in variables.
 */
export function federatedSignIn(env: Record<string, string | undefined>) {
  const value = (name: string) => env[name]?.trim() || undefined;
  const google = value('GOOGLE_CLIENT_ID');
  const apple = {
    servicesId: value('APPLE_SERVICES_ID'),
    teamId: value('APPLE_TEAM_ID'),
    keyId: value('APPLE_KEY_ID'),
  };
  const appleSet = Object.values(apple).filter(Boolean).length;
  if (appleSet > 0 && appleSet < 3) {
    throw new Error('Apple sign-in needs APPLE_SERVICES_ID, APPLE_TEAM_ID and APPLE_KEY_ID.');
  }
  return {
    ...(google && { google: { clientId: google } }),
    ...(appleSet === 3 && {
      apple: { servicesId: apple.servicesId!, teamId: apple.teamId!, keyId: apple.keyId! },
    }),
  };
}

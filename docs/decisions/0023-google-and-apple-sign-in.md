# 0023. Google and Apple sign-in, linked to existing accounts

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Fans sign in with an email and a password or passkey on Cognito's managed login page
(ADR 0009). The owner wanted "Continue with Google" and "Continue with Apple" too: they're
faster on a phone, and there's no password to make up.

Cognito supports both as identity providers, and the managed login page shows their buttons
by itself. Three things need care:

- **Secrets.** Google needs a client secret, and Apple needs a private key. They must not
  go in code, the template or GitHub.
- **Duplicate accounts.** Cognito makes a new user, with a new `sub`, for each first Google or
  Apple sign-in. Everything a fan owns (profile, ratings) is keyed by `sub`, so a fan who
  already had an account would start over with nothing.
- **Setup outside AWS.** The owner creates the Google client and the Apple Services ID and
  key by hand. Apple needs the paid Apple Developer Program. Deploys have to keep working
  until both are done.

## Decision

- **Each provider is optional.** `federatedSignIn` (infra config) turns Google on when
  `GOOGLE_CLIENT_ID` is set, and Apple when all three `APPLE_*` IDs are set. The app client
  lists only the providers that exist. The IDs are GitHub variables, since they aren't
  secret.
- **Secrets live in Secrets Manager** (`doughboys-app/google-client-secret`,
  `doughboys-app/apple-private-key`). The template holds a `{{resolve:secretsmanager:…}}`
  reference, which CloudFormation resolves at deploy time. CloudFormation's SSM
  `ssm-secure` references don't work for Cognito identity providers, so Secrets Manager it
  is.
- **Verified emails are linked to the existing account.** The pre sign-up trigger, which
  already caps daily sign-ups (ADR 0013), handles `PreSignUp_ExternalProvider`:
  - If the provider says the email is verified (`email_verified`, mapped from Google and
    Apple), and a password/passkey account with that verified email exists, it calls
    `AdminLinkProviderForUser`. Later sign-ins with that provider _are_ that account, same
    `sub`, so ratings carry over.
  - It never links an unverified email, since that would let anyone claim someone else's
    account.
  - A brand-new Google or Apple account counts toward the daily sign-up cap like any other.
- **One automatic retry.** A long-standing Cognito quirk: the sign-in during which the link
  is made fails at the callback with "Already found an entry for username". Signing in
  again works. The web app sees that error and starts sign-in once more (at most once per
  browser session), so the fan just lands signed in.
- **Only the email.** The scopes are `openid email` (Google) and `email` (Apple). The app
  doesn't use names or photos, and the privacy page says what's shared.

## Alternatives considered

- **No linking.** Simpler, but a fan who tried Google would find an empty account, and
  might think their ratings were lost. Two accounts for one person also defeat
  one-rating-per-fan.
- **Link in the post-confirmation trigger** (one workaround suggested on AWS's forums).
  By then Cognito has already created the separate Google or Apple user, which is what
  linking is meant to avoid, and the same threads report the quirk isn't fixed either way.
  Linking before the user exists, plus one retry, is the more common approach.
- **Ask fans to link from their account page** (sign in with both, then join them). That's
  safer against providers that can't vouch for an email, but Google and Apple can. It's
  also far more UI for a rare case.
- **Secrets as SSM SecureString,** which the Anthropic key already uses. CloudFormation
  can't resolve those into Cognito's provider details. A custom resource could, but that's
  code to own for $0.80 a month of savings.
- **Our own "Continue with Google" buttons,** using `identity_provider=Google` to skip
  Cognito's page. That's possible later. The managed page already shows the buttons, keeps
  passkeys and passwords in one place, and is styled to match (ADR 0015).

## Consequences

- The sign-up trigger can list users and link providers on any user pool in the account and
  region: it can't name its own pool's ARN (a circular dependency), so it acts only on the
  pool in its event. The infra tests check it gets nothing more in Cognito.
- Someone who signs up with Google first and later tries a password sign-up with the same
  email gets a second account. Cognito doesn't treat federated emails as taken. That's rare,
  and they can keep using Google.
- Apple's "Hide My Email" gives a private relay address, which won't match an existing
  account, so that's a new account. That's expected.
- Deleting an account deletes the Cognito user, and its linked Google/Apple identities go
  with it.

## Explaining it in an interview

Social sign-in through Cognito is mostly configuration. The interesting part is identity:
each social login creates a new user with its own ID, and all user data was keyed by that
ID. I used Cognito's pre sign-up hook to link a social identity to the existing account,
but only when Google or Apple vouch that the email is verified. Linking an unverified email
would be an account-takeover bug. Cognito has a known quirk where the very first linked
sign-in errors, so the client recognizes that one error and retries once, guarded against
loops. The providers' secrets live in Secrets Manager and are resolved by CloudFormation at
deploy time. Each provider is switched on by config, so the code could ship before the
Google and Apple accounts existed.

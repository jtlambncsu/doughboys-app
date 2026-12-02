# 0018. Visitor counts with Vercel Web Analytics

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

The owner wants to know how many people visit and which pages they use, especially after
sharing the site with the show. The web app is hosted on Vercel, which has built-in analytics
the owner switched on for the project.

## Decision

Add `@vercel/analytics` (Vercel's official package) and render its `<Analytics />` once in
`main.tsx`. It counts page views, including navigation inside the single-page app, with no
cookies. A `beforeSend` hook (`lib/analytics.ts`) removes the one-time sign-in values Cognito
puts in the address when a fan comes back from signing in (`code`, `state`, …), so they never
leave the browser. The privacy page says what's counted.

## Alternatives considered

- **Google Analytics:** more features, but cookies, a consent banner and data shared with an
  ad company; far more than a fan site needs.
- **Plausible / Umami:** privacy-friendly too, but another service to run or pay for, when
  the host already offers it.
- **Our own counters in the API:** only sees API calls, not page views, and is more to build.

## Consequences

- Page views and top pages show in the Vercel dashboard (Analytics tab).
- Events aren't sent in development, so local work doesn't skew counts.
- Vercel's free plan has a monthly event limit; it stops counting (not charging) past it.

## Explaining it in an interview

"The site's on Vercel, so I used its first-party, cookieless analytics: one component, no
consent banner. The one wrinkle was OAuth: after sign-in the URL briefly carries an
authorization code, so I added a `beforeSend` hook that strips those params before any page
view is recorded."

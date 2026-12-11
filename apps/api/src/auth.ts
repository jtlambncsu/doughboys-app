import type { Request, RequestHandler } from 'express';

/** Works out which fan made a request, or `undefined` if nobody is signed in. */
export type ResolveUser = (req: Request) => string | undefined;

/**
 * In AWS, API Gateway has already verified the Cognito access token before the request
 * reaches Lambda (on the signed-in routes only), and passes its claims along with the
 * event. We only read `sub` from it. On public routes there are no claims: nobody.
 */
export const userFromApiGateway: ResolveUser = (req) => {
  const claims = req.lambdaEvent?.requestContext.authorizer?.jwt?.claims;
  const sub = claims?.sub;
  return typeof sub === 'string' && sub.length > 0 ? sub : undefined;
};

/** Local development has no Cognito, so every request comes from one fixed fan. */
export const LOCAL_DEV_USER = 'local-dev-user';
export const localDevUser: ResolveUser = () => LOCAL_DEV_USER;

/** Nobody is ever signed in (the default, so a misconfigured app fails closed). */
export const noUser: ResolveUser = () => undefined;

/** Rejects unauthenticated requests and exposes the user ID as `res.locals.userId`. */
export function requireUser(resolveUser: ResolveUser): RequestHandler {
  return (req, res, next) => {
    const userId = resolveUser(req);
    if (!userId) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    res.locals.userId = userId;
    next();
  };
}

/** The Cognito group whose members see the admin page (ADR 0027). */
export const ADMIN_GROUP = 'admins';

/** Works out which Cognito groups the caller is in. */
export type ResolveGroups = (req: Request) => string[];

/**
 * From the verified access token's `cognito:groups` claim. API Gateway's HTTP APIs pass a list
 * claim as one string, "[admins other]", so both that and a real list are read.
 */
export const groupsFromApiGateway: ResolveGroups = (req) => {
  const claim: unknown = req.lambdaEvent?.requestContext.authorizer?.jwt?.claims['cognito:groups'];
  if (Array.isArray(claim)) return claim.map(String);
  if (typeof claim !== 'string') return [];
  return claim
    .replace(/^\[|\]$/g, '')
    .split(/[\s,]+/)
    .filter(Boolean);
};

/** Local development: the dev fan is an admin, so the admin page can be tried out. */
export const localDevGroups: ResolveGroups = () => [ADMIN_GROUP];

/** Nobody is in any group (the default, so a misconfigured app fails closed). */
export const noGroups: ResolveGroups = () => [];

/** Lets only members of `group` through (after `requireUser`); others get 403. */
export function requireGroup(group: string, resolveGroups: ResolveGroups): RequestHandler {
  return (req, res, next) => {
    if (!resolveGroups(req).includes(group)) {
      res.status(403).json({ error: 'Not allowed' });
      return;
    }
    next();
  };
}

import type { CookieOptions, Request, RequestHandler, Response } from "express";
import { env } from "../../config/env";
import { query } from "../../config/database";
import { ForbiddenError, UnauthorizedError } from "../../utils/errors";
import * as authService from "./auth.service";
import type { AuthenticatedUser, IssuedTokens } from "./auth.types";
import type { ForgotPasswordInput, RegisterInput } from "./auth.validation";

export const ACCESS_COOKIE = "access_token";
export const REFRESH_COOKIE = "refresh_token";
/**
 * Marks a browser session opened without "stay signed in" (shared or public
 * computer): cookies die with the browser and the session ends after 30
 * minutes without activity. Readable by the page so it can sign out on idle;
 * it holds no secret.
 */
export const SHORT_SESSION_COOKIE = "lh_short_session";

function cookieBase(): CookieOptions {
  return {
    httpOnly: true,
    // Only require HTTPS in production, otherwise local dev cannot log in.
    secure: env.isProduction,
    // 'lax' still sends the cookie for same-site XHR; ports do not affect
    // same-site, so localhost:3000 -> localhost:5000 works.
    sameSite: "lax",
  };
}

function setAuthCookies(res: Response, tokens: IssuedTokens, short = false): void {
  // A short session uses browser-session cookies: closing the browser ends it.
  res.cookie(ACCESS_COOKIE, tokens.accessToken, {
    ...cookieBase(),
    path: "/",
    ...(short ? {} : { maxAge: authService.authTokenTtl.accessSeconds * 1000 }),
  });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    ...cookieBase(),
    // Scoped to the auth routes — no other endpoint needs to see it.
    path: "/api/v1/auth",
    ...(short ? {} : { maxAge: authService.authTokenTtl.refreshSeconds * 1000 }),
  });
  if (short) res.cookie(SHORT_SESSION_COOKIE, "1", { secure: env.isProduction, sameSite: "lax", path: "/" });
  else res.clearCookie(SHORT_SESSION_COOKIE, { secure: env.isProduction, sameSite: "lax", path: "/" });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie(SHORT_SESSION_COOKIE, { secure: env.isProduction, sameSite: "lax", path: "/" });
  res.clearCookie(ACCESS_COOKIE, { ...cookieBase(), path: "/" });
  res.clearCookie(REFRESH_COOKIE, {
    ...cookieBase(),
    path: "/api/v1/auth",
  });
}

/**
 * The LiteHubs phone app keeps its tokens in secure storage and sends them
 * itself. Its built-in browser has a separate session, so the app must never
 * read or overwrite browser cookies: on phones both share one cookie jar.
 */
function isPhoneApp(req: Request) {
  return req.get("x-litehubs-client") === "app";
}

function contextOf(req: Request) {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

/**
 * The client needs three separable things: who this is, which workspaces they
 * can enter, and what they may do in the one they are currently in. Keeping
 * them apart in the payload is what stops the frontend from treating a role in
 * one organization as a role everywhere.
 */
function publicUser(user: AuthenticatedUser) {
  const active = user.activeMembership;

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    status: user.status,
    mustChangePassword: user.mustChangePassword,
    platformRoles: user.platformRoles,
    platformPermissions: user.platformPermissions,
    isPlatformStaff: user.platformRoles.length > 0,
    organizations: user.memberships.map((membership) => ({
      id: membership.organizationId,
      slug: membership.slug,
      displayName: membership.displayName,
      isOwner: membership.isOwner,
    })),
    activeOrganization: active
      ? {
          id: active.organizationId,
          slug: active.slug,
          displayName: active.displayName,
          isOwner: active.isOwner,
        }
      : null,
    /** Scoped to activeOrganization; empty until a workspace is chosen. */
    roles: active?.roles ?? [],
    permissions: active?.permissions ?? [],
  };
}

/** Signup: creates the person, their company, and signs them in as owner. */
export const register: RequestHandler = async (req, res) => {
  const input = req.body as RegisterInput;
  const result = await authService.register(input, contextOf(req));

  setAuthCookies(res, result);
  res.status(201).json({
    user: publicUser(result.user),
    organization: result.user.activeMembership
      ? {
          id: result.user.activeMembership.organizationId,
          slug: result.user.activeMembership.slug,
          displayName: result.user.activeMembership.displayName,
          url: `/${result.user.activeMembership.slug}/dashboard`,
        }
      : null,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.accessTokenExpiresAt.toISOString(),
  });
};

/** Company entrance. A platform staff member who also belongs to a company may
 * use this entrance; the web app deliberately sends this login to their
 * workspace, while /auth/staff-login sends the same person to /platform. */
/** Accept a company invitation using the authenticated account already tied to its email. */
export const acceptExistingInvitation: RequestHandler = async (req, res) => {
  const result = await authService.acceptExistingInvitation(
    req.body as { token: string },
    req.user!,
    contextOf(req),
  );
  setAuthCookies(res, result);
  res.json({
    user: publicUser(result.user),
    organization: result.user.activeMembership
      ? {
          id: result.user.activeMembership.organizationId,
          slug: result.user.activeMembership.slug,
          displayName: result.user.activeMembership.displayName,
          url: `/${result.user.activeMembership.slug}/dashboard`,
        }
      : null,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.accessTokenExpiresAt.toISOString(),
  });
};

export const login: RequestHandler = async (req, res) => {
  const { email, password, rememberMe } = req.body as { email: string; password: string; rememberMe?: boolean };
  // Browsers only: without "stay signed in", a short session (shared computer).
  const short = !isPhoneApp(req) && rememberMe !== true;
  const result = await authService.login(email, password, contextOf(req), short ? { refreshTtlSeconds: authService.SHORT_SESSION_SECONDS } : {});

  if (!isPhoneApp(req)) setAuthCookies(res, result, short);
  res.json({
    user: publicUser(result.user),
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.accessTokenExpiresAt.toISOString(),
  });
};

/**
 * Company code + employee ID (phone app, service tablets). The ID only finds
 * the account's e-mail; the password check, lockout, audit and error message
 * are exactly those of the e-mail sign-in, so an unknown ID reveals nothing.
 */
export const employeeLogin: RequestHandler = async (req, res) => {
  const { employeeId, password } = req.body as { employeeId: string; password: string };
  const found = await query<{ email: string; organization_slug: string }>("SELECT email, organization_slug FROM employee_login_by_code($1)", [employeeId]);
  const email = found.rows[0]?.email ?? "unknown-employee@invalid.litehubs";
  const result = await authService.login(email, password, contextOf(req));

  if (!isPhoneApp(req)) setAuthCookies(res, result);
  res.json({
    organizationSlug: found.rows[0]?.organization_slug ?? null,
    user: publicUser(result.user),
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.accessTokenExpiresAt.toISOString(),
  });
};

/** Dedicated platform entrance. Ordinary company accounts cannot use it. */
export const staffLogin: RequestHandler = async (req, res) => {
  const { email, password } = req.body as { email: string; password: string };
  const result = await authService.login(email, password, contextOf(req));

  if (result.user.platformRoles.length === 0) {
    await authService.logout(result.refreshToken, contextOf(req), {
      audit: false,
    });
    throw new ForbiddenError(
      "This is a company account. Use the company sign-in page.",
      {
        reason: "company_account",
        companyLogin: "/login",
      },
    );
  }

  setAuthCookies(res, result);
  res.json({
    user: publicUser(result.user),
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.accessTokenExpiresAt.toISOString(),
  });
};

export const refresh: RequestHandler = async (req, res) => {
  const fromCookie = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  const fromBody = (req.body as { refreshToken?: string } | undefined)
    ?.refreshToken;
  const rawToken = isPhoneApp(req) ? fromBody : fromCookie ?? fromBody;

  if (!rawToken) {
    throw new UnauthorizedError("No refresh token was provided");
  }

  // The client says which workspace it is showing, so the new access token
  // comes back pointed at the same one.
  const organizationSlug =
    (req.body as { organizationSlug?: string } | undefined)?.organizationSlug ??
    req.get("x-organization-slug") ??
    undefined;

  // A short browser session stays short: 30 more minutes from this activity.
  const short = !isPhoneApp(req) && req.cookies?.[SHORT_SESSION_COOKIE] === "1";
  const result = await authService.refresh(
    rawToken,
    contextOf(req),
    organizationSlug,
    short ? { refreshTtlSeconds: authService.SHORT_SESSION_SECONDS } : {},
  );

  if (!isPhoneApp(req)) setAuthCookies(res, result, short);
  res.json({
    user: publicUser(result.user),
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.accessTokenExpiresAt.toISOString(),
  });
};

/**
 * Moves the session to another workspace. Only the access token is reissued —
 * the refresh token identifies the person, not the workspace.
 */
export const switchOrganization: RequestHandler = async (req, res) => {
  const { organizationSlug } = req.body as { organizationSlug: string };
  const result = await authService.switchOrganization(
    req.user!.id,
    organizationSlug,
  );

  if (!isPhoneApp(req))
    res.cookie(ACCESS_COOKIE, result.accessToken, {
      ...cookieBase(),
      path: "/",
      maxAge: authService.authTokenTtl.accessSeconds * 1000,
    });

  res.json({
    user: publicUser(result.user),
    accessToken: result.accessToken,
    expiresAt: result.accessTokenExpiresAt.toISOString(),
  });
};

export const logout: RequestHandler = async (req, res) => {
  const fromCookie = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  const fromBody = (req.body as { refreshToken?: string } | undefined)
    ?.refreshToken;

  if (isPhoneApp(req)) {
    await authService.logout(fromBody, contextOf(req));
    res.status(204).send();
    return;
  }
  await authService.logout(fromCookie ?? fromBody, contextOf(req));
  clearAuthCookies(res);
  res.status(204).send();
};

export const logoutEverywhere: RequestHandler = async (req, res) => {
  // `authenticate` guarantees req.user on this route.
  const revoked = await authService.logoutEverywhere(
    req.user!.id,
    contextOf(req),
  );
  clearAuthCookies(res);
  res.json({ revokedSessions: revoked });
};

export const me: RequestHandler = async (req, res) => {
  // Honours the workspace the caller is currently in, so /me returns the
  // permissions that actually apply to what they are looking at.
  const user = await authService.getCurrentUser(
    req.user!.id,
    req.organization?.id ?? req.tokenOrganizationId ?? null,
  );
  res.json({ user: publicUser(user) });
};

export const forgotPassword: RequestHandler = async (req, res) => {
  const { identifier, deliveryMethod } = req.body as ForgotPasswordInput;
  await authService.requestPasswordReset(
    identifier,
    contextOf(req),
    deliveryMethod,
  );

  // Always the same response, so the endpoint cannot enumerate accounts.
  res.status(202).json({
    message:
      "If the contact details match an account, a reset link has been sent.",
  });
};

export const resetPassword: RequestHandler = async (req, res) => {
  const { token, password } = req.body as { token: string; password: string };
  await authService.resetPassword(token, password, contextOf(req));

  clearAuthCookies(res);
  res.json({ message: "Password updated. Please sign in again." });
};

export const changePassword: RequestHandler = async (req, res) => {
  const { currentPassword, newPassword } = req.body as {
    currentPassword: string;
    newPassword: string;
  };

  await authService.changePassword(
    req.user!.id,
    currentPassword,
    newPassword,
    contextOf(req),
  );

  clearAuthCookies(res);
  res.json({ message: "Password changed. Please sign in again." });
};
import type { AcceptInvitationInput } from "./auth.validation";

/** A person activates their assigned access to create an account and join the company. */
export const acceptInvitation: RequestHandler = async (req, res) => {
  const input = req.body as AcceptInvitationInput;
  const result = await authService.acceptInvitation(input, contextOf(req));

  setAuthCookies(res, result);
  res.status(201).json({
    user: publicUser(result.user),
    organization: result.user.activeMembership
      ? {
          id: result.user.activeMembership.organizationId,
          slug: result.user.activeMembership.slug,
          displayName: result.user.activeMembership.displayName,
          url: `/${result.user.activeMembership.slug}/dashboard`,
        }
      : null,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresAt: result.accessTokenExpiresAt.toISOString(),
  });
};

export const invitationStatus: RequestHandler = async (req, res) => {
  const { token } = req.body as { token: string };
  res.json(await authService.invitationStatus(token));
};

/** Phone app: one-time code to open the website already signed in. */
export const createHandoff: RequestHandler = async (req, res) => {
  const result = await authService.createHandoffCode(
    req.user!.id,
    req.organization?.id ?? req.tokenOrganizationId ?? null,
  );
  res.status(201).json(result);
};

/** Opened by the app's built-in browser: signs it in, then shows the page. */
export const redeemHandoff: RequestHandler = async (req, res) => {
  const raw = typeof req.query.next === "string" ? req.query.next : "/";
  // Only a path on this site: never an outside address.
  const next = /^\/(?!\/)[^\s\\]*$/.test(raw) ? raw : "/";
  try {
    const code = String(req.params.code ?? "");
    const result = await authService.redeemHandoffCode(code, contextOf(req));
    setAuthCookies(res, result);
    res.redirect(303, next);
  } catch {
    res.redirect(303, `/login?next=${encodeURIComponent(next)}`);
  }
};


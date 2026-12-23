/**
 * Sign-in for the phone app. Tokens live in the phone's secure storage and are
 * sent as Bearer tokens; requests carry X-LiteHubs-Client: app so the server
 * never mixes them with the built-in browser's cookies.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { offlineDataFor, wipeOfflineData } from "./offline-files";
import * as SecureStore from "expo-secure-store";
import { API_URL } from "./config";

export type Organization = { id: string; slug: string; displayName: string; isOwner: boolean };
export type User = {
  id: string;
  email: string;
  fullName: string;
  organizations: Organization[];
  activeOrganization: Organization | null;
  roles: string[];
  permissions: string[];
};
type Tokens = { accessToken: string; refreshToken: string };

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly details?: unknown) {
    super(message);
  }
}
/** No network (or the server could not be reached). */
export class OfflineError extends Error {}

const KEY = { access: "lh.access", refresh: "lh.refresh", org: "lh.org", user: "lh.user" };

async function readJson(response: Response) {
  const text = await response.text();
  try { return text ? JSON.parse(text) : null; } catch { return text; }
}
function errorOf(status: number, body: any) {
  const error = body?.error ?? body;
  return new ApiError(String(error?.message ?? `Request failed (${status})`), status, error?.code, error?.details);
}

type AuthState = {
  status: "loading" | "signedOut" | "signedIn";
  user: User | null;
  orgSlug: string | null;
  /** E-mail + password, or the 6-digit employee ID + password. */
  signIn: (credentials: { email: string; password: string } | { employeeId: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  switchOrganization: (slug: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Calls the API as the signed-in person. Paths are relative to /api/v1. */
  api: <T = any>(method: string, path: string, body?: unknown, options?: { idempotencyKey?: string }) => Promise<T>;
  /** Path for the active workspace: org("patrols/me") → organizations/kins/patrols/me */
  org: (path: string) => string;
  can: (permission: string) => boolean;
  /** Headers for a protected file shown by a native component (image, video). */
  authHeaders: () => Record<string, string>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthState["status"]>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [orgSlug, setOrgSlug] = useState<string | null>(null);
  const tokens = useRef<Tokens | null>(null);
  const refreshing = useRef<Promise<boolean> | null>(null);
  const slugRef = useRef<string | null>(null);
  slugRef.current = orgSlug;

  const saveTokens = async (next: Tokens) => {
    tokens.current = next;
    await SecureStore.setItemAsync(KEY.access, next.accessToken);
    await SecureStore.setItemAsync(KEY.refresh, next.refreshToken);
  };
  const clear = useCallback(async () => {
    tokens.current = null;
    await Promise.all(Object.values(KEY).map((key) => SecureStore.deleteItemAsync(key).catch(() => null)));
    await wipeOfflineData();
    setUser(null);
    setOrgSlug(null);
    setStatus("signedOut");
  }, []);

  const raw = useCallback(async (method: string, path: string, body?: unknown, auth = true, idempotencyKey?: string) => {
    const headers: Record<string, string> = { Accept: "application/json", "X-LiteHubs-Client": "app" };
    // Same key for every attempt of one action: the server does it only once.
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth && tokens.current) headers.Authorization = `Bearer ${tokens.current.accessToken}`;
    if (slugRef.current) headers["X-Organization-Slug"] = slugRef.current;
    let response: Response;
    try {
      response = await fetch(`${API_URL}/${path.replace(/^\//, "")}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "omit",
      });
    } catch {
      throw new OfflineError("offline");
    }
    return { response, body: await readJson(response) };
  }, []);

  /** One refresh at a time; false means the session is over. */
  const refresh = useCallback(async () => {
    if (!tokens.current?.refreshToken) return false;
    if (!refreshing.current)
      refreshing.current = (async () => {
        const result = await raw("POST", "auth/refresh", { refreshToken: tokens.current!.refreshToken, organizationSlug: slugRef.current ?? undefined }, false);
        if (!result.response.ok) return false;
        await saveTokens({ accessToken: result.body.accessToken, refreshToken: result.body.refreshToken });
        return true;
      })().finally(() => { refreshing.current = null; });
    return refreshing.current;
  }, [raw]);

  const api = useCallback(async <T,>(method: string, path: string, body?: unknown, options?: { idempotencyKey?: string }): Promise<T> => {
    let result = await raw(method, path, body, true, options?.idempotencyKey);
    if (result.response.status === 401) {
      let renewed = false;
      try { renewed = await refresh(); } catch (error) { if (error instanceof OfflineError) throw error; }
      if (!renewed) {
        await clear();
        throw new ApiError("Session expired", 401);
      }
      result = await raw(method, path, body, true, options?.idempotencyKey);
    }
    if (!result.response.ok) throw errorOf(result.response.status, result.body);
    return result.body as T;
  }, [raw, refresh, clear]);

  const loadUser = useCallback(async () => {
    const me = await api<{ user: User }>("GET", "auth/me");
    let current = me.user;
    let slug = current.activeOrganization?.slug ?? slugRef.current ?? null;
    if (!slug && current.organizations.length) slug = current.organizations[0]!.slug;
    if (slug && current.activeOrganization?.slug !== slug) {
      const switched = await api<{ user: User; accessToken: string }>("POST", "auth/switch-organization", { organizationSlug: slug });
      await saveTokens({ accessToken: switched.accessToken, refreshToken: tokens.current!.refreshToken });
      current = switched.user;
    }
    await offlineDataFor(current.id);
    slugRef.current = slug;
    setOrgSlug(slug);
    setUser(current);
    if (slug) await SecureStore.setItemAsync(KEY.org, slug);
    await SecureStore.setItemAsync(KEY.user, JSON.stringify(current));
    setStatus("signedIn");
  }, [api]);

  // Start-up: reuse the saved session; without network, open with the saved profile.
  useEffect(() => {
    void (async () => {
      const [access, refreshToken, org, savedUser] = await Promise.all([
        SecureStore.getItemAsync(KEY.access), SecureStore.getItemAsync(KEY.refresh), SecureStore.getItemAsync(KEY.org), SecureStore.getItemAsync(KEY.user),
      ]);
      if (!access || !refreshToken) { setStatus("signedOut"); return; }
      tokens.current = { accessToken: access, refreshToken };
      slugRef.current = org;
      setOrgSlug(org);
      try {
        await loadUser();
      } catch (error) {
        if (error instanceof OfflineError && savedUser) {
          setUser(JSON.parse(savedUser));
          setStatus("signedIn");
        } else if (!(error instanceof ApiError && error.status === 401)) {
          if (savedUser) { setUser(JSON.parse(savedUser)); setStatus("signedIn"); } else setStatus("signedOut");
        }
      }
    })();
  }, [loadUser]);

  const signIn = useCallback(async (credentials: { email: string; password: string } | { employeeId: string; password: string }) => {
    const byId = "employeeId" in credentials;
    const result = await raw("POST", byId ? "auth/login/employee" : "auth/login", credentials, false);
    if (!result.response.ok) throw errorOf(result.response.status, result.body);
    await saveTokens({ accessToken: result.body.accessToken, refreshToken: result.body.refreshToken });
    slugRef.current = (byId ? result.body.organizationSlug : null) ?? result.body.user?.activeOrganization?.slug ?? null;
    await loadUser();
  }, [raw, loadUser]);

  const signOut = useCallback(async () => {
    const refreshToken = tokens.current?.refreshToken;
    if (refreshToken) await raw("POST", "auth/logout", { refreshToken }, false).catch(() => null);
    await clear();
  }, [raw, clear]);

  const switchOrganization = useCallback(async (slug: string) => {
    slugRef.current = slug;
    await loadUser();
  }, [loadUser]);

  const value = useMemo<AuthState>(() => ({
    status,
    user,
    orgSlug,
    signIn,
    signOut,
    switchOrganization,
    refreshUser: loadUser,
    api,
    org: (path: string) => `organizations/${orgSlug}/${path.replace(/^\//, "")}`,
    can: (permission: string) => Boolean(user?.activeOrganization?.isOwner || user?.permissions.includes(permission)),
    authHeaders: (): Record<string, string> => (tokens.current ? { Authorization: `Bearer ${tokens.current.accessToken}`, "X-LiteHubs-Client": "app" } : {}),
  }), [status, user, orgSlug, signIn, signOut, switchOrganization, loadUser, api]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth outside AuthProvider");
  return value;
}

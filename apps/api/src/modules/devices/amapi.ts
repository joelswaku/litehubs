/**
 * Minimal client for Google's Android Management API (REST), authenticated
 * with the service account set in Railway. No Google library needed: a signed
 * JWT is exchanged for a one-hour access token, kept in memory.
 */
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { BadRequestError, ServiceUnavailableError } from "../../utils/errors";

const BASE = "https://androidmanagement.googleapis.com/v1";
const SCOPE = "https://www.googleapis.com/auth/androidmanagement";
let token: { value: string; expiresAt: number } | null = null;

type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };
function serviceAccount(): ServiceAccount {
  const raw = env.amapi.serviceAccount;
  if (!env.amapi.enabled || !raw) throw new ServiceUnavailableError("La gestion des téléphones n’est pas encore configurée (Google Cloud).");
  const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const parsed = JSON.parse(text) as ServiceAccount;
  if (!parsed.client_email || !parsed.private_key) throw new ServiceUnavailableError("Clé du compte de service Google invalide.");
  return parsed;
}

async function accessToken(): Promise<string> {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  const account = serviceAccount();
  const audience = account.token_uri ?? "https://oauth2.googleapis.com/token";
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt.sign({ iss: account.client_email, scope: SCOPE, aud: audience, iat: now, exp: now + 3600 }, account.private_key, { algorithm: "RS256" });
  const response = await fetch(audience, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !body.access_token) throw new ServiceUnavailableError(`Connexion à Google impossible : ${body.error_description ?? response.status}`);
  token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return token.value;
}

/** One call to the API; Google's error message is passed on in French context. */
export async function amapi<T = Record<string, unknown>>(method: string, path: string, body?: unknown, query?: Record<string, string>): Promise<T> {
  const url = new URL(`${BASE}/${path.replace(/^\//, "")}`);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const data = text ? (JSON.parse(text) as T & { error?: { message?: string } }) : ({} as T & { error?: { message?: string } });
  if (!response.ok) {
    const message = data.error?.message ?? `Erreur Google ${response.status}`;
    if (response.status >= 500) throw new ServiceUnavailableError(`Google : ${message}`);
    throw new BadRequestError(`Google : ${message}`);
  }
  return data;
}

export const projectId = () => env.amapi.projectId ?? "";
export const amapiConfigured = () => env.amapi.enabled;

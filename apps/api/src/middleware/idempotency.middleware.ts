import type { NextFunction, Request, Response } from "express";
import { db } from "../config/database";
import { logger } from "../config/logger";
import { verifyAccessToken } from "../modules/auth/auth.service";

/**
 * Same action sent twice by the phone app (network lost after the server
 * did the work) → the stored first answer, never the work done twice.
 *
 * Only for requests carrying an `Idempotency-Key` header and a valid access
 * token; everything else passes untouched. While the first request is still
 * running, a repeat gets 503 so the phone simply tries again later.
 */
const STALE_MS = 2 * 60 * 1000;
let lastCleanup = 0;

export async function idempotency(req: Request, res: Response, next: NextFunction) {
  const key = req.get("idempotency-key")?.trim();
  if (!key || !["POST", "PUT", "PATCH", "DELETE"].includes(req.method) || key.length < 8 || key.length > 100) return next();
  const header = req.get("authorization");
  const token = header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : null;
  let userId: string;
  try {
    if (!token) return next();
    userId = verifyAccessToken(token).userId;
  } catch {
    return next(); // the route answers 401 itself
  }
  const path = req.originalUrl.split("?")[0] ?? req.originalUrl;
  try {
    if (Date.now() - lastCleanup > 3_600_000) {
      lastCleanup = Date.now();
      void db.query("DELETE FROM api_idempotency_keys WHERE created_at < now() - interval '30 days'").catch(() => null);
    }
    const reserved = await db.query(
      `INSERT INTO api_idempotency_keys (user_id,idempotency_key,method,path) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id,idempotency_key) DO NOTHING RETURNING id`,
      [userId, key, req.method, path],
    );
    if (!reserved.rowCount) {
      const known = await db.query<{ method: string; path: string; status_code: number | null; response: unknown; created_at: Date }>(
        "SELECT method,path,status_code,response,created_at FROM api_idempotency_keys WHERE user_id=$1 AND idempotency_key=$2",
        [userId, key],
      );
      const row = known.rows[0];
      if (!row) return next();
      if (row.method !== req.method || row.path !== path)
        return res.status(422).json({ error: { message: "This idempotency key was used for another action" } });
      if (row.status_code != null) {
        res.setHeader("Idempotent-Replay", "true");
        return res.status(row.status_code).json(row.response ?? {});
      }
      if (Date.now() - new Date(row.created_at).getTime() < STALE_MS) {
        res.setHeader("Retry-After", "10");
        return res.status(503).json({ error: { message: "Still being processed, try again in a moment" } });
      }
      // The first attempt died without answering: this one takes over.
      await db.query("UPDATE api_idempotency_keys SET created_at=now() WHERE user_id=$1 AND idempotency_key=$2", [userId, key]);
    }
  } catch (error) {
    logger.warn({ err: error }, "Idempotency check skipped");
    return next();
  }

  const release = () => db.query("DELETE FROM api_idempotency_keys WHERE user_id=$1 AND idempotency_key=$2 AND status_code IS NULL", [userId, key]).catch(() => null);
  const json = res.json.bind(res);
  let stored = false;
  res.json = (body: unknown) => {
    stored = true;
    // Only a success is kept: a refusal or failure changed nothing, so the
    // key is released and the action can be tried again for real.
    if (res.statusCode >= 200 && res.statusCode < 300)
      void db.query(
        "UPDATE api_idempotency_keys SET status_code=$3,response=$4::jsonb,completed_at=now() WHERE user_id=$1 AND idempotency_key=$2",
        [userId, key, res.statusCode, JSON.stringify(body ?? {})],
      ).catch((error) => logger.warn({ err: error }, "Idempotency answer not stored"));
    else void release();
    return json(body);
  };
  res.on("finish", () => { if (!stored) void release(); });
  res.on("close", () => { if (!stored && !res.writableEnded) void release(); });
  next();
}

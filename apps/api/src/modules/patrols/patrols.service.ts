import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";
import { withTenantContext } from "../../utils/tenant-query";
import { createNotificationInTransaction } from "../notifications/notifications.service";
import type {
  CheckpointInput,
  HistoryInput,
  ReportInput,
  RouteInput,
  ScanInput,
  UpdateCheckpointInput,
  UpdateRouteInput,
} from "./patrols.validation";

export interface PatrolContext {
  organizationId: string;
  userId: string;
  memberId: string;
  isOwner: boolean;
  permissions: string[];
}

type Row = Record<string, any>;
const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : value ? String(value) : null);
const num = (value: unknown) => (value === null || value === undefined ? null : Number(value));
const can = (context: PatrolContext, code: string) => context.isOwner || context.permissions.includes(code);

/** Great-circle distance in metres. */
export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// ------------------------------------------------------------- schedule ----
type RouteRow = Row & { start_time: string; end_time: string; interval_minutes: number; grace_minutes: number; days_of_week: number[]; timezone: string };
const minutesOf = (value: string) => {
  const [h, m] = String(value).split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
/** Local clock (minutes since midnight) and ISO weekday in a time zone. */
function localClock(date: Date, timezone: string) {
  let zone = timezone;
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); } catch { zone = "Africa/Kinshasa"; }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit" })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(String(parts.weekday)) + 1;
  return { minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute), weekday };
}
/**
 * Whether the route is on duty now and since when. An overnight window
 * (18:00-06:00) belongs to the day it starts on.
 */
export function routeWindow(route: RouteRow, now = new Date()) {
  const { minutes, weekday } = localClock(now, route.timezone);
  const start = minutesOf(route.start_time);
  const end = minutesOf(route.end_time);
  const days = (route.days_of_week ?? []).map(Number);
  let elapsed: number | null = null;
  if (start === end) elapsed = days.includes(weekday) ? (minutes - start + 1440) % 1440 : null; // all day
  else if (start < end) elapsed = minutes >= start && minutes < end && days.includes(weekday) ? minutes - start : null;
  else if (minutes >= start) elapsed = days.includes(weekday) ? minutes - start : null;
  else if (minutes < end) {
    const previous = weekday === 1 ? 7 : weekday - 1;
    elapsed = days.includes(previous) ? minutes + 1440 - start : null;
  }
  if (elapsed === null) return { onDuty: false as const, startedAt: null };
  return { onDuty: true as const, startedAt: new Date(now.getTime() - elapsed * 60000 - now.getSeconds() * 1000) };
}

// ------------------------------------------------------------ mappers ----
function checkpointOut(row: Row, withSecret: boolean) {
  return {
    id: row.id,
    name: row.name,
    locationDetail: row.location_detail,
    zone: row.zone,
    hasTag: Boolean(row.tag_uid),
    tagUid: withSecret ? row.tag_uid : undefined,
    linkCode: withSecret ? row.link_code : undefined,
    latitude: num(row.latitude),
    longitude: num(row.longitude),
    radiusMeters: row.radius_meters,
    isActive: row.is_active,
    sortOrder: row.sort_order,
    createdAt: iso(row.created_at),
  };
}
function routeOut(row: Row, checkpoints: Array<{ id: string; name: string; position: number }>) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    startTime: String(row.start_time).slice(0, 5),
    endTime: String(row.end_time).slice(0, 5),
    intervalMinutes: row.interval_minutes,
    graceMinutes: row.grace_minutes,
    daysOfWeek: (row.days_of_week ?? []).map(Number),
    timezone: row.timezone,
    enforceOrder: row.enforce_order,
    isActive: row.is_active,
    checkpoints,
  };
}
function scanOut(row: Row) {
  return {
    id: row.id,
    checkpointId: row.checkpoint_id,
    checkpointName: row.checkpoint_name ?? null,
    roundId: row.round_id,
    guard: { userId: row.guard_user_id, fullName: row.guard_name ?? null },
    scannedAt: iso(row.scanned_at),
    method: row.method,
    verified: row.verified,
    distanceMeters: num(row.distance_meters),
    accuracyMeters: num(row.accuracy_meters),
    outOfRange: row.out_of_range,
    outOfOrder: row.out_of_order,
    note: row.note,
  };
}
function reportOut(row: Row) {
  return {
    id: row.id,
    checkpointId: row.checkpoint_id,
    checkpointName: row.checkpoint_name ?? null,
    roundId: row.round_id,
    guard: { userId: row.guard_user_id, fullName: row.guard_name ?? null },
    severity: row.severity,
    description: row.description,
    status: row.status,
    createdAt: iso(row.created_at),
    resolvedAt: iso(row.resolved_at),
    resolvedByName: row.resolved_by_name ?? null,
    resolutionNote: row.resolution_note,
  };
}

/**
 * One-way fingerprint of a tag serial or link code. The phone app keeps these
 * to recognise a point without network, without holding the secret itself.
 */
export const tagFingerprint = (organizationId: string, value: string) =>
  createHash("sha256").update(`${organizationId}:${value}`).digest("hex").slice(0, 32);

async function routeCheckpoints(client: PoolClient, organizationId: string, routeIds: string[]) {
  if (!routeIds.length) return new Map<string, Array<{ id: string; name: string; position: number; zone: string | null }>>();
  const result = await client.query(
    `SELECT rc.route_id, rc.position, c.id, c.name, c.zone
       FROM patrol_route_checkpoints rc
       JOIN patrol_checkpoints c ON c.organization_id = rc.organization_id AND c.id = rc.checkpoint_id
      WHERE rc.organization_id = $1 AND rc.route_id = ANY($2::uuid[]) AND c.is_active
      ORDER BY rc.route_id, rc.position`,
    [organizationId, routeIds],
  );
  const map = new Map<string, Array<{ id: string; name: string; position: number; zone: string | null }>>();
  for (const row of result.rows) {
    const list = map.get(row.route_id) ?? [];
    list.push({ id: row.id, name: row.name, position: list.length + 1, zone: row.zone });
    map.set(row.route_id, list);
  }
  return map;
}

// --------------------------------------------------------- checkpoints ----
export function listCheckpoints(context: PatrolContext) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(
      `SELECT * FROM patrol_checkpoints WHERE organization_id = $1 ORDER BY sort_order, name`,
      [context.organizationId],
    );
    return result.rows.map((row) => checkpointOut(row, can(context, "patrols.manage")));
  });
}

export function createCheckpoint(context: PatrolContext, input: CheckpointInput) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(
      `INSERT INTO patrol_checkpoints
         (organization_id, name, location_detail, zone, latitude, longitude, radius_meters, is_active, sort_order, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7,150),COALESCE($8,true),
               COALESCE($9,(SELECT COALESCE(MAX(sort_order),0)+1 FROM patrol_checkpoints WHERE organization_id=$1)),$10)
       RETURNING *`,
      [context.organizationId, input.name, input.locationDetail ?? null, input.zone ?? null,
       input.latitude ?? null, input.longitude ?? null, input.radiusMeters ?? null, input.isActive ?? null,
       input.sortOrder ?? null, context.userId],
    );
    return checkpointOut(result.rows[0], true);
  });
}

export function updateCheckpoint(context: PatrolContext, checkpointId: string, input: UpdateCheckpointInput) {
  return withTenantContext(context, async (client) => {
    const has = (key: keyof UpdateCheckpointInput) => Object.prototype.hasOwnProperty.call(input, key);
    if (has("tagUid") && input.tagUid) {
      const taken = await client.query(
        `SELECT name FROM patrol_checkpoints WHERE organization_id=$1 AND tag_uid=$2 AND id<>$3`,
        [context.organizationId, input.tagUid, checkpointId],
      );
      if (taken.rowCount)
        throw new ConflictError(`This tag is already used for “${taken.rows[0].name}”`, { field: "tagUid" });
    }
    if (has("latitude") !== has("longitude") || (input.latitude == null) !== (input.longitude == null))
      if (has("latitude") || has("longitude"))
        throw new BadRequestError("Give both latitude and longitude", { field: "latitude" });
    const result = await client.query(
      `UPDATE patrol_checkpoints SET
         name = CASE WHEN $3 THEN $4 ELSE name END,
         location_detail = CASE WHEN $5 THEN $6 ELSE location_detail END,
         zone = CASE WHEN $7 THEN $8 ELSE zone END,
         latitude = CASE WHEN $9 THEN $10 ELSE latitude END,
         longitude = CASE WHEN $9 THEN $11 ELSE longitude END,
         radius_meters = COALESCE($12, radius_meters),
         is_active = COALESCE($13, is_active),
         sort_order = COALESCE($14, sort_order),
         tag_uid = CASE WHEN $15 THEN $16 ELSE tag_uid END
       WHERE organization_id=$1 AND id=$2 RETURNING *`,
      [context.organizationId, checkpointId,
       has("name"), input.name ?? null,
       has("locationDetail"), input.locationDetail ?? null,
       has("zone"), input.zone ?? null,
       has("latitude"), input.latitude ?? null, input.longitude ?? null,
       input.radiusMeters ?? null, input.isActive ?? null, input.sortOrder ?? null,
       has("tagUid"), input.tagUid ?? null],
    );
    if (!result.rowCount) throw new NotFoundError("Checkpoint not found");
    return checkpointOut(result.rows[0], true);
  });
}

/** New secret link: the old tag link and printed QR stop working. */
export function regenerateCheckpointLink(context: PatrolContext, checkpointId: string) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(
      `UPDATE patrol_checkpoints SET link_code = replace(gen_random_uuid()::text, '-', '')
        WHERE organization_id=$1 AND id=$2 RETURNING *`,
      [context.organizationId, checkpointId],
    );
    if (!result.rowCount) throw new NotFoundError("Checkpoint not found");
    return checkpointOut(result.rows[0], true);
  });
}

export function deleteCheckpoint(context: PatrolContext, checkpointId: string) {
  return withTenantContext(context, async (client) => {
    const used = await client.query(`SELECT 1 FROM patrol_scans WHERE organization_id=$1 AND checkpoint_id=$2 LIMIT 1`, [context.organizationId, checkpointId]);
    // Keep the history: a point that was already scanned is deactivated instead.
    if (used.rowCount) {
      await client.query(`UPDATE patrol_checkpoints SET is_active=false WHERE organization_id=$1 AND id=$2`, [context.organizationId, checkpointId]);
      return { deleted: false, deactivated: true };
    }
    const result = await client.query(`DELETE FROM patrol_checkpoints WHERE organization_id=$1 AND id=$2`, [context.organizationId, checkpointId]);
    if (!result.rowCount) throw new NotFoundError("Checkpoint not found");
    return { deleted: true, deactivated: false };
  });
}

// -------------------------------------------------------------- routes ----
async function writeRouteCheckpoints(client: PoolClient, organizationId: string, routeId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (unique.length) {
    const found = await client.query(`SELECT id FROM patrol_checkpoints WHERE organization_id=$1 AND id = ANY($2::uuid[])`, [organizationId, unique]);
    if (found.rowCount !== unique.length) throw new BadRequestError("Unknown checkpoint in the route", { field: "checkpointIds" });
  }
  await client.query(`DELETE FROM patrol_route_checkpoints WHERE organization_id=$1 AND route_id=$2`, [organizationId, routeId]);
  for (const [index, checkpointId] of unique.entries())
    await client.query(
      `INSERT INTO patrol_route_checkpoints (organization_id, route_id, checkpoint_id, position) VALUES ($1,$2,$3,$4)`,
      [organizationId, routeId, checkpointId, index + 1],
    );
}

export function listRoutes(context: PatrolContext) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(`SELECT * FROM patrol_routes WHERE organization_id=$1 ORDER BY name`, [context.organizationId]);
    const points = await routeCheckpoints(client, context.organizationId, result.rows.map((row) => row.id));
    return result.rows.map((row) => routeOut(row, points.get(row.id) ?? []));
  });
}

export function createRoute(context: PatrolContext, input: RouteInput) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(
      `INSERT INTO patrol_routes
         (organization_id, name, description, start_time, end_time, interval_minutes, grace_minutes,
          days_of_week, timezone, enforce_order, is_active, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::smallint[],$9,$10,$11,$12) RETURNING *`,
      [context.organizationId, input.name, input.description ?? null, input.startTime, input.endTime,
       input.intervalMinutes, input.graceMinutes, [...new Set(input.daysOfWeek)].sort(), input.timezone,
       input.enforceOrder, input.isActive, context.userId],
    );
    await writeRouteCheckpoints(client, context.organizationId, result.rows[0].id, input.checkpointIds);
    const points = await routeCheckpoints(client, context.organizationId, [result.rows[0].id]);
    return routeOut(result.rows[0], points.get(result.rows[0].id) ?? []);
  });
}

export function updateRoute(context: PatrolContext, routeId: string, input: UpdateRouteInput) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(
      `UPDATE patrol_routes SET
         name = COALESCE($3, name),
         description = CASE WHEN $4 THEN $5 ELSE description END,
         start_time = COALESCE($6::time, start_time),
         end_time = COALESCE($7::time, end_time),
         interval_minutes = COALESCE($8, interval_minutes),
         grace_minutes = COALESCE($9, grace_minutes),
         days_of_week = COALESCE($10::smallint[], days_of_week),
         timezone = COALESCE($11, timezone),
         enforce_order = COALESCE($12, enforce_order),
         is_active = COALESCE($13, is_active)
       WHERE organization_id=$1 AND id=$2 RETURNING *`,
      [context.organizationId, routeId, input.name ?? null,
       Object.prototype.hasOwnProperty.call(input, "description"), input.description ?? null,
       input.startTime ?? null, input.endTime ?? null, input.intervalMinutes ?? null, input.graceMinutes ?? null,
       input.daysOfWeek ? [...new Set(input.daysOfWeek)].sort() : null, input.timezone ?? null,
       input.enforceOrder ?? null, input.isActive ?? null],
    );
    if (!result.rowCount) throw new NotFoundError("Route not found");
    if (input.checkpointIds) await writeRouteCheckpoints(client, context.organizationId, routeId, input.checkpointIds);
    const points = await routeCheckpoints(client, context.organizationId, [routeId]);
    return routeOut(result.rows[0], points.get(routeId) ?? []);
  });
}

export function deleteRoute(context: PatrolContext, routeId: string) {
  return withTenantContext(context, async (client) => {
    const used = await client.query(`SELECT 1 FROM patrol_rounds WHERE organization_id=$1 AND route_id=$2 LIMIT 1`, [context.organizationId, routeId]);
    if (used.rowCount) {
      await client.query(`UPDATE patrol_routes SET is_active=false WHERE organization_id=$1 AND id=$2`, [context.organizationId, routeId]);
      return { deleted: false, deactivated: true };
    }
    const result = await client.query(`DELETE FROM patrol_routes WHERE organization_id=$1 AND id=$2`, [context.organizationId, routeId]);
    if (!result.rowCount) throw new NotFoundError("Route not found");
    return { deleted: true, deactivated: false };
  });
}

// -------------------------------------------------------------- rounds ----
async function roundProgress(client: PoolClient, organizationId: string, round: Row) {
  const points = (await routeCheckpoints(client, organizationId, [round.route_id])).get(round.route_id) ?? [];
  const scans = await client.query(
    `SELECT s.*, c.name AS checkpoint_name FROM patrol_scans s
       JOIN patrol_checkpoints c ON c.organization_id = s.organization_id AND c.id = s.checkpoint_id
      WHERE s.organization_id=$1 AND s.round_id=$2 ORDER BY s.scanned_at`,
    [organizationId, round.id],
  );
  const firstScan = new Map<string, Row>();
  for (const scan of scans.rows) if (!firstScan.has(scan.checkpoint_id)) firstScan.set(scan.checkpoint_id, scan);
  return {
    id: round.id,
    routeId: round.route_id,
    routeName: round.route_name ?? null,
    guard: { userId: round.guard_user_id, fullName: round.guard_name ?? null },
    status: round.status,
    startedAt: iso(round.started_at),
    finishedAt: iso(round.finished_at),
    note: round.note,
    total: points.length,
    done: points.filter((point) => firstScan.has(point.id)).length,
    checkpoints: points.map((point) => {
      const scan = firstScan.get(point.id);
      return { ...point, scan: scan ? scanOut(scan) : null };
    }),
  };
}

const roundSelect = `
  SELECT r.*, rt.name AS route_name, u.full_name AS guard_name
    FROM patrol_rounds r
    JOIN patrol_routes rt ON rt.organization_id = r.organization_id AND rt.id = r.route_id
    LEFT JOIN users u ON u.id = r.guard_user_id`;

async function openRoundOf(client: PoolClient, context: PatrolContext) {
  const result = await client.query(`${roundSelect} WHERE r.organization_id=$1 AND r.guard_user_id=$2 AND r.status='in_progress'`, [context.organizationId, context.userId]);
  return result.rows[0] ?? null;
}

async function startRoundIn(client: PoolClient, context: PatrolContext, routeId: string) {
  const route = await client.query(`SELECT id, is_active FROM patrol_routes WHERE organization_id=$1 AND id=$2`, [context.organizationId, routeId]);
  if (!route.rowCount) throw new NotFoundError("Route not found");
  if (!route.rows[0].is_active) throw new BadRequestError("This route is not active");
  const open = await openRoundOf(client, context);
  if (open) {
    if (open.route_id === routeId) return open;
    throw new ConflictError("Finish your current round first", { roundId: open.id });
  }
  await client.query(`INSERT INTO patrol_rounds (organization_id, route_id, guard_user_id) VALUES ($1,$2,$3)`, [context.organizationId, routeId, context.userId]);
  return openRoundOf(client, context);
}

export function startRound(context: PatrolContext, routeId: string) {
  return withTenantContext(context, async (client) => roundProgress(client, context.organizationId, await startRoundIn(client, context, routeId)));
}

export function finishRound(context: PatrolContext, roundId: string, note: string | null | undefined) {
  return withTenantContext(context, async (client) => {
    const found = await client.query(`${roundSelect} WHERE r.organization_id=$1 AND r.id=$2`, [context.organizationId, roundId]);
    const round = found.rows[0];
    if (!round) throw new NotFoundError("Round not found");
    if (round.guard_user_id !== context.userId && !can(context, "patrols.manage"))
      throw new ForbiddenError("Only the guard on this round can finish it");
    if (round.status !== "in_progress") return roundProgress(client, context.organizationId, round);
    const progress = await roundProgress(client, context.organizationId, round);
    const status = progress.total > 0 && progress.done >= progress.total ? "completed" : "incomplete";
    await client.query(
      `UPDATE patrol_rounds SET status=$3, finished_at=now(), note=COALESCE($4, note) WHERE organization_id=$1 AND id=$2`,
      [context.organizationId, roundId, status, note ?? null],
    );
    const updated = await client.query(`${roundSelect} WHERE r.organization_id=$1 AND r.id=$2`, [context.organizationId, roundId]);
    return roundProgress(client, context.organizationId, updated.rows[0]);
  });
}

/** What a guard needs on the phone: active routes and the current round. */
export function myPatrol(context: PatrolContext) {
  return withTenantContext(context, async (client) => {
    const routes = await client.query(`SELECT * FROM patrol_routes WHERE organization_id=$1 AND is_active ORDER BY name`, [context.organizationId]);
    const points = await routeCheckpoints(client, context.organizationId, routes.rows.map((row) => row.id));
    const open = await openRoundOf(client, context);
    const recent = await client.query(
      `${roundSelect} WHERE r.organization_id=$1 AND r.guard_user_id=$2 AND r.status<>'in_progress'
        ORDER BY r.started_at DESC LIMIT 5`,
      [context.organizationId, context.userId],
    );
    return {
      routes: routes.rows.map((row) => ({ ...routeOut(row, points.get(row.id) ?? []), onDuty: routeWindow(row).onDuty })),
      // For the phone app: recognise a tag or a link without network.
      fingerprints: (await client.query(
        `SELECT id, name, zone, tag_uid, link_code FROM patrol_checkpoints WHERE organization_id=$1 AND is_active`,
        [context.organizationId],
      )).rows.map((row) => ({
        checkpointId: row.id,
        name: row.name,
        zone: row.zone,
        tag: row.tag_uid ? tagFingerprint(context.organizationId, row.tag_uid) : null,
        link: tagFingerprint(context.organizationId, row.link_code),
      })),
      round: open ? await roundProgress(client, context.organizationId, open) : null,
      recentRounds: await Promise.all(recent.rows.map((row) => roundProgress(client, context.organizationId, row))),
    };
  });
}

// ---------------------------------------------------------------- scan ----
export function recordScan(context: PatrolContext, input: ScanInput) {
  return withTenantContext(context, async (client) => {
    let checkpoint: Row | null = null;
    let verified = false;
    if (input.method === "manual") {
      if (!can(context, "patrols.manage")) throw new ForbiddenError("Only a supervisor can record a scan by hand");
      if (!input.checkpointId) throw new BadRequestError("Choose the checkpoint", { field: "checkpointId" });
      checkpoint = (await client.query(`SELECT * FROM patrol_checkpoints WHERE organization_id=$1 AND id=$2`, [context.organizationId, input.checkpointId])).rows[0] ?? null;
    } else {
      if (input.method === "nfc" && input.tagUid) {
        checkpoint = (await client.query(`SELECT * FROM patrol_checkpoints WHERE organization_id=$1 AND tag_uid=$2`, [context.organizationId, input.tagUid])).rows[0] ?? null;
        verified = Boolean(checkpoint);
      }
      if (!checkpoint && input.linkCode)
        checkpoint = (await client.query(`SELECT * FROM patrol_checkpoints WHERE organization_id=$1 AND link_code=$2`, [context.organizationId, input.linkCode.toLowerCase()])).rows[0] ?? null;
    }
    if (!checkpoint) throw new NotFoundError("Unknown tag: it is not registered as a checkpoint of this company", { reason: "unknown_tag" });
    if (!checkpoint.is_active) throw new BadRequestError("This checkpoint is no longer in use", { reason: "inactive_checkpoint" });

    // A scan made offline keeps the phone's time, within reason.
    const now = Date.now();
    let scannedAt = new Date(now);
    if (input.scannedAt) {
      const sent = new Date(input.scannedAt).getTime();
      if (sent > now + 5 * 60000) throw new BadRequestError("The phone's clock is ahead: check its date and time", { field: "scannedAt" });
      if (sent < now - 7 * 86400000) throw new BadRequestError("This scan is more than 7 days old", { field: "scannedAt" });
      scannedAt = new Date(Math.min(sent, now));
    }
    // The same tag read twice in a row (phone held too long, or a scan resent) counts once.
    const duplicate = await client.query(
      `SELECT s.*, c.name AS checkpoint_name FROM patrol_scans s JOIN patrol_checkpoints c ON c.organization_id=s.organization_id AND c.id=s.checkpoint_id
        WHERE s.organization_id=$1 AND s.guard_user_id=$3
          AND ((s.checkpoint_id=$2 AND s.scanned_at BETWEEN $4::timestamptz - interval '60 seconds' AND $4::timestamptz + interval '60 seconds')
               OR ($5::text IS NOT NULL AND s.client_id=$5))
        ORDER BY s.scanned_at DESC LIMIT 1`,
      [context.organizationId, checkpoint.id, context.userId, scannedAt, input.clientId ?? null],
    );

    // Attach to the guard's round; the first tag of a route starts one by itself.
    let round = input.roundId
      ? (await client.query(`${roundSelect} WHERE r.organization_id=$1 AND r.id=$2 AND r.status='in_progress'`, [context.organizationId, input.roundId])).rows[0] ?? null
      : await openRoundOf(client, context);
    if (round && round.guard_user_id !== context.userId && input.method !== "manual") round = null;
    let roundStarted = false;
    if (!round && input.method !== "manual") {
      const routes = await client.query(
        `SELECT rt.* FROM patrol_routes rt JOIN patrol_route_checkpoints rc ON rc.organization_id=rt.organization_id AND rc.route_id=rt.id
          WHERE rt.organization_id=$1 AND rt.is_active AND rc.checkpoint_id=$2`,
        [context.organizationId, checkpoint.id],
      );
      const candidates = routes.rows.filter((row) => routeWindow(row).onDuty);
      const pick = candidates.length === 1 ? candidates[0] : routes.rows.length === 1 ? routes.rows[0] : null;
      if (pick) { round = await startRoundIn(client, context, pick.id); roundStarted = true; }
    }
    const points = round ? (await routeCheckpoints(client, context.organizationId, [round.route_id])).get(round.route_id) ?? [] : [];
    const inRound = round && points.some((point) => point.id === checkpoint!.id) ? round : null;

    if (duplicate.rowCount) {
      return {
        scan: scanOut(duplicate.rows[0]),
        checkpoint: { id: checkpoint.id, name: checkpoint.name, zone: checkpoint.zone },
        duplicate: true,
        roundStarted: false,
        round: inRound ? await roundProgress(client, context.organizationId, inRound) : null,
      };
    }

    let distance: number | null = null;
    let outOfRange = false;
    if (input.latitude != null && input.longitude != null && checkpoint.latitude != null && checkpoint.longitude != null) {
      distance = Math.round(distanceMeters(Number(checkpoint.latitude), Number(checkpoint.longitude), input.latitude, input.longitude));
      // GPS error is forgiven up to the reported accuracy.
      outOfRange = distance > Number(checkpoint.radius_meters) + Math.min(Number(input.accuracyMeters ?? 0), 300);
    }
    let outOfOrder = false;
    if (inRound) {
      const route = (await client.query(`SELECT enforce_order FROM patrol_routes WHERE organization_id=$1 AND id=$2`, [context.organizationId, inRound.route_id])).rows[0];
      if (route?.enforce_order) {
        const done = new Set((await client.query(`SELECT DISTINCT checkpoint_id FROM patrol_scans WHERE organization_id=$1 AND round_id=$2`, [context.organizationId, inRound.id])).rows.map((row) => row.checkpoint_id));
        const next = points.find((point) => !done.has(point.id));
        outOfOrder = Boolean(next && next.id !== checkpoint.id && !done.has(checkpoint.id));
      }
    }
    const inserted = await client.query(
      `INSERT INTO patrol_scans
         (organization_id, checkpoint_id, round_id, guard_user_id, method, verified, tag_uid,
          latitude, longitude, accuracy_meters, distance_meters, out_of_range, out_of_order, note, scanned_at, client_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
      [context.organizationId, checkpoint.id, inRound?.id ?? null, context.userId, input.method, verified,
       input.tagUid ?? null, input.latitude ?? null, input.longitude ?? null, input.accuracyMeters ?? null,
       distance, outOfRange, outOfOrder, input.note ?? null, scannedAt, input.clientId ?? null],
    );
    let progress = inRound ? await roundProgress(client, context.organizationId, inRound) : null;
    // Every point scanned: the round closes by itself.
    if (progress && progress.total > 0 && progress.done >= progress.total && progress.status === "in_progress") {
      await client.query(`UPDATE patrol_rounds SET status='completed', finished_at=now() WHERE organization_id=$1 AND id=$2`, [context.organizationId, progress.id]);
      const updated = await client.query(`${roundSelect} WHERE r.organization_id=$1 AND r.id=$2`, [context.organizationId, progress.id]);
      progress = await roundProgress(client, context.organizationId, updated.rows[0]);
    }
    return {
      scan: scanOut({ ...inserted.rows[0], checkpoint_name: checkpoint.name }),
      checkpoint: { id: checkpoint.id, name: checkpoint.name, zone: checkpoint.zone },
      duplicate: false,
      roundStarted,
      round: progress,
    };
  });
}

// ------------------------------------------------------------- reports ----
const reportSelect = `
  SELECT p.*, c.name AS checkpoint_name, u.full_name AS guard_name, ru.full_name AS resolved_by_name
    FROM patrol_reports p
    LEFT JOIN patrol_checkpoints c ON c.organization_id = p.organization_id AND c.id = p.checkpoint_id
    LEFT JOIN users u ON u.id = p.guard_user_id
    LEFT JOIN users ru ON ru.id = p.resolved_by`;

export function createReport(context: PatrolContext, input: ReportInput) {
  return withTenantContext(context, async (client) => {
    const open = input.roundId ? null : await openRoundOf(client, context);
    const inserted = await client.query(
      `INSERT INTO patrol_reports (organization_id, checkpoint_id, round_id, guard_user_id, severity, description, latitude, longitude)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [context.organizationId, input.checkpointId ?? null, input.roundId ?? open?.id ?? null, context.userId,
       input.severity, input.description, input.latitude ?? null, input.longitude ?? null],
    );
    const report = (await client.query(`${reportSelect} WHERE p.organization_id=$1 AND p.id=$2`, [context.organizationId, inserted.rows[0].id])).rows[0];
    if (input.severity !== "info") {
      // Supervisors hear about it at once.
      const managers = await client.query(
        `SELECT DISTINCT m.id FROM organization_members m
          WHERE m.organization_id=$1 AND m.status='active' AND m.user_id<>$2
            AND (m.is_owner OR EXISTS (
              SELECT 1 FROM member_roles mr
                JOIN role_permissions rp ON rp.organization_id=mr.organization_id AND rp.role_id=mr.role_id
                JOIN permissions p ON p.id=rp.permission_id
               WHERE mr.organization_id=m.organization_id AND mr.member_id=m.id AND p.code='patrols.manage'))`,
        [context.organizationId, context.userId],
      );
      for (const manager of managers.rows) {
        // A notification problem must never lose the guard's report.
        await client.query("SAVEPOINT patrol_notify");
        try {
          await createNotificationInTransaction(client, {
          organizationId: context.organizationId,
          recipientMemberId: manager.id,
          actorUserId: context.userId,
          type: "patrol_report",
          category: "alert",
          priority: input.severity === "urgent" ? "urgent" : "high",
          title: `${input.severity === "urgent" ? "URGENT — " : ""}Ronde : ${report.checkpoint_name ?? "problème signalé"}`,
          message: input.description.slice(0, 500),
          actionUrl: "/patrols",
          });
          await client.query("RELEASE SAVEPOINT patrol_notify");
        } catch {
          await client.query("ROLLBACK TO SAVEPOINT patrol_notify");
        }
      }
    }
    return reportOut(report);
  });
}

export function listReports(context: PatrolContext, status?: string) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(
      `${reportSelect} WHERE p.organization_id=$1 AND ($2::text IS NULL OR p.status=$2) ORDER BY p.created_at DESC LIMIT 300`,
      [context.organizationId, status ?? null],
    );
    return result.rows.map(reportOut);
  });
}

export function resolveReport(context: PatrolContext, reportId: string, note: string | null | undefined) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(
      `UPDATE patrol_reports SET status='resolved', resolved_at=now(), resolved_by=$3, resolution_note=$4
        WHERE organization_id=$1 AND id=$2 RETURNING id`,
      [context.organizationId, reportId, context.userId, note ?? null],
    );
    if (!result.rowCount) throw new NotFoundError("Report not found");
    return reportOut((await client.query(`${reportSelect} WHERE p.organization_id=$1 AND p.id=$2`, [context.organizationId, reportId])).rows[0]);
  });
}

// ------------------------------------------------------ dashboard/history ----
export function dashboard(context: PatrolContext) {
  return withTenantContext(context, async (client) => {
    const now = new Date();
    const routes = await client.query(`SELECT * FROM patrol_routes WHERE organization_id=$1 AND is_active ORDER BY name`, [context.organizationId]);
    const points = await routeCheckpoints(client, context.organizationId, routes.rows.map((row) => row.id));
    const checkpoints = await client.query(
      `SELECT c.*, last.scanned_at AS last_at, last.method AS last_method, last.verified AS last_verified,
              last.out_of_range AS last_out_of_range, u.full_name AS last_guard
         FROM patrol_checkpoints c
         LEFT JOIN LATERAL (
           SELECT s.* FROM patrol_scans s WHERE s.organization_id=c.organization_id AND s.checkpoint_id=c.id
            ORDER BY s.scanned_at DESC LIMIT 1) last ON true
         LEFT JOIN users u ON u.id = last.guard_user_id
        WHERE c.organization_id=$1 AND c.is_active
        ORDER BY c.sort_order, c.name`,
      [context.organizationId],
    );
    const lastById = new Map(checkpoints.rows.map((row) => [row.id, row.last_at ? new Date(row.last_at) : null]));
    const lateIds = new Set<string>();
    const routeStatus = routes.rows.map((route) => {
      const window = routeWindow(route, now);
      const limit = (Number(route.interval_minutes) + Number(route.grace_minutes)) * 60000;
      const list = points.get(route.id) ?? [];
      const late = window.onDuty
        ? list.filter((point) => {
            const last = lastById.get(point.id);
            const since = Math.max(last?.getTime() ?? 0, window.startedAt!.getTime());
            return now.getTime() - since > limit;
          })
        : [];
      late.forEach((point) => lateIds.add(point.id));
      return {
        ...routeOut(route, list),
        onDuty: window.onDuty,
        status: !window.onDuty ? "off_duty" : late.length ? "late" : "ok",
        lateCheckpoints: late.map((point) => ({ id: point.id, name: point.name, lastScanAt: iso(lastById.get(point.id)) })),
      };
    });
    const since = new Date(now.getTime() - 24 * 3600000);
    const [rounds, scans, reports, totals] = await Promise.all([
      client.query(`${roundSelect} WHERE r.organization_id=$1 AND (r.status='in_progress' OR r.started_at > $2) ORDER BY r.started_at DESC LIMIT 30`, [context.organizationId, since]),
      client.query(
        `SELECT s.*, c.name AS checkpoint_name, u.full_name AS guard_name FROM patrol_scans s
           JOIN patrol_checkpoints c ON c.organization_id=s.organization_id AND c.id=s.checkpoint_id
           LEFT JOIN users u ON u.id=s.guard_user_id
          WHERE s.organization_id=$1 ORDER BY s.scanned_at DESC LIMIT 40`,
        [context.organizationId],
      ),
      client.query(`${reportSelect} WHERE p.organization_id=$1 AND p.status='open' ORDER BY p.created_at DESC LIMIT 50`, [context.organizationId]),
      client.query(
        `SELECT count(*)::int AS scans,
                count(*) FILTER (WHERE verified)::int AS verified,
                count(*) FILTER (WHERE out_of_range)::int AS out_of_range
           FROM patrol_scans WHERE organization_id=$1 AND scanned_at > $2`,
        [context.organizationId, since],
      ),
    ]);
    return {
      generatedAt: now.toISOString(),
      routes: routeStatus,
      checkpoints: checkpoints.rows.map((row) => ({
        ...checkpointOut(row, false),
        late: lateIds.has(row.id),
        lastScan: row.last_at
          ? { at: iso(row.last_at), guardName: row.last_guard, method: row.last_method, verified: row.last_verified, outOfRange: row.last_out_of_range }
          : null,
      })),
      rounds: await Promise.all(rounds.rows.map((row) => roundProgress(client, context.organizationId, row))),
      recentScans: scans.rows.map(scanOut),
      openReports: reports.rows.map(reportOut),
      last24h: totals.rows[0],
    };
  });
}

export function scanHistory(context: PatrolContext, input: HistoryInput) {
  return withTenantContext(context, async (client) => {
    const result = await client.query(
      `SELECT s.*, c.name AS checkpoint_name, u.full_name AS guard_name FROM patrol_scans s
         JOIN patrol_checkpoints c ON c.organization_id=s.organization_id AND c.id=s.checkpoint_id
         LEFT JOIN users u ON u.id=s.guard_user_id
         LEFT JOIN patrol_rounds r ON r.organization_id=s.organization_id AND r.id=s.round_id
        WHERE s.organization_id=$1
          AND ($2::timestamptz IS NULL OR s.scanned_at >= $2)
          AND ($3::timestamptz IS NULL OR s.scanned_at <= $3)
          AND ($4::uuid IS NULL OR s.checkpoint_id = $4)
          AND ($5::uuid IS NULL OR r.route_id = $5)
        ORDER BY s.scanned_at DESC LIMIT $6`,
      [context.organizationId, input.from ?? null, input.to ?? null, input.checkpointId ?? null, input.routeId ?? null, input.limit],
    );
    const rounds = await client.query(
      `${roundSelect} WHERE r.organization_id=$1
          AND ($2::timestamptz IS NULL OR r.started_at >= $2)
          AND ($3::timestamptz IS NULL OR r.started_at <= $3)
          AND ($4::uuid IS NULL OR r.route_id = $4)
        ORDER BY r.started_at DESC LIMIT 200`,
      [context.organizationId, input.from ?? null, input.to ?? null, input.routeId ?? null],
    );
    return {
      scans: result.rows.map(scanOut),
      rounds: await Promise.all(rounds.rows.map((row) => roundProgress(client, context.organizationId, row))),
    };
  });
}

import { z } from "zod";
import { organizationSlugSchema } from "../organization/organization.validation";

const id = z.string().uuid("Enter a valid identifier");
const text = (maximum: number) => z.string().trim().min(1).max(maximum);
const optionalText = (maximum: number) =>
  z.preprocess((value) => (typeof value === "string" && !value.trim() ? null : value), text(maximum).nullable().optional());
const latitude = z.coerce.number().min(-90).max(90).nullable().optional();
const longitude = z.coerce.number().min(-180).max(180).nullable().optional();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
/** NFC serial numbers as browsers give them ("04:a2:3b:…"), stored upper-case without separators. */
const tagUid = z
  .string()
  .trim()
  .transform((value) => value.replace(/[^0-9a-fA-F]/g, "").toUpperCase())
  .pipe(z.string().min(4, "Unreadable tag serial number").max(64));
const linkCode = z.string().trim().regex(/^[0-9a-f]{16,64}$/i, "Unknown tag link");

export const organizationParams = z.object({ orgSlug: organizationSlugSchema });
export const checkpointParams = organizationParams.extend({ checkpointId: id });
export const routeParams = organizationParams.extend({ routeId: id });
export const roundParams = organizationParams.extend({ roundId: id });
export const reportParams = organizationParams.extend({ reportId: id });

export const checkpointBody = z.object({
  name: text(120),
  locationDetail: optionalText(300),
  zone: optionalText(120),
  latitude,
  longitude,
  radiusMeters: z.coerce.number().int().min(10).max(5000).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(100000).optional(),
});
export const updateCheckpointBody = checkpointBody.partial().extend({
  /** Pass null to detach the tag (lost or replaced). */
  tagUid: tagUid.nullable().optional(),
});

export const routeBody = z.object({
  name: text(120),
  description: optionalText(500),
  startTime: time.default("18:00"),
  endTime: time.default("06:00"),
  intervalMinutes: z.coerce.number().int().min(10).max(1440).default(120),
  graceMinutes: z.coerce.number().int().min(0).max(240).default(15),
  daysOfWeek: z.array(z.coerce.number().int().min(1).max(7)).min(1).max(7).default([1, 2, 3, 4, 5, 6, 7]),
  timezone: z.string().trim().min(3).max(64).default("Africa/Kinshasa"),
  enforceOrder: z.boolean().default(false),
  isActive: z.boolean().default(true),
  checkpointIds: z.array(id).max(200).default([]),
});
export const updateRouteBody = routeBody.partial();

export const startRoundBody = z.object({ routeId: id });
export const finishRoundBody = z.object({ note: optionalText(1000) });

export const scanBody = z
  .object({
    method: z.enum(["nfc", "link", "qr", "manual"]),
    tagUid: tagUid.optional(),
    linkCode: linkCode.optional(),
    checkpointId: id.optional(),
    roundId: id.optional(),
    latitude,
    longitude,
    accuracyMeters: z.coerce.number().min(0).max(100000).nullable().optional(),
    note: optionalText(500),
    /** When the tag was read, for scans kept on a phone without network and sent later. */
    scannedAt: z.string().datetime({ offset: true }).optional(),
    /** Unique id made by the phone, so a scan sent twice is recorded once. */
    clientId: z.string().trim().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  })
  .refine((body) => body.tagUid || body.linkCode || body.checkpointId, {
    message: "Scan a tag or a code",
  });

export const reportBody = z.object({
  checkpointId: id.nullable().optional(),
  roundId: id.nullable().optional(),
  severity: z.enum(["info", "warning", "urgent"]).default("info"),
  description: text(2000),
  latitude,
  longitude,
});
export const resolveReportBody = z.object({ resolutionNote: optionalText(1000) });

export const historyQuery = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  checkpointId: id.optional(),
  routeId: id.optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(300),
});

export type CheckpointInput = z.infer<typeof checkpointBody>;
export type UpdateCheckpointInput = z.infer<typeof updateCheckpointBody>;
export type RouteInput = z.infer<typeof routeBody>;
export type UpdateRouteInput = z.infer<typeof updateRouteBody>;
export type ScanInput = z.infer<typeof scanBody>;
export type ReportInput = z.infer<typeof reportBody>;
export type HistoryInput = z.infer<typeof historyQuery>;

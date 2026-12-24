import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { authenticate } from "../../middleware/auth.middleware";
import { requireOrganization } from "../../middleware/organization.middleware";
import { validate } from "../../middleware/validation.middleware";
import { ForbiddenError } from "../../utils/errors";
import { organizationSlugSchema } from "../organization/organization.validation";
import * as service from "./devices.service";

export const deviceRoutes = Router();

const id = z.string().uuid();
const organizationParams = z.object({ orgSlug: organizationSlugSchema });
const deviceParams = organizationParams.extend({ deviceId: id });
const policy = z.enum(service.POLICIES);
const label = z.preprocess((value) => (typeof value === "string" && !value.trim() ? null : value), z.string().trim().max(80).nullable().optional());

const context = (req: Request): service.DeviceContext => ({
  organizationId: req.organization!.id,
  organizationSlug: req.organization!.slug,
  organizationName: req.organization!.displayName,
  userId: req.user!.id,
  memberId: req.membership!.memberId,
});
const param = (req: Request, name: string) => { const value = req.params[name]; return Array.isArray(value) ? (value[0] ?? "") : (value ?? ""); };
/** Owner, or one of the codes. */
const allow = (...codes: string[]): RequestHandler => (req, _res, next) => {
  const held = req.membership?.permissions ?? [];
  if (req.membership?.isOwner || codes.some((code) => held.includes(code))) return next();
  next(new ForbiddenError("You do not have permission to do that", { required: codes }));
};
const run = (handler: (req: Request) => Promise<unknown>): RequestHandler => async (req, res, next) => {
  try { res.json(await handler(req)); } catch (error) { next(error); }
};
const base = "/organizations/:orgSlug/devices";
const inOrg = (params: z.ZodTypeAny) => [authenticate, validate({ params }), requireOrganization] as const;
const read = allow("devices.read", "devices.manage");
const manage = allow("devices.manage");

deviceRoutes.get(base, ...inOrg(organizationParams), read, run((req) => service.overview(context(req))));
deviceRoutes.post(`${base}/enterprise/signup`, ...inOrg(organizationParams), manage, run((req) => service.startSignup(context(req))));
deviceRoutes.post(`${base}/enterprise/complete`, ...inOrg(organizationParams), manage,
  validate({ body: z.object({ enterpriseToken: z.string().trim().min(10).max(500) }) }),
  run((req) => service.completeSignup(context(req), req.body.enterpriseToken)));
deviceRoutes.post(`${base}/enroll`, ...inOrg(organizationParams), manage,
  validate({ body: z.object({ policy, employeeId: id.nullable().optional(), label }) }),
  run((req) => service.enrollmentQr(context(req), req.body)));
deviceRoutes.patch(`${base}/:deviceId`, ...inOrg(deviceParams), manage,
  validate({ body: z.object({ label, employeeId: id.nullable().optional(), policy: policy.optional() }) }),
  run((req) => service.updateDevice(context(req), param(req, "deviceId"), req.body)));
deviceRoutes.post(`${base}/:deviceId/command`, ...inOrg(deviceParams), manage,
  validate({ body: z.object({ type: z.enum(["LOCK", "REBOOT"]) }) }),
  run((req) => service.sendCommand(context(req), param(req, "deviceId"), req.body.type)));
deviceRoutes.post(`${base}/:deviceId/wipe`, ...inOrg(deviceParams), manage,
  validate({ body: z.object({ confirm: z.string().trim().min(1).max(80) }) }),
  run((req) => service.wipeDevice(context(req), param(req, "deviceId"), req.body.confirm)));

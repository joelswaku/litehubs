import { Router, type Request, type RequestHandler } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { requireOrganization } from "../../middleware/organization.middleware";
import { requirePermission } from "../../middleware/permissions.middleware";
import { validate } from "../../middleware/validation.middleware";
import { ForbiddenError } from "../../utils/errors";
import * as service from "./patrols.service";
import {
  checkpointBody,
  checkpointParams,
  finishRoundBody,
  historyQuery,
  organizationParams,
  reportBody,
  reportParams,
  resolveReportBody,
  roundParams,
  routeBody,
  routeParams,
  scanBody,
  startRoundBody,
  updateCheckpointBody,
  updateRouteBody,
  type HistoryInput,
} from "./patrols.validation";

export const patrolRoutes = Router();

const context = (req: Request): service.PatrolContext => ({
  organizationId: req.organization!.id,
  userId: req.user!.id,
  memberId: req.membership!.memberId,
  isOwner: req.membership!.isOwner,
  permissions: req.membership!.permissions ?? [],
});
const param = (req: Request, name: string) => {
  const value = req.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
};
/** Any one of the codes. */
const requireAny = (...codes: string[]): RequestHandler => (req, _res, next) => {
  const held = req.membership?.permissions ?? [];
  if (req.membership?.isOwner || codes.some((code) => held.includes(code))) return next();
  next(new ForbiddenError("You do not have permission to do that", { required: codes }));
};
const run = (handler: (req: Request) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res, next) => {
    try {
      res.status(status).json(await handler(req));
    } catch (error) {
      next(error);
    }
  };

const base = "/organizations/:orgSlug/patrols";
const org = [authenticate, validate({ params: organizationParams }), requireOrganization] as const;
const inOrg = (params: Parameters<typeof validate>[0]["params"]) => [authenticate, validate({ params }), requireOrganization] as const;

// Guard
patrolRoutes.get(`${base}/me`, ...org, requirePermission("patrols.scan"), run(async (req) => service.myPatrol(context(req))));
patrolRoutes.post(`${base}/scan`, ...org, requireAny("patrols.scan", "patrols.manage"), validate({ body: scanBody }),
  run(async (req) => service.recordScan(context(req), req.body), 201));
patrolRoutes.post(`${base}/rounds`, ...org, requirePermission("patrols.scan"), validate({ body: startRoundBody }),
  run(async (req) => ({ round: await service.startRound(context(req), req.body.routeId) }), 201));
patrolRoutes.post(`${base}/rounds/:roundId/finish`, ...inOrg(roundParams), requireAny("patrols.scan", "patrols.manage"), validate({ body: finishRoundBody }),
  run(async (req) => ({ round: await service.finishRound(context(req), param(req, "roundId"), req.body.note) })));
patrolRoutes.post(`${base}/reports`, ...org, requireAny("patrols.scan", "patrols.manage"), validate({ body: reportBody }),
  run(async (req) => ({ report: await service.createReport(context(req), req.body) }), 201));

// Supervisor
patrolRoutes.get(`${base}/dashboard`, ...org, requirePermission("patrols.read"), run(async (req) => service.dashboard(context(req))));
patrolRoutes.get(`${base}/history`, ...org, requirePermission("patrols.read"), validate({ query: historyQuery }),
  run(async (req) => service.scanHistory(context(req), req.query as unknown as HistoryInput)));
patrolRoutes.get(`${base}/reports`, ...org, requirePermission("patrols.read"),
  run(async (req) => ({ reports: await service.listReports(context(req), req.query.status === "open" || req.query.status === "resolved" ? String(req.query.status) : undefined) })));
patrolRoutes.post(`${base}/reports/:reportId/resolve`, ...inOrg(reportParams), requirePermission("patrols.manage"), validate({ body: resolveReportBody }),
  run(async (req) => ({ report: await service.resolveReport(context(req), param(req, "reportId"), req.body.resolutionNote) })));

// Set-up
patrolRoutes.get(`${base}/checkpoints`, ...org, requireAny("patrols.read", "patrols.manage"),
  run(async (req) => ({ checkpoints: await service.listCheckpoints(context(req)) })));
patrolRoutes.post(`${base}/checkpoints`, ...org, requirePermission("patrols.manage"), validate({ body: checkpointBody }),
  run(async (req) => ({ checkpoint: await service.createCheckpoint(context(req), req.body) }), 201));
patrolRoutes.patch(`${base}/checkpoints/:checkpointId`, ...inOrg(checkpointParams), requirePermission("patrols.manage"), validate({ body: updateCheckpointBody }),
  run(async (req) => ({ checkpoint: await service.updateCheckpoint(context(req), param(req, "checkpointId"), req.body) })));
patrolRoutes.post(`${base}/checkpoints/:checkpointId/new-link`, ...inOrg(checkpointParams), requirePermission("patrols.manage"),
  run(async (req) => ({ checkpoint: await service.regenerateCheckpointLink(context(req), param(req, "checkpointId")) })));
patrolRoutes.delete(`${base}/checkpoints/:checkpointId`, ...inOrg(checkpointParams), requirePermission("patrols.manage"),
  run(async (req) => service.deleteCheckpoint(context(req), param(req, "checkpointId"))));
patrolRoutes.get(`${base}/routes`, ...org, requireAny("patrols.read", "patrols.manage"),
  run(async (req) => ({ routes: await service.listRoutes(context(req)) })));
patrolRoutes.post(`${base}/routes`, ...org, requirePermission("patrols.manage"), validate({ body: routeBody }),
  run(async (req) => ({ route: await service.createRoute(context(req), req.body) }), 201));
patrolRoutes.patch(`${base}/routes/:routeId`, ...inOrg(routeParams), requirePermission("patrols.manage"), validate({ body: updateRouteBody }),
  run(async (req) => ({ route: await service.updateRoute(context(req), param(req, "routeId"), req.body) })));
patrolRoutes.delete(`${base}/routes/:routeId`, ...inOrg(routeParams), requirePermission("patrols.manage"),
  run(async (req) => service.deleteRoute(context(req), param(req, "routeId"))));

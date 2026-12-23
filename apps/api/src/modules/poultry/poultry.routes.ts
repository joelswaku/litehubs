import * as farmTools from "./poultry-farm-tools";
import { Router, type RequestHandler } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { requireOrganization } from "../../middleware/organization.middleware";
import { requirePermission } from "../../middleware/permissions.middleware";
import { validate } from "../../middleware/validation.middleware";
import { ForbiddenError } from "../../utils/errors";
import * as controller from "./poultry.controller";
import { poultryPerformanceRoutes } from "./poultry-performance.routes";
import { poultryInsightsRoutes } from "./poultry-insights.routes";
import * as veterinaryPdf from "./poultry-veterinary-pdf";
import {
  poultryTreatmentReportParams,
  poultryVaccinationCalendarQuery,
} from "./poultry-veterinary-pdf";
import {
  flockProfileParams,
  organizationParams,
  parsePoultryBody,
  poultryListQuery,
  poultryOverviewQuery,
  poultryRecordParams,
  poultryResourceParams,
  type PoultryResource,
} from "./poultry.validation";

export const poultryRoutes = Router();

const permissionResource: Record<PoultryResource, string> = {
  houses: "houses",
  flocks: "flocks",
  "daily-records": "daily_records",
  mortality: "mortality",
  feed: "feed",
  water: "water",
  weights: "weights",
  eggs: "eggs",
  health: "health",
  vaccinations: "vaccinations",
  treatments: "treatments",
  sanitation: "sanitation",
  biosecurity: "biosecurity",
  "production-targets": "production_targets",
  losses: "losses",
};

const inOrganization = [
  authenticate,
  validate({ params: organizationParams }),
  requireOrganization,
] as const;

function parameterResource(
  req: Parameters<RequestHandler>[0],
): PoultryResource {
  const item = req.params.resource;
  return (Array.isArray(item) ? item[0] : item) as PoultryResource;
}

function requirePoultryPermission(
  action: "create" | "read" | "update" | "delete",
): RequestHandler {
  return (req, _res, next) => {
    try {
      const resource = parameterResource(req);
      const code = `poultry.${permissionResource[resource]}.${action}`;
      if (!req.membership!.permissions.includes(code)) {
        throw new ForbiddenError("You do not have permission to do that", {
          required: [code],
        });
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

function validatePoultryBody(mode: "create" | "update"): RequestHandler {
  return (req, _res, next) => {
    try {
      req.body = parsePoultryBody(parameterResource(req), req.body, mode);
      next();
    } catch (error) {
      next(error);
    }
  };
}

poultryRoutes.get(
  "/organizations/:orgSlug/poultry/overview",
  ...inOrganization,
  requirePermission("poultry.flocks.read", "poultry.mortality.read"),
  validate({ query: poultryOverviewQuery }),
  controller.poultryOverview,
);

poultryRoutes.use(poultryPerformanceRoutes);
poultryRoutes.use(poultryInsightsRoutes);

poultryRoutes.get(
  "/organizations/:orgSlug/poultry/flocks/:flockId/profile.pdf",
  authenticate,
  validate({ params: flockProfileParams }),
  requireOrganization,
  requirePermission("poultry.flocks.read"),
  controller.downloadFlockProfilePdf,
);

/* Registre d'élevage of a flock (PDF / Excel) and feed autonomy. */
poultryRoutes.get(
  "/organizations/:orgSlug/poultry/flocks/:flockId/register.pdf",
  authenticate,
  validate({ params: flockProfileParams }),
  requireOrganization,
  requirePermission("poultry.flocks.read"),
  farmTools.downloadFlockRegisterPdf,
);
poultryRoutes.get(
  "/organizations/:orgSlug/poultry/flocks/:flockId/register.xlsx",
  authenticate,
  validate({ params: flockProfileParams }),
  requireOrganization,
  requirePermission("poultry.flocks.read"),
  farmTools.downloadFlockRegisterExcel,
);
poultryRoutes.get(
  "/organizations/:orgSlug/poultry/feed-autonomy",
  authenticate,
  validate({ params: organizationParams }),
  requireOrganization,
  requirePermission("poultry.feed.read"),
  farmTools.getFeedAutonomy,
);

/* Veterinary documents — same access as reading the underlying records. */
poultryRoutes.get(
  "/organizations/:orgSlug/poultry/treatments/:recordId/report.pdf",
  authenticate,
  validate({ params: poultryTreatmentReportParams }),
  requireOrganization,
  requirePermission("poultry.treatments.read"),
  veterinaryPdf.downloadPoultryTreatmentReportPdf,
);

poultryRoutes.get(
  "/organizations/:orgSlug/poultry/vaccinations/calendar/export.pdf",
  ...inOrganization,
  requirePermission("poultry.vaccinations.read"),
  validate({ query: poultryVaccinationCalendarQuery }),
  veterinaryPdf.downloadPoultryVaccinationCalendarPdf,
);


poultryRoutes.get(
  "/organizations/:orgSlug/poultry/:resource",
  ...inOrganization,
  validate({ params: poultryResourceParams, query: poultryListQuery }),
  requirePoultryPermission("read"),
  controller.listPoultryRecords,
);

poultryRoutes.post(
  "/organizations/:orgSlug/poultry/:resource",
  ...inOrganization,
  validate({ params: poultryResourceParams }),
  requirePoultryPermission("create"),
  validatePoultryBody("create"),
  controller.createPoultryRecord,
);

poultryRoutes.get(
  "/organizations/:orgSlug/poultry/:resource/:recordId",
  authenticate,
  validate({ params: poultryRecordParams }),
  requireOrganization,
  requirePoultryPermission("read"),
  controller.getPoultryRecord,
);

poultryRoutes.patch(
  "/organizations/:orgSlug/poultry/:resource/:recordId",
  authenticate,
  validate({ params: poultryRecordParams }),
  requireOrganization,
  requirePoultryPermission("update"),
  validatePoultryBody("update"),
  controller.updatePoultryRecord,
);

poultryRoutes.delete(
  "/organizations/:orgSlug/poultry/:resource/:recordId",
  authenticate,
  validate({ params: poultryRecordParams }),
  requireOrganization,
  requirePoultryPermission("delete"),
  controller.deletePoultryRecord,
);

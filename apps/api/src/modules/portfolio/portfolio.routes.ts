import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { requireOrganization } from "../../middleware/organization.middleware";
import { requireOwner } from "../../middleware/permissions.middleware";
import { validate } from "../../middleware/validation.middleware";
import * as controller from "./portfolio.controller";
import {
  brandBody,
  brandUpdateBody,
  obligationBody,
  obligationUpdateBody,
  organizationParams,
  recordParams,
  seoBody,
  serviceBody,
  serviceUpdateBody,
} from "./portfolio.validation";

/** "Portefeuille": the owner's control centre (brands, services, legal, SEO). Owner only. */
export const portfolioRoutes = Router();
const base = "/organizations/:orgSlug/portfolio";
const owner = [authenticate, requireOrganization, requireOwner];
const org = validate({ params: organizationParams });
const rec = validate({ params: recordParams });

portfolioRoutes.get(base, ...owner, org, controller.summary);

portfolioRoutes.post(`${base}/brands`, ...owner, validate({ params: organizationParams, body: brandBody }), controller.createBrand);
portfolioRoutes.post(`${base}/brands/check`, ...owner, org, controller.checkAllBrands);
portfolioRoutes.patch(`${base}/brands/:id`, ...owner, validate({ params: recordParams, body: brandUpdateBody }), controller.updateBrand);
portfolioRoutes.delete(`${base}/brands/:id`, ...owner, rec, controller.deleteBrand);
portfolioRoutes.post(`${base}/brands/:id/check`, ...owner, rec, controller.checkBrand);

portfolioRoutes.post(`${base}/services`, ...owner, validate({ params: organizationParams, body: serviceBody }), controller.createService);
portfolioRoutes.patch(`${base}/services/:id`, ...owner, validate({ params: recordParams, body: serviceUpdateBody }), controller.updateService);
portfolioRoutes.delete(`${base}/services/:id`, ...owner, rec, controller.deleteService);
portfolioRoutes.post(`${base}/services/:id/renew`, ...owner, rec, controller.renewService);

portfolioRoutes.post(`${base}/obligations`, ...owner, validate({ params: organizationParams, body: obligationBody }), controller.createObligation);
portfolioRoutes.patch(`${base}/obligations/:id`, ...owner, validate({ params: recordParams, body: obligationUpdateBody }), controller.updateObligation);
portfolioRoutes.delete(`${base}/obligations/:id`, ...owner, rec, controller.deleteObligation);
portfolioRoutes.post(`${base}/obligations/:id/complete`, ...owner, rec, controller.completeObligation);

portfolioRoutes.post(`${base}/seo`, ...owner, validate({ params: organizationParams, body: seoBody }), controller.auditSeo);

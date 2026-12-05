import type { Request, RequestHandler } from "express";
import * as service from "./portfolio.service";
import type {
  BrandInput,
  BrandUpdateInput,
  ObligationInput,
  ObligationUpdateInput,
  ServiceInput,
  ServiceUpdateInput,
} from "./portfolio.validation";

const ctx = (req: Request): service.PortfolioContext => ({ organizationId: req.organization!.id, userId: req.user!.id });
const id = (req: Request) => String(req.params.id);

export const summary: RequestHandler = async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.json(await service.summary(ctx(req)));
};

export const createBrand: RequestHandler = async (req, res) => res.status(201).json(await service.createBrand(ctx(req), req.body as BrandInput));
export const updateBrand: RequestHandler = async (req, res) => res.json(await service.updateBrand(ctx(req), id(req), req.body as BrandUpdateInput));
export const deleteBrand: RequestHandler = async (req, res) => res.json(await service.deleteBrand(ctx(req), id(req)));
export const checkBrand: RequestHandler = async (req, res) => res.json(await service.checkBrands(ctx(req), id(req)));
export const checkAllBrands: RequestHandler = async (req, res) => res.json(await service.checkBrands(ctx(req)));

export const createService: RequestHandler = async (req, res) => res.status(201).json(await service.createService(ctx(req), req.body as ServiceInput));
export const updateService: RequestHandler = async (req, res) => res.json(await service.updateService(ctx(req), id(req), req.body as ServiceUpdateInput));
export const deleteService: RequestHandler = async (req, res) => res.json(await service.deleteService(ctx(req), id(req)));
export const renewService: RequestHandler = async (req, res) => res.json(await service.renewService(ctx(req), id(req)));

export const createObligation: RequestHandler = async (req, res) =>
  res.status(201).json(await service.createObligation(ctx(req), req.body as ObligationInput));
export const updateObligation: RequestHandler = async (req, res) =>
  res.json(await service.updateObligation(ctx(req), id(req), req.body as ObligationUpdateInput));
export const deleteObligation: RequestHandler = async (req, res) => res.json(await service.deleteObligation(ctx(req), id(req)));
export const completeObligation: RequestHandler = async (req, res) => res.json(await service.completeObligation(ctx(req), id(req)));

export const auditSeo: RequestHandler = async (req, res) => {
  const body = req.body as { url: string; brandId?: string | null };
  res.status(201).json(await service.auditSeo(ctx(req), body.url, body.brandId));
};

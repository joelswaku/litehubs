import { z } from "zod";
import { organizationSlugSchema } from "../organization/organization.validation";

const id = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date YYYY-MM-DD");
const text = (max: number) =>
  z.string().trim().max(max).transform((v) => v || null).nullable().optional();
const url = z
  .string()
  .trim()
  .max(500)
  .transform((v) => v || null)
  .refine((v) => v === null || /^https?:\/\/\S+\.\S+/.test(v), "Use a full address starting with https://")
  .nullable()
  .optional();

export const organizationParams = z.object({ orgSlug: organizationSlugSchema });
export const recordParams = organizationParams.extend({ id });

export const brandBody = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["software", "business", "website", "other"]).default("software"),
  status: z.enum(["active", "beta", "planned", "paused", "closed"]).default("active"),
  websiteUrl: url,
  description: text(2000),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  notes: text(4000),
});
export const brandUpdateBody = brandBody.partial();

export const serviceBody = z.object({
  brandId: id.nullable().optional(),
  category: z.enum(["domain", "hosting", "email", "saas", "ai", "payment", "app_store", "legal", "other"]).default("saas"),
  name: z.string().trim().min(1).max(160),
  provider: text(120),
  accountHint: text(200),
  url,
  costAmount: z.coerce.number().min(0).max(1_000_000_000).nullable().optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).default("USD"),
  billingCycle: z.enum(["monthly", "yearly", "one_time", "usage", "free"]).default("monthly"),
  renewalDate: day.nullable().optional(),
  autoRenew: z.boolean().default(true),
  status: z.enum(["active", "trial", "cancelled"]).default("active"),
  notes: text(4000),
});
export const serviceUpdateBody = serviceBody.partial();

const checklistItem = z.object({ label: z.string().trim().min(1).max(200), done: z.boolean().default(false) });
export const obligationBody = z.object({
  brandId: id.nullable().optional(),
  title: z.string().trim().min(1).max(200),
  category: z.enum(["llc", "tax", "license", "insurance", "bank", "contract", "other"]).default("llc"),
  jurisdiction: text(120),
  dueDate: day.nullable().optional(),
  recurrence: z.enum(["none", "monthly", "quarterly", "yearly"]).default("none"),
  checklist: z.array(checklistItem).max(40).default([]),
  linkUrl: url,
  notes: text(4000),
});
export const obligationUpdateBody = obligationBody.partial().extend({ status: z.enum(["todo", "done"]).optional() });

export const seoBody = z.object({
  url: z.string().trim().max(500).refine((v) => /^https?:\/\/\S+\.\S+/.test(v), "Use a full address starting with https://"),
  brandId: id.nullable().optional(),
});

export type BrandInput = z.infer<typeof brandBody>;
export type BrandUpdateInput = z.infer<typeof brandUpdateBody>;
export type ServiceInput = z.infer<typeof serviceBody>;
export type ServiceUpdateInput = z.infer<typeof serviceUpdateBody>;
export type ObligationInput = z.infer<typeof obligationBody>;
export type ObligationUpdateInput = z.infer<typeof obligationUpdateBody>;

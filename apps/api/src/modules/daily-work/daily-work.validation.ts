import { z } from "zod";
import { organizationSlugSchema } from "../organization/organization.validation";
import { RECORD_RESOURCES, type RecordModule } from "./farm-records";

const id = z.string().uuid("Enter a valid identifier");
const date = z.string().date("Use YYYY-MM-DD");
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => text(max).nullable().optional();
const code = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z][a-z0-9_]{1,62}$/,
    "Use lowercase letters, numbers and underscores",
  );

export const organizationParams = z.object({ orgSlug: organizationSlugSchema });
export const templateParams = organizationParams.extend({ templateId: id });
export const templateItemParams = templateParams.extend({ itemId: id });
export const runParams = organizationParams.extend({ runId: id });
export const runItemParams = runParams.extend({ itemId: id });
export const reportParams = organizationParams.extend({ reportId: id });
export const handoverParams = organizationParams.extend({ handoverId: id });

export const dailyWorkQuery = z.object({
  workDate: date.optional(),
  provinceId: id.optional(),
  siteId: id.optional(),
  status: z.string().trim().min(1).max(50).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type DailyWorkQuery = z.infer<typeof dailyWorkQuery>;

const domains = [
  "general",
  "poultry",
  "pigs",
  "agriculture",
  "security",
  "maintenance",
  "biosecurity",
  "safety",
  "hygiene",
  "inventory",
] as const;
export const templateBody = z.object({
  code,
  name: text(160),
  description: optionalText(2000),
  domain: z.enum(domains).default("general"),
  frequency: z
    .enum(["per_shift", "daily", "weekly", "monthly", "ad_hoc"])
    .default("daily"),
  siteId: id.nullable().optional(),
  departmentId: id.nullable().optional(),
  isActive: z.boolean().optional(),
});
export const templateUpdateBody = templateBody
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide at least one value to change",
  );
const itemFields = z.object({
  position: z.number().int().positive(),
  prompt: text(500),
  responseType: z
    .enum(["boolean", "number", "text", "choice", "photo", "record"])
    .default("boolean"),
  unit: optionalText(30),
  isRequired: z.boolean().default(true),
  criticalControlId: id.nullable().optional(),
  guidance: optionalText(2000),
  /** "record" points: which register the value goes to. */
  recordModule: z.enum(["poultry", "pigs", "agriculture"]).nullable().optional(),
  recordResource: z.string().trim().max(40).nullable().optional(),
});
const recordLink = (value: { responseType?: string; recordModule?: string | null; recordResource?: string | null }, issue: z.RefinementCtx) => {
  if (value.responseType === undefined) return;
  if (value.responseType !== "record") return;
  const allowed = value.recordModule ? RECORD_RESOURCES[value.recordModule as RecordModule] : null;
  if (!allowed || !value.recordResource || !allowed.includes(value.recordResource))
    issue.addIssue({ code: "custom", path: ["recordResource"], message: "Choose which farm record this point asks for" });
};
export const itemBody = itemFields.superRefine(recordLink);
export const itemUpdateBody = itemFields
  .partial()
  .superRefine(recordLink)
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide at least one value to change",
  );
export const presetBody = z.object({
  preset: z.enum(["poultry_morning", "pigs_morning", "agriculture_day"]),
  siteId: id,
});

/**
 * The AI produces a review-only draft. It is validated again before an
 * authorised manager explicitly creates a checklist template.
 */
const generatedChecklistItem = z.object({
  prompt: text(500),
  responseType: z.enum(["boolean", "number", "text", "choice", "photo"]),
  guidance: z.string().trim().max(2000).default(""),
  isRequired: z.boolean().default(true),
});
export const generatedChecklistDraft = z.object({
  name: text(160),
  description: z.string().trim().max(2000).default(""),
  items: z.array(generatedChecklistItem).min(3).max(20),
});
export const aiChecklistDraftBody = z.object({
  siteId: id,
  domain: z.enum(domains).default("general"),
  frequency: z
    .enum(["per_shift", "daily", "weekly", "monthly", "ad_hoc"])
    .default("daily"),
  context: text(6000),
  targetLanguage: z.enum(["fr", "en"]).default("fr"),
});
export const applyAiChecklistBody = z.object({
  siteId: id,
  domain: z.enum(domains),
  frequency: z.enum(["per_shift", "daily", "weekly", "monthly", "ad_hoc"]),
  draft: generatedChecklistDraft,
});
export type AiChecklistDraftInput = z.infer<typeof aiChecklistDraftBody>;
export type ApplyAiChecklistInput = z.infer<typeof applyAiChecklistBody>;
export const runBody = z.object({
  /** Chosen by the phone when the list is started without network (sent later, once). */
  id: id.optional(),
  templateId: id,
  workDate: date.optional(),
  siteId: id.optional(),
  shiftId: id.nullable().optional(),
  notes: optionalText(4000),
});
export const responseBody = z
  .object({
    booleanValue: z.boolean().optional(),
    numberValue: z.number().finite().optional(),
    textValue: text(8000).optional(),
    passed: z.boolean().default(true),
    comment: optionalText(4000),
  })
  .superRefine((value, issue) => {
    const count = [
      value.booleanValue,
      value.numberValue,
      value.textValue,
    ].filter((entry) => entry !== undefined).length;
    if (count !== 1)
      issue.addIssue({
        code: "custom",
        path: ["booleanValue"],
        message: "Provide exactly one response value",
      });
  });
export const reportBody = z.object({
  workDate: date.optional(),
  reportLevel: z
    .enum(["employee", "supervisor", "manager", "owner_digest"])
    .default("supervisor"),
  provinceId: id.nullable().optional(),
  siteId: id.nullable().optional(),
  departmentId: id.nullable().optional(),
  shiftId: id.nullable().optional(),
  employeeId: id.nullable().optional(),
  parentReportId: id.nullable().optional(),
  summary: text(4000),
  workDone: optionalText(8000),
  problems: optionalText(8000),
  helpNeeded: optionalText(8000),
  metrics: z
    .record(
      z.string().max(80),
      z.union([z.string().max(200), z.number().finite(), z.boolean()]),
    )
    .default({}),
  status: z.enum(["draft", "submitted"]).default("submitted"),
});
export const reportUpdateBody = reportBody
  .partial()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide at least one value to change",
  );
export const reviewBody = z.object({
  status: z.enum(["reviewed", "flagged"]),
  reviewNote: optionalText(4000),
});
export const handoverBody = z.object({
  workDate: date.optional(),
  provinceId: id.nullable().optional(),
  siteId: id.optional(),
  outgoingShiftId: id.nullable().optional(),
  incomingShiftId: id.nullable().optional(),
  outgoingEmployeeId: id.nullable().optional(),
  incomingEmployeeId: id.nullable().optional(),
  summary: text(4000),
  outstandingWork: optionalText(8000),
  urgentItems: optionalText(8000),
  equipmentStatus: optionalText(4000),
});

export const activityReportQuery = z
  .object({
    employeeId: id.optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "End date must be on or after start date",
  });
export type ActivityReportQuery = z.infer<typeof activityReportQuery>;

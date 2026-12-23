"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Award,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleUserRound,
  ClipboardList,
  Edit3,
  FileText,
  MapPin,
  Mail,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HrPdfButton } from "@/components/hr/hr-pdf-button";
import { PdfButton } from "@/components/ui/pdf-button";
import { PersonMessagePanel } from "@/components/messages/person-message-panel";
import { Field, Input, Textarea } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import {
  EmptyState,
  ErrorState,
  NoAccessState,
  SkeletonCard,
} from "@/components/ui/states";
import { api, ApiError, get, orgApiUrl, orgUrl, patch, post } from "@/lib/api";
import {
  companySetupApi,
  type EmployeeCreationAllowance,
  type Invitation,
  type Member,
  type OrganizationRole,
  type Province,
} from "@/lib/company-setup-api";
import { can, isOwner } from "@/lib/permissions";
import { useLanguage } from "@/providers/language-provider";
import { useSessionUser } from "@/stores/session-store";

type Place = { id: string; code?: string | null; name: string };
type Site = {
  id: string;
  code: string;
  name: string;
  province: Place;
  isActive?: boolean;
};
type Department = {
  id: string;
  code: string;
  name: string;
  site?: Place | null;
  isActive?: boolean;
};
type Employee = {
  id: string;
  employeeNumber: string;
  /** Personal 6-digit ID for the phone app sign-in. */
  loginId?: string | null;
  fullName: string;
  identity?: {
    lastName?: string | null;
    postName?: string | null;
    firstName?: string | null;
    dateOfBirth?: string | null;
    placeOfBirth?: string | null;
    identityDocumentNumber?: string | null;
    socialSecurityNumber?: string | null;
  };
  jobTitle: string;
  positionCategory: "manager" | "supervisor" | "officer" | "employee";
  member?: {
    memberId: string;
    email?: string | null;
    fullName?: string | null;
  } | null;
  province?: Place | null;
  site?: Place | null;
  department?: Place | null;
  employment: {
    status: "active" | "probation" | "on_leave" | "suspended" | "terminated";
    type: "permanent" | "temporary" | "contract" | "casual" | "intern";
    startDate?: string | null;
  };
  contact: {
    phone?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
  };
  address?: {
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    region?: string | null;
    postalCode?: string | null;
    country?: string | null;
  };
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
};
type RecruitmentCandidate = {
  applicationId: string;
  fullName: string;
  email: string;
  phone: string;
  jobTitle: string;
  province: Place;
  site: Place;
  profile: {
    lastName: string;
    postName: string;
    firstName: string;
    dateOfBirth: string;
    placeOfBirth: string;
    addressLine1: string;
    addressLine2?: string | null;
    addressCity: string;
    addressRegion: string;
    addressPostalCode?: string | null;
    addressCountry: string;
    identityDocumentNumber?: string | null;
    socialSecurityNumber?: string | null;
    emergencyContactName: string;
    emergencyContactRelationship?: string | null;
    emergencyContactPhone: string;
  };
};

type EmployeePerformance = {
  employee: { id: string; fullName: string; employeeNumber: string };
  score: number | null;
  level:
    | "not_enough_data"
    | "excellent"
    | "good"
    | "medium"
    | "needs_improvement"
    | "critical";
  provisional: boolean;
  issues: string[];
  attendance: {
    scheduledDays: number;
    presentDays: number;
    lateDays: number;
    absentDays: number;
    unrecordedDays: number;
  };
  dailyReports: { expected: number; submitted: number; missing: number };
  tasks: { assigned: number; completed: number; overdue: number };
};
type EmploymentContract = {
  id: string;
  reference: string;
  title: string;
  status: string;
  startsOn: string;
  endsOn: string | null;
  signedOn: string | null;
  document: { id: string; title: string | null } | null;
};
type EmployeeDossierDocument = {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  documentKind: string;
  credentialNumber?: string | null;
  issuedOn?: string | null;
  expiresOn?: string | null;
  verifiedAt?: string | null;
  verifiedByName?: string | null;
  notes?: string | null;
  createdAt: string;
};
type Editor = { employee?: Employee } | null;
type AccessDeliveryMethod = "email" | "sms" | "both";
type AccessInvitationTarget = {
  employee: Employee;
  invitation?: Invitation | null;
};
type EmployeeAccessDraft = {
  email: string;
  roleCode: string;
  provinceIds: string[];
  deliveryMethod: AccessDeliveryMethod;
};
type EmployeeFormSubmission = {
  body: Record<string, unknown>;
  access?: EmployeeAccessDraft;
};
type EmployeeSaveResult = {
  employee: Employee;
  emailDelivery?: { sent: boolean; reason?: string | null };
  smsDelivery?: { sent: boolean; reason?: string | null };
  accessError?: string;
};

const selectClass =
  "h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm text-ink focus:outline-2 focus:outline-ring";
const label = (fr: boolean, english: string, french: string) =>
  fr ? french : english;
const pretty = (value: string | null | undefined) =>
  String(value ?? "—")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
const dateValue = (value: string | null | undefined) =>
  value ? String(value).slice(0, 10) : "";
const optional = (data: FormData, key: string) =>
  String(data.get(key) ?? "").trim() || null;

function employeeError(error: unknown, field?: string) {
  if (!(error instanceof ApiError)) return undefined;
  return field ? error.fieldErrors[field]?.[0] : error.message;
}

/**
 * Employee records are HR records. They intentionally stay separate from a
 * LiteHubs login: a person may be employed without an account, while someone
 * who needs to sign in receives owner-assigned access that is linked here automatically.
 */
export function EmployeesArea({ orgSlug }: { orgSlug: string }) {
  const { locale } = useLanguage();
  const user = useSessionUser();
  const fr = locale === "fr";
  const canRead = can(user, "employees.read");
  const canCreate = can(user, "employees.create");
  const canUpdate = can(user, "employees.update");
  const client = useQueryClient();
  const [editor, setEditor] = useState<Editor>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailsEmployeeId, setDetailsEmployeeId] = useState<string | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [province, setProvince] = useState("all");
  const [site, setSite] = useState("all");
  const [accessInvite, setAccessInvite] = useState<AccessInvitationTarget | null>(null);
  const [accessNotice, setAccessNotice] = useState<{
    tone: "good" | "warning";
    text: string;
  } | null>(null);

  const employees = useQuery({
    queryKey: ["employees", orgSlug],
    queryFn: () => get<{ employees: Employee[] }>(orgUrl(orgSlug, "employees")),
    enabled: canRead,
    select: (data) => data.employees,
  });
  const recruitmentCandidates = useQuery({
    queryKey: ["employee-recruitment-candidates", orgSlug],
    queryFn: () =>
      get<{ candidates: RecruitmentCandidate[] }>(
        orgUrl(orgSlug, "employees/recruitment-candidates"),
      ),
    // The API returns an empty list for users who are not Owner/HR. This lets
    // the normal manual creation flow stay available without exposing candidate data.
    enabled: canCreate,
    select: (data) => data.candidates,
  });
  const provinces = useQuery({
    queryKey: ["employee-provinces", orgSlug],
    queryFn: () =>
      companySetupApi.listProvinces<{ provinces: Province[] }>(orgSlug),
    enabled: canRead,
    select: (data) => data.provinces,
  });
  const sites = useQuery({
    queryKey: ["employee-sites", orgSlug],
    queryFn: () => companySetupApi.listSites<{ sites: Site[] }>(orgSlug),
    enabled: canRead,
    select: (data) => data.sites,
  });
  const departments = useQuery({
    queryKey: ["employee-departments", orgSlug],
    queryFn: () =>
      companySetupApi.listDepartments<{ departments: Department[] }>(orgSlug),
    enabled: canRead,
    select: (data) => data.departments,
  });
  const members = useQuery({
    queryKey: ["employee-members", orgSlug],
    queryFn: () => companySetupApi.listMembers<{ members: Member[] }>(orgSlug),
    enabled: (canCreate || canUpdate) && can(user, "members.read"),
    select: (data) => data.members,
  });
  const creationAllowances = useQuery({
    queryKey: ["employee-creation-allowances", orgSlug],
    queryFn: () =>
      companySetupApi.listEmployeeCreationAllowances<{
        allowances: EmployeeCreationAllowance[];
      }>(orgSlug),
    enabled: canRead && canCreate,
    select: (data) => data.allowances,
  });
  const invitationRoles = useQuery({
    queryKey: ["employee-invitation-roles", orgSlug],
    queryFn: () =>
      companySetupApi.listRoles<{ roles: OrganizationRole[] }>(orgSlug),
    enabled:
      isOwner(user) &&
      can(user, "invitations.create") &&
      can(user, "roles.read"),
    select: (data) => data.roles,
  });
  const canInviteAccess =
    isOwner(user) && can(user, "invitations.create") && can(user, "roles.read");
  const accessInvitations = useQuery({
    queryKey: ["employee-access-invitations", orgSlug],
    queryFn: () =>
      companySetupApi.listAccessAssignments<{ invitations: Invitation[] }>(
        orgSlug,
      ),
    enabled: isOwner(user) && can(user, "invitations.read"),
    select: (data) => data.invitations,
  });
  const availableCreationAllowances = (creationAllowances.data ?? []).filter(
    (allowance) => allowance.remainingEmployees > 0,
  );
  const canAddEmployees =
    canCreate && (isOwner(user) || availableCreationAllowances.length > 0);

  const save = useMutation({
    mutationFn: async ({
      id,
      body,
      access,
    }: {
      id?: string;
      body: Record<string, unknown>;
      access?: EmployeeAccessDraft;
    }): Promise<EmployeeSaveResult> => {
      const saved = id
        ? await patch<{ employee: Employee }>(
            orgUrl(orgSlug, `employees/${id}`),
            body,
          )
        : await post<{ employee: Employee }>(
            orgUrl(orgSlug, "employees"),
            body,
          );

      // A saved employee must not be rolled back merely because SMTP is down.
      // The invitation service owns the account link and secure activation email.
      if (!access) return { employee: saved.employee };
      try {
        const assigned =
          await companySetupApi.assignAccess<AccessAssignmentResponse>(
            orgSlug,
            {
              email: access.email,
              roleCodes: [access.roleCode],
              provinceIds: access.provinceIds,
              jobTitle: saved.employee.jobTitle,
              employeeId: saved.employee.id,
              deliveryMethod: access.deliveryMethod,
            },
          );
        return {
          employee: saved.employee,
          emailDelivery: assigned.emailDelivery,
          smsDelivery: assigned.smsDelivery,
        };
      } catch (error) {
        return {
          employee: saved.employee,
          accessError:
            error instanceof ApiError
              ? error.message
              : label(
                  fr,
                  "Employee created, but LiteHubs access could not be assigned.",
                  "L’employé a été créé, mais l’accès LiteHubs n’a pas pu être attribué.",
                ),
        };
      }
    },
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: ["employees", orgSlug] });
      void client.invalidateQueries({
        queryKey: ["employee-recruitment-candidates", orgSlug],
      });
      void client.invalidateQueries({ queryKey: ["org-members", orgSlug] });
      void client.invalidateQueries({ queryKey: ["org-invitations", orgSlug] });
      setSelectedId(result.employee.id);
      setEditor(null);
      if (result.accessError) {
        setAccessNotice({ tone: "warning", text: result.accessError });
      } else if (result.emailDelivery?.sent || result.smsDelivery?.sent) {
        const sentByEmail = Boolean(result.emailDelivery?.sent);
        const sentBySms = Boolean(result.smsDelivery?.sent);
        setAccessNotice({
          tone: "good",
          text: label(
            fr,
            sentByEmail && sentBySms
              ? "Employee created and secure LiteHubs access sent by email and SMS."
              : sentBySms
                ? "Employee created and secure LiteHubs access SMS sent."
                : "Employee created and secure LiteHubs access email sent.",
            sentByEmail && sentBySms
              ? "Employé créé et accès LiteHubs sécurisé envoyé par e-mail et SMS."
              : sentBySms
                ? "Employé créé et SMS sécurisé d’accès LiteHubs envoyé."
                : "Employé créé et e-mail sécurisé d’accès LiteHubs envoyé.",
          ),
        });
      } else if (result.emailDelivery || result.smsDelivery) {
        setAccessNotice({
          tone: "warning",
          text: label(
            fr,
            "Employee created and access assigned, but the selected activation message was not sent. Check the email or SMS configuration.",
            "Employé créé et accès attribué, mais le message d’activation choisi n’a pas été envoyé. Vérifiez la configuration e-mail ou SMS.",
          ),
        });
      }
    },
  });

  const rows = employees.data ?? [];
  const selected =
    rows.find((employee) => employee.id === selectedId) ?? rows[0] ?? null;
  const detailsEmployee =
    rows.find((employee) => employee.id === detailsEmployeeId) ?? null;
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return rows.filter((employee) => {
      const matchesSearch =
        !query ||
        [
          employee.employeeNumber,
          employee.fullName,
          employee.jobTitle,
          employee.department?.name,
          employee.site?.name,
          employee.province?.name,
          employee.member?.email,
        ]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase()
          .includes(query);
      return (
        matchesSearch &&
        (status === "all" || employee.employment.status === status) &&
        (province === "all" || employee.province?.id === province) &&
        (site === "all" || employee.site?.id === site)
      );
    });
  }, [province, rows, search, site, status]);

  if (!canRead)
    return <NoAccessState what={label(fr, "employees", "les employés")} />;
  if (employees.isPending)
    return (
      <main className="mx-auto w-full max-w-[110rem] p-4 sm:p-6 lg:p-8">
        <SkeletonCard rows={8} />
      </main>
    );
  if (employees.isError)
    return (
      <main className="mx-auto w-full max-w-[110rem] p-4 sm:p-6 lg:p-8">
        <ErrorState
          description={employeeError(employees.error)}
          onRetry={() => void employees.refetch()}
        />
      </main>
    );

  const active = rows.filter(
    (employee) => employee.employment.status === "active",
  ).length;
  const linked = rows.filter((employee) => employee.member?.memberId).length;
  const unassigned = rows.filter((employee) => !employee.site?.id).length;
  const pendingInvitationsByEmployeeId = new Map(
    (accessInvitations.data ?? [])
      .filter(
        (invitation) =>
          invitation.employeeId &&
          !invitation.acceptedAt &&
          !invitation.revokedAt &&
          new Date(invitation.expiresAt).getTime() >= Date.now(),
      )
      .map((invitation) => [invitation.employeeId!, invitation]),
  );
  const awaitingAccess = rows.filter((employee) =>
    pendingInvitationsByEmployeeId.has(employee.id),
  ).length;

  return (
    <main className="mx-auto w-full max-w-[110rem] space-y-6 p-4 sm:p-6 lg:p-8">
      {/* Same story as the profile aside: this stacked a hardcoded blue, a
          hardcoded teal and two near-whites, so it rendered only in light mode
          and `dark:bg-surface-1` discarded it wholesale in dark. One token
          gradient adapts to both. */}
      <header className="relative overflow-hidden rounded-3xl border border-border bg-surface-1 bg-linear-to-br from-brand/12 to-transparent px-5 py-7 text-ink shadow-md sm:px-7 sm:py-8">
        <div className="relative max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-brand">
            {label(fr, "People operations", "Gestion des équipes")}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            {label(fr, "Employees", "Employés")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-secondary">
            {label(
              fr,
              "Every employee has a five-digit number and a LiteHubs account for their personal schedule, tasks, attendance and permitted documents.",
              "Chaque employé a un numéro à cinq chiffres et un compte LiteHubs pour consulter son horaire, ses tâches, sa présence et ses documents autorisés.",
            )}
          </p>
        </div>
        {canAddEmployees ? (
          <Button
            className="relative mt-5 shadow-sm"
            onClick={() => setEditor({})}
          >
            <UserPlus />
            {label(fr, "Add employee", "Ajouter un employé")}
          </Button>
        ) : null}
      </header>
      {accessNotice ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            accessNotice.tone === "good"
              ? "border-good/30 bg-good/10 text-good-ink"
              : "border-warning/30 bg-warning/10 text-warning-ink"
          }`}
          role={accessNotice.tone === "good" ? "status" : "alert"}
        >
          <div className="flex items-start justify-between gap-3">
            <p>{accessNotice.text}</p>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => setAccessNotice(null)}
              aria-label={label(fr, "Dismiss", "Fermer")}
            >
              <X />
            </Button>
          </div>
        </div>
      ) : null}
      {!isOwner(user) && canCreate ? (
        <section className="rounded-xl border border-brand/20 bg-brand/5 px-4 py-3 text-sm text-ink-secondary">
          <p className="font-medium text-ink">
            {fr
              ? "Autorisation de création d’employés"
              : "Employee-creation authorisation"}
          </p>
          {creationAllowances.isPending ? (
            <p className="mt-1 text-xs">
              {fr
                ? "Vérification de l’autorisation du propriétaire…"
                : "Checking the Owner’s authorisation…"}
            </p>
          ) : availableCreationAllowances.length ? (
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {availableCreationAllowances.map((entry) => (
                <Badge key={entry.id} variant="outline" icon={false}>
                  {entry.province.name} · {entry.remainingEmployees}{" "}
                  {fr ? "restant(s)" : "remaining"}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-xs">
              {fr
                ? "Le propriétaire n’a autorisé aucune fiche employé supplémentaire dans vos provinces."
                : "The Owner has not authorised any more employee profiles for your provinces."}
            </p>
          )}
        </section>
      ) : null}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric
          icon={Users}
          title={label(fr, "People on record", "Personnes enregistrées")}
          value={rows.length}
          text={label(fr, "Employee profiles", "Fiches employés")}
        />
        <Metric
          icon={BadgeCheck}
          title={label(fr, "Active", "Actifs")}
          value={active}
          text={label(fr, "Ready for work", "Prêts pour le travail")}
          tone="good"
        />
        <Metric
          icon={ShieldCheck}
          title={label(fr, "Linked accounts", "Comptes liés")}
          value={linked}
          text={label(fr, "Can use LiteHubs", "Peuvent utiliser LiteHubs")}
          tone="brand"
        />
        <Metric
          icon={Mail}
          title={label(fr, "Activation pending", "Activations en attente")}
          value={awaitingAccess}
          text={label(fr, "Invitation sent", "Invitation envoyée")}
          tone={awaitingAccess ? "warning" : "neutral"}
        />
        <Metric
          icon={MapPin}
          title={label(fr, "Location to confirm", "Lieu à confirmer")}
          value={unassigned}
          text={label(fr, "No site assigned", "Sans site affecté")}
          tone={unassigned ? "warning" : "neutral"}
        />
      </section>
      <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(24rem,1fr)] 2xl:grid-cols-[minmax(0,1.1fr)_minmax(30rem,1fr)]">
        <section className="overflow-hidden rounded-2xl border border-border bg-surface-1 shadow-sm">
          <div className="border-b border-border bg-linear-to-br from-brand/8 to-transparent p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  {label(fr, "Employee directory", "Répertoire des employés")}
                </h2>
                <p className="mt-1 text-xs leading-5 text-ink-secondary">
                  {label(
                    fr,
                    "Select a person to review their HR record or update their assignment.",
                    "Sélectionnez une personne pour consulter sa fiche RH ou modifier son affectation.",
                  )}
                </p>
              </div>
              <Badge variant="outline" icon={false}>
                {filtered.length} / {rows.length}
              </Badge>
            </div>
            <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_10rem_11rem_11rem]">
              <label className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
                <Input
                  className="pl-9"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={label(
                    fr,
                    "Search by name, number, job or location",
                    "Rechercher par nom, numéro, poste ou lieu",
                  )}
                />
              </label>
              <select
                className={selectClass}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="all">
                  {label(fr, "All statuses", "Tous les statuts")}
                </option>
                {[
                  "active",
                  "probation",
                  "on_leave",
                  "suspended",
                  "terminated",
                ].map((value) => (
                  <option key={value} value={value}>
                    {pretty(value)}
                  </option>
                ))}
              </select>
              <select
                className={selectClass}
                value={province}
                onChange={(event) => {
                  setProvince(event.target.value);
                  setSite("all");
                }}
              >
                <option value="all">
                  {label(fr, "All provinces", "Toutes les provinces")}
                </option>
                {(provinces.data ?? uniqueProvinces(rows))
                  .filter((entry) => entry.name)
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
              </select>
              <select
                className={selectClass}
                value={site}
                onChange={(event) => setSite(event.target.value)}
              >
                <option value="all">
                  {label(fr, "All sites", "Tous les sites")}
                </option>
                {(sites.data ?? uniqueSites(rows))
                  .filter(
                    (entry) =>
                      entry.name &&
                      (province === "all" || entry.province.id === province),
                  )
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          {!filtered.length ? (
            <EmptyState
              title={label(
                fr,
                "No employee matches this view",
                "Aucun employé ne correspond à cette vue",
              )}
              description={
                rows.length
                  ? label(
                      fr,
                      "Change the filters or search terms.",
                      "Modifiez les filtres ou les termes de recherche.",
                    )
                  : label(
                      fr,
                      "Create the first employee profile to begin assigning work and attendance.",
                      "Créez la première fiche employé pour commencer les affectations et la présence.",
                    )
              }
              icon={Users}
            />
          ) : (
            <div className="grid gap-3 bg-linear-to-br from-brand/5 to-transparent p-3">
              {filtered.map((employee) => (
                <button
                  key={employee.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(employee.id);
                    setDetailsEmployeeId(employee.id);
                  }}
                  className={`group flex w-full flex-wrap items-center gap-3 rounded-xl border bg-surface-1 px-4 py-4 text-left shadow-sm transition-all duration-200 sm:px-5 ${selected?.id === employee.id ? "border-brand/50 bg-brand/5 shadow-md shadow-brand/10" : "border-border hover:-translate-y-px hover:border-brand/30 hover:shadow-md"}`}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand/15 bg-brand/10 text-sm font-bold text-brand">
                    {employee.employeeNumber.slice(-2)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-ink">
                        {employee.fullName}
                      </span>
                      <Badge
                        variant={statusVariant(employee.employment.status)}
                      >
                        {pretty(employee.employment.status)}
                      </Badge>
                      {employee.member?.memberId ? (
                        <Badge variant="good" icon={false}>
                          {label(fr, "Compte actif", "Active account")}
                        </Badge>
                      ) : pendingInvitationsByEmployeeId.has(employee.id) ? (
                        <Badge variant="warning" icon={false}>
                          {label(fr, "Invitation sent", "Invitation envoyée")}
                        </Badge>
                      ) : (
                        <Badge variant="serious" icon={false}>
                          {label(fr, "Accès à créer", "Access to create")}
                        </Badge>
                      )}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-ink-secondary">
                      <span className="font-medium text-brand">
                        #{employee.employeeNumber}
                      </span>
                      {employee.loginId ? (
                        <span title={label(fr, "LiteHubs app sign-in ID", "ID de connexion à l’app LiteHubs")}>
                          · {label(fr, "App ID", "ID app")} {employee.loginId}
                        </span>
                      ) : null}
                      <span>{employee.jobTitle}</span>
                      {employee.site?.name ? (
                        <span>· {employee.site.name}</span>
                      ) : null}
                      {employee.department?.name ? (
                        <span>· {employee.department.name}</span>
                      ) : null}
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-ink-muted transition-colors group-hover:text-brand" />
                </button>
              ))}
            </div>
          )}
        </section>

        <EmployeeProfile
          employee={selected}
          orgSlug={orgSlug}
          fr={fr}
          canUpdate={canUpdate}
          canDossier={
            isOwner(user) || Boolean(user?.roles.includes("hr_officer"))
          }
          canUploadDossier={
            isOwner(user) && can(user, "documents.create", "employees.update")
          }
          canPerformance={can(user, "performance.read")}
          canContracts={can(user, "contracts.read")}
          onEdit={() => selected && setEditor({ employee: selected })}
          canInviteAccess={canInviteAccess}
          invitation={
            selected
              ? (pendingInvitationsByEmployeeId.get(selected.id) ?? null)
              : null
          }
          onOpenDetails={() => selected && setDetailsEmployeeId(selected.id)}
          onInvite={() => selected && setAccessInvite({ employee: selected })}
          onResendAccess={() =>
            selected &&
            setAccessInvite({
              employee: selected,
              invitation: pendingInvitationsByEmployeeId.get(selected.id) ?? null,
            })
          }
        />
      </section>
      {detailsEmployee ? (
        <EmployeeDetailDialog
          employee={detailsEmployee}
          orgSlug={orgSlug}
          fr={fr}
          canUpdate={canUpdate}
          canDossier={
            isOwner(user) || Boolean(user?.roles.includes("hr_officer"))
          }
          canUploadDossier={
            isOwner(user) && can(user, "documents.create", "employees.update")
          }
          canPerformance={can(user, "performance.read")}
          canContracts={can(user, "contracts.read")}
          canInviteAccess={canInviteAccess}
          invitation={
            pendingInvitationsByEmployeeId.get(detailsEmployee.id) ?? null
          }
          onClose={() => setDetailsEmployeeId(null)}
          onEdit={() => {
            // Close the full record first: the edit form opens in its place.
            setEditor({ employee: detailsEmployee });
            setDetailsEmployeeId(null);
          }}
          onInvite={() => setAccessInvite({ employee: detailsEmployee })}
          onResendAccess={() =>
            setAccessInvite({
              employee: detailsEmployee,
              invitation: pendingInvitationsByEmployeeId.get(detailsEmployee.id) ?? null,
            })
          }
        />
      ) : null}
      <section className="rounded-2xl border border-border bg-surface-1 p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
            <CircleUserRound className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-ink">
              {label(
                fr,
                "Employee profile and LiteHubs access are separate",
                "La fiche employé et l’accès LiteHubs sont séparés",
              )}
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-secondary">
              {label(
                fr,
                "Every employee needs a LiteHubs account. Creation sends a secure invitation and the employee chooses their password. The employee number identifies the worker; roles control permissions and the dashboard.",
                "Chaque employé a besoin d’un compte LiteHubs. La création envoie une invitation sécurisée et l’employé choisit son mot de passe. Le numéro d’employé identifie le travailleur ; les rôles contrôlent les permissions et le tableau de bord.",
              )}
            </p>
          </div>
        </div>
      </section>
      {editor ? (
        <EmployeeDialog
          employee={editor.employee}
          orgSlug={orgSlug}
          fr={fr}
          provinces={provinces.data ?? []}
          sites={sites.data ?? []}
          departments={departments.data ?? []}
          recruitmentCandidates={recruitmentCandidates.data ?? []}
          members={members.data ?? []}
          linkedMemberIds={rows.flatMap((entry) =>
            entry.member?.memberId ? [entry.member.memberId] : [],
          )}
          membersAvailable={can(user, "members.read")}
          canInviteAccess={canInviteAccess}
          canManageLoginEmail={isOwner(user)}
          pendingInvitation={
            editor.employee
              ? (pendingInvitationsByEmployeeId.get(editor.employee.id) ?? null)
              : null
          }
          onResendInvitation={(target, invitation) => {
            setEditor(null);
            setAccessInvite({ employee: target, invitation });
          }}
          accessRoles={invitationRoles.data ?? []}
          creationProvinceIds={
            isOwner(user)
              ? undefined
              : availableCreationAllowances.map((entry) => entry.province.id)
          }
          busy={save.isPending}
          error={save.error}
          onClose={() => setEditor(null)}
          onSubmit={(submission) =>
            save.mutate({
              id: editor.employee?.id,
              body: submission.body,
              access: submission.access,
            })
          }
        />
      ) : null}
      {accessInvite ? (
        <AccessAssignmentDialog
          key={`${accessInvite.employee.id}:${accessInvite.invitation?.invitationId ?? "new"}`}
          employee={accessInvite.employee}
          invitation={accessInvite.invitation ?? null}
          orgSlug={orgSlug}
          fr={fr}
          roles={invitationRoles.data ?? []}
          provinces={provinces.data ?? []}
          onClose={() => setAccessInvite(null)}
        />
      ) : null}{" "}
    </main>
  );
}

type AccessAssignmentResponse = {
  invitation: { invitationId: string; email: string };
  deliveryMethod?: AccessDeliveryMethod;
  emailDelivery?: { sent: boolean; reason?: string | null };
  smsDelivery?: { sent: boolean; reason?: string | null };
};

/** The recipient activates owner-assigned access through one-time links.
 * The account still signs in with email; passwords are never sent in either channel. */
function AccessAssignmentDialog({
  employee,
  invitation,
  orgSlug,
  fr,
  roles,
  provinces,
  onClose,
}: {
  employee: Employee;
  invitation: Invitation | null;
  orgSlug: string;
  fr: boolean;
  roles: OrganizationRole[];
  provinces: Province[];
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [provinceIds, setProvinceIds] = useState<string[]>(
    employee.province?.id ? [employee.province.id] : [],
  );
  const hasPhone = Boolean(employee.contact.phone?.trim());
  const [deliveryMethod, setDeliveryMethod] = useState<AccessDeliveryMethod>(
    invitation && hasPhone ? "sms" : hasPhone ? "both" : "email",
  );
  const isResend = Boolean(invitation);
  const [result, setResult] = useState<{
    emailSent: boolean;
    smsSent: boolean;
  } | null>(null);
  const allowedRoles = roles.filter((role) => role.code !== "owner");
  const invite = useMutation({
    mutationFn: (body: {
      email: string;
      roleCodes: string[];
      provinceIds: string[];
      jobTitle: string;
      employeeId: string;
      deliveryMethod: AccessDeliveryMethod;
    }) =>
      invitation
        ? companySetupApi.resendAccessAssignment<AccessAssignmentResponse>(
            orgSlug,
            invitation.invitationId,
            { deliveryMethod: body.deliveryMethod },
          )
        : companySetupApi.assignAccess<AccessAssignmentResponse>(orgSlug, body),
    onSuccess: (response) => {
      setResult({
        emailSent: Boolean(response.emailDelivery?.sent),
        smsSent: Boolean(response.smsDelivery?.sent),
      });
      void client.invalidateQueries({ queryKey: ["org-invitations", orgSlug] });
      void client.invalidateQueries({ queryKey: ["employees", orgSlug] });
    },
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (invitation) {
      invite.mutate({
        email: invitation.email,
        roleCodes: [],
        provinceIds: [],
        jobTitle: employee.jobTitle,
        employeeId: employee.id,
        deliveryMethod,
      });
      return;
    }
    const data = new FormData(event.currentTarget);
    invite.mutate({
      email: String(data.get("email") ?? "")
        .trim()
        .toLowerCase(),
      roleCodes: [String(data.get("roleCode") ?? "")].filter(Boolean),
      provinceIds,
      jobTitle: employee.jobTitle,
      employeeId: employee.id,
      deliveryMethod,
    });
  };
  const toggleProvince = (id: string) =>
    setProvinceIds((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  const error = employeeError(invite.error);

  return (
    <div
      className="fixed inset-0 z-[60] overflow-y-auto bg-ink/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={label(
        fr,
        isResend ? "Resend LiteHubs access" : "Assign LiteHubs access",
        isResend ? "Renvoyer l’accès LiteHubs" : "Affecter un accès LiteHubs",
      )}
    >
      <section className="mx-auto my-10 w-full max-w-xl rounded-2xl border border-border bg-surface-1 p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-brand">
              {label(fr, "Secure sign-in", "Connexion sécurisée")}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-ink">
              {label(
                fr,
                isResend ? "Resend LiteHubs access" : "Assign LiteHubs access",
                isResend ? "Renvoyer l’accès LiteHubs" : "Affecter un accès LiteHubs",
              )}
            </h2>
            <p className="mt-2 text-sm leading-6 text-ink-secondary">
              {label(
                fr,
                isResend
                  ? `Send ${employee.fullName} a new secure activation link. The former link is cancelled for security. They choose their own password; LiteHubs never sends a password.`
                  : `Assign LiteHubs access to ${employee.fullName}. Choose email, SMS or both for the secure activation link. They choose their own password; LiteHubs never sends a password.`,
                isResend
                  ? `Envoyez à ${employee.fullName} un nouveau lien sécurisé d’activation. L’ancien lien est annulé pour la sécurité. La personne définit son propre mot de passe ; LiteHubs n’envoie jamais de mot de passe.`
                  : `Affectez l’accès LiteHubs à ${employee.fullName}. Choisissez e-mail, SMS ou les deux pour le lien sécurisé d’activation. La personne définit son propre mot de passe ; LiteHubs n’envoie jamais de mot de passe.`,
              )}
            </p>
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={onClose}
            aria-label={label(fr, "Close", "Fermer")}
          >
            <X />
          </Button>
        </div>
        {result && (result.emailSent || result.smsSent) ? (
          <div
            className="mt-5 rounded-xl border border-good/30 bg-good/10 p-3 text-sm text-good-ink"
            role="status"
          >
            {label(
              fr,
              isResend && result.emailSent && result.smsSent
                ? "A new secure activation link was sent by email and SMS. The previous link no longer works."
                : isResend && result.smsSent
                  ? "A new secure activation link was sent by SMS. The previous link no longer works."
                  : isResend
                    ? "A new secure activation email was sent. The previous link no longer works."
                : result.emailSent && result.smsSent
                ? "The secure activation link was sent by email and SMS. Once activated, LiteHubs automatically links the account to this employee profile."
                : result.smsSent
                  ? "The secure activation link was sent by SMS. Once activated, LiteHubs automatically links the account to this employee profile."
                  : "The secure activation email was sent. Once activated, LiteHubs automatically links the account to this employee profile.",
              isResend && result.emailSent && result.smsSent
                ? "Un nouveau lien sécurisé d’activation a été envoyé par e-mail et SMS. L’ancien lien ne fonctionne plus."
                : isResend && result.smsSent
                  ? "Un nouveau lien sécurisé d’activation a été envoyé par SMS. L’ancien lien ne fonctionne plus."
                  : isResend
                    ? "Un nouvel e-mail sécurisé d’activation a été envoyé. L’ancien lien ne fonctionne plus."
                : result.emailSent && result.smsSent
                ? "Le lien sécurisé d’activation a été envoyé par e-mail et SMS. Une fois activé, LiteHubs lie automatiquement le compte à cette fiche employé."
                : result.smsSent
                  ? "Le lien sécurisé d’activation a été envoyé par SMS. Une fois activé, LiteHubs lie automatiquement le compte à cette fiche employé."
                  : "L’e-mail sécurisé d’activation a été envoyé. Une fois activé, LiteHubs lie automatiquement le compte à cette fiche employé.",
            )}
          </div>
        ) : null}
        {result && !result.emailSent && !result.smsSent ? (
          <div
            className="mt-5 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning-ink"
            role="alert"
          >
            {label(
              fr,
              "The access assignment was created, but the selected activation message was not sent. Check the email or SMS configuration before assigning another address.",
              "L’affectation d’accès a été créée, mais le message d’activation choisi n’a pas été envoyé. Vérifiez la configuration e-mail ou SMS avant d’affecter une autre adresse.",
            )}
          </div>
        ) : null}
        {!result ? (
          <form className="mt-5 space-y-4" onSubmit={submit}>
            {!isResend ? <Field
              label={label(fr, "Work email", "E-mail professionnel")}
              htmlFor="employee-access-email"
              required
              error={employeeError(invite.error, "email")}
            >
              <Input
                id="employee-access-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                autoFocus
                invalid={Boolean(employeeError(invite.error, "email"))}
              />
            </Field> : <div className="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm text-ink-secondary">
              {label(fr, "Sign-in email", "E-mail de connexion")} · <strong className="text-ink">{invitation?.email}</strong>
            </div>}
            <fieldset>
              <legend className="text-sm font-medium text-ink">
                {label(
                  fr,
                  "Send activation link by",
                  "Envoyer le lien d’activation par",
                )}
              </legend>
              <p className="mt-1 text-xs leading-5 text-ink-secondary">
                {label(
                  fr,
                  "The email remains the sign-in address. SMS sends only the secure link, never a password.",
                  "L’e-mail reste l’identifiant de connexion. Le SMS envoie seulement le lien sécurisé, jamais un mot de passe.",
                )}
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {(
                  [
                    ["email", "Email", "E-mail"],
                    ["sms", "SMS", "SMS"],
                    ["both", "Email and SMS", "E-mail et SMS"],
                  ] as const
                ).map(([value, english, french]) => {
                  const needsPhone = value !== "email";
                  const disabled = needsPhone && !hasPhone;
                  return (
                    <label
                      key={value}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm transition-colors ${
                        deliveryMethod === value
                          ? "border-brand bg-brand/10 text-ink"
                          : "border-border bg-surface-2 text-ink-secondary"
                      } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
                    >
                      <input
                        type="radio"
                        name="deliveryMethod"
                        value={value}
                        checked={deliveryMethod === value}
                        disabled={disabled}
                        onChange={() => setDeliveryMethod(value)}
                        className="size-4 accent-[var(--brand)]"
                      />
                      {needsPhone ? (
                        <Phone className="size-4" />
                      ) : (
                        <Mail className="size-4" />
                      )}
                      <span>{label(fr, english, french)}</span>
                    </label>
                  );
                })}
              </div>
              {!hasPhone ? (
                <p className="mt-2 text-xs text-warning-ink">
                  {label(
                    fr,
                    "Add the employee’s mobile number first to enable SMS delivery.",
                    "Ajoutez d’abord le numéro mobile de l’employé pour activer l’envoi par SMS.",
                  )}
                </p>
              ) : null}
            </fieldset>
            {!isResend ? <Field
              label={label(fr, "LiteHubs role", "Rôle LiteHubs")}
              htmlFor="employee-access-role"
              required
              hint={label(
                fr,
                "The selected role controls permissions after sign-in.",
                "Le rôle choisi contrôle les permissions après la connexion.",
              )}
            >
              <select
                id="employee-access-role"
                name="roleCode"
                className={selectClass}
                defaultValue=""
                required
                disabled={!allowedRoles.length}
              >
                <option value="">
                  {label(fr, "Select a role", "Sélectionnez un rôle")}
                </option>
                {allowedRoles.map((role) => (
                  <option key={role.id} value={role.code}>
                    {role.name}
                  </option>
                ))}
              </select>
            </Field> : null}
            {!isResend ? <fieldset>
              <legend className="text-xs font-medium text-ink-secondary">
                {label(fr, "Province access", "Accès aux provinces")}
              </legend>
              <p className="mt-1 text-xs leading-5 text-ink-muted">
                {label(
                  fr,
                  "The employee’s province is preselected. Add the provinces this person is allowed to see.",
                  "La province de l’employé est présélectionnée. Ajoutez les provinces que cette personne peut consulter.",
                )}
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                {provinces
                  .filter((province) => province.isActive !== false)
                  .map((province) => (
                    <label
                      key={province.id}
                      className="flex items-center gap-2 text-sm text-ink"
                    >
                      <input
                        type="checkbox"
                        checked={provinceIds.includes(province.id)}
                        onChange={() => toggleProvince(province.id)}
                        className="size-4 accent-[var(--brand)]"
                      />
                      {province.name}
                    </label>
                  ))}
              </div>
            </fieldset> : null}
            {error ? (
              <p className="text-sm text-critical" role="alert">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
              <Button type="button" variant="secondary" onClick={onClose}>
                {label(fr, "Cancel", "Annuler")}
              </Button>
              <Button
                type="submit"
                loading={invite.isPending}
                disabled={!isResend && !allowedRoles.length}
              >
                {deliveryMethod === "sms" ? <Phone /> : <Mail />}
                {label(
                  fr,
                  isResend ? "Send new secure link" : "Assign and send access",
                  isResend ? "Envoyer le nouveau lien sécurisé" : "Affecter et envoyer l’accès",
                )}
              </Button>
            </div>
          </form>
        ) : (
          <div className="mt-5 flex justify-end">
            <Button onClick={onClose}>{label(fr, "Done", "Terminé")}</Button>
          </div>
        )}
      </section>
    </div>
  );
}
function Metric({
  icon: Icon,
  title,
  value,
  text,
  tone = "neutral",
}: {
  icon: typeof Users;
  title: string;
  value: number;
  text: string;
  tone?: "neutral" | "good" | "brand" | "warning";
}) {
  const colors = {
    neutral: "bg-slate-500/10 text-slate-700 dark:text-slate-300",
    good: "bg-good/10 text-good-ink",
    brand: "bg-brand/10 text-brand",
    warning: "bg-warning/15 text-warning-ink",
  };
  const surface = {
    neutral:
      "border-slate-300/80 from-slate-500/8 via-transparent to-transparent",
    good: "border-good/30 from-good/12 via-transparent to-transparent",
    brand: "border-brand/30 from-brand/12 via-transparent to-transparent",
    warning: "border-warning/35 from-warning/15 via-transparent to-transparent",
  };
  return (
    <article
      className={`group relative overflow-hidden rounded-2xl border bg-gradient-to-br p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${surface[tone]}`}
    >
      <span
        className="absolute right-4 top-4 size-9 rounded-full border border-current/10 bg-current/[.035]"
        aria-hidden
      />
      <div className="relative">
        <div
          className={`grid size-10 place-items-center rounded-xl border border-current/10 ${colors[tone]}`}
        >
          <Icon className="size-4" />
        </div>
        <p className="mt-4 text-xs font-semibold text-ink-secondary">{title}</p>
        <p className="mt-1 text-2xl font-semibold tracking-[-.03em] text-ink">
          {value}
        </p>
        <p className="mt-2 border-t border-border pt-2 text-xs text-ink-muted">
          {text}
        </p>
      </div>
    </article>
  );
}
function EmployeeProfile({
  employee,
  orgSlug,
  fr,
  canUpdate,
  canDossier,
  canUploadDossier,
  canPerformance,
  canContracts,
  canInviteAccess,
  invitation,
  onOpenDetails,
  onInvite,
  onResendAccess,
  onEdit,
}: {
  employee: Employee | null;
  orgSlug: string;
  fr: boolean;
  canUpdate: boolean;
  canDossier: boolean;
  canUploadDossier: boolean;
  canPerformance: boolean;
  canContracts: boolean;
  canInviteAccess: boolean;
  invitation: Invitation | null;
  onOpenDetails?: () => void;
  onInvite: () => void;
  onResendAccess: () => void;
  onEdit: () => void;
}) {
  const currentUser = useSessionUser();
  const canDownloadDossier = isOwner(currentUser);
  const [dossierUpload, setDossierUpload] = useState(false);
  const automaticPerformance = useQuery({
    queryKey: ["employee-automatic-performance", orgSlug, employee?.id],
    queryFn: () =>
      get<{ employees: EmployeePerformance[] }>(
        orgUrl(orgSlug, `performance-analytics?employeeId=${employee!.id}`),
      ).then((data) => data.employees[0] ?? null),
    enabled: Boolean(employee) && canPerformance,
  });
  const employmentContracts = useQuery({
    queryKey: ["employee-employment-contracts", orgSlug, employee?.id],
    queryFn: () =>
      get<{ contracts: EmploymentContract[] }>(
        orgUrl(
          orgSlug,
          `contracts?contractType=employment&employeeId=${employee!.id}`,
        ),
      ).then((data) => data.contracts),
    enabled: Boolean(employee) && canContracts,
  });
  const dossier = useQuery({
    queryKey: ["employee-dossier", orgSlug, employee?.id],
    queryFn: () =>
      get<{ documents: EmployeeDossierDocument[] }>(
        orgUrl(orgSlug, `employees/${employee!.id}/dossier`),
      ).then((data) => data.documents),
    enabled: Boolean(employee) && canDossier,
  });
  if (!employee)
    return (
      <section className="rounded-2xl border border-border bg-surface-1 p-5 shadow-sm">
        <EmptyState
          title={label(fr, "No employee selected", "Aucun employé sélectionné")}
          description={label(
            fr,
            "Select a person from the directory to see their details.",
            "Sélectionnez une personne dans le répertoire pour consulter ses détails.",
          )}
          icon={CircleUserRound}
        />
      </section>
    );
  const pair = (icon: ReactNode, name: string, value?: string | null) => (
    <div className="flex gap-2 rounded-xl border border-border bg-surface-2 p-3 text-sm transition-colors hover:border-brand/20">
      <span className="mt-0.5 text-ink-muted">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-ink-muted">{name}</p>
        <p className="mt-0.5 break-words font-medium text-ink">
          {value || "—"}
        </p>
      </div>
    </div>
  );
  const residentialAddress = [
    employee.address?.line1,
    employee.address?.line2,
    employee.address?.city,
    employee.address?.region,
    employee.address?.postalCode,
    employee.address?.country,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <aside className="h-fit overflow-hidden rounded-2xl border border-border bg-surface-1 shadow-sm">
      {/* One brand-derived wash instead of three stacked gradients. The old
          stack hardcoded a blue, a teal and two near-whites, so it only worked
          in light mode -- which is why it carried a `dark:bg-surface-1` that
          threw the whole effect away in dark rather than adapting it. A token
          gradient renders in both themes and needs no override. */}
      <div className="relative border-b border-border bg-linear-to-br from-brand/12 to-transparent p-5 text-ink">
        <div className="flex items-start justify-between gap-3">
          <span className="grid size-12 place-items-center rounded-2xl border border-brand/15 bg-brand text-lg font-semibold text-brand-ink shadow-sm">
            {employee.fullName
              .split(/\s+/)
              .slice(0, 2)
              .map((word) => word[0])
              .join("")
              .toUpperCase()}
          </span>
          <Badge
            variant={statusVariant(employee.employment.status)}
            className="shadow-sm"
          >
            {pretty(employee.employment.status)}
          </Badge>
        </div>
        <h2 className="mt-4 text-xl font-semibold tracking-tight">
          {employee.fullName}
        </h2>
        <p className="mt-1 text-sm text-brand">{employee.jobTitle}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold tracking-wide text-brand">
            #{employee.employeeNumber}
          </p>
          {employee.loginId ? (
            <p className="rounded-full border border-brand/30 bg-brand/10 px-2.5 py-0.5 text-xs font-semibold tracking-[.2em] text-brand"
              title={label(fr, "Personal ID to sign in to the LiteHubs app", "ID personnel pour se connecter à l’app LiteHubs")}>
              {label(fr, "App ID", "ID app")} {employee.loginId}
            </p>
          ) : null}
          <Badge
            variant={
              employee.member?.memberId
                ? "good"
                : invitation
                  ? "info"
                  : "outline"
            }
          >
            {employee.member?.memberId
              ? label(fr, "LiteHubs access active", "Accès LiteHubs actif")
              : invitation
                ? label(fr, "Activation pending", "Activation en attente")
                : label(fr, "Access to create", "Accès à créer")}
          </Badge>
        </div>
      </div>
      <div className="space-y-4 p-5">
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(13rem,1fr))]">
          {pair(
            <BriefcaseBusiness className="size-4" />,
            label(fr, "Employment", "Emploi"),
            `${pretty(employee.positionCategory)} · ${pretty(employee.employment.type)}`,
          )}
          {pair(
            <MapPin className="size-4" />,
            label(fr, "Assignment", "Affectation"),
            [
              employee.province?.name,
              employee.site?.name,
              employee.department?.name,
            ]
              .filter(Boolean)
              .join(" · ") || null,
          )}
          {pair(
            <MapPin className="size-4" />,
            label(fr, "Residential address", "Adresse résidentielle"),
            residentialAddress || null,
          )}
          {pair(
            <CalendarDays className="size-4" />,
            label(fr, "Start date", "Date de début"),
            employee.employment.startDate
              ? new Intl.DateTimeFormat(fr ? "fr-FR" : "en", {
                  dateStyle: "medium",
                }).format(new Date(employee.employment.startDate))
              : null,
          )}
          {pair(
            <Phone className="size-4" />,
            label(fr, "Contact", "Contact"),
            employee.contact.phone,
          )}
          {pair(
            <UserCheck className="size-4" />,
            label(fr, "Emergency contact", "Contact d’urgence"),
            [
              employee.contact.emergencyContactName,
              employee.contact.emergencyContactPhone,
            ]
              .filter(Boolean)
              .join(" · ") || null,
          )}
          {pair(
            <UserCheck className="size-4" />,
            label(fr, "LiteHubs account", "Compte LiteHubs"),
            employee.member?.email ??
              (invitation
                ? label(
                    fr,
                    `Invitation sent to ${invitation.email} — awaiting activation`,
                    `Invitation envoyée à ${invitation.email} — en attente d’activation`,
                  )
                : label(
                    fr,
                    "Access to create — no sign-in account yet",
                    "Accès à créer — aucun compte de connexion pour le moment",
                  )),
          )}
        </div>
        {canContracts ? (
          <section className="overflow-hidden rounded-xl border border-brand/20 bg-brand/5">
            <div className="flex items-start justify-between gap-3 border-b border-brand/15 px-3 py-3">
              <div className="flex min-w-0 gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-brand/20 bg-surface-1 text-brand">
                  <FileText className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">
                    {label(fr, "Employment contracts", "Contrats de travail")}
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-ink-secondary">
                    {label(
                      fr,
                      "Employment contracts linked to this HR record.",
                      "Contrats de travail liés à cette fiche RH.",
                    )}
                  </p>
                </div>
              </div>
              <a
                href={`/${orgSlug}/contracts`}
                className="shrink-0 text-xs font-semibold text-brand underline-offset-4 hover:underline"
              >
                {label(fr, "Open register", "Ouvrir le registre")}
              </a>
            </div>
            <div className="space-y-2 p-3">
              {employmentContracts.isPending ? (
                <p className="text-sm text-ink-secondary">
                  {label(fr, "Loading contracts…", "Chargement des contrats…")}
                </p>
              ) : employmentContracts.isError ? (
                <p className="text-sm text-warning-ink">
                  {label(
                    fr,
                    "The contracts could not be loaded. Open the register to retry.",
                    "Les contrats n’ont pas pu être chargés. Ouvrez le registre pour réessayer.",
                  )}
                </p>
              ) : employmentContracts.data?.length ? (
                employmentContracts.data.map((contract) => (
                  <article
                    key={contract.id}
                    className="rounded-lg border border-border bg-surface-1 px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {contract.title}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-secondary">
                          {contract.reference} · {label(fr, "Starts", "Début")}{" "}
                          {new Intl.DateTimeFormat(fr ? "fr-FR" : "en", {
                            dateStyle: "medium",
                          }).format(new Date(`${contract.startsOn}T12:00:00`))}
                        </p>
                      </div>
                      <Badge
                        variant={
                          ["active", "signed"].includes(contract.status)
                            ? "good"
                            : ["rejected", "terminated", "cancelled"].includes(
                                  contract.status,
                                )
                              ? "serious"
                              : "warning"
                        }
                      >
                        {pretty(contract.status)}
                      </Badge>
                    </div>
                  </article>
                ))
              ) : (
                <p className="text-sm leading-6 text-ink-secondary">
                  {label(
                    fr,
                    "No employment contract is linked to this employee yet.",
                    "Aucun contrat de travail n’est encore lié à cet employé.",
                  )}
                </p>
              )}
            </div>
          </section>
        ) : null}
        {canDossier ? (
          <section className="overflow-hidden rounded-xl border border-brand/20 bg-brand/5">
            <div className="flex items-start justify-between gap-3 border-b border-brand/15 px-3 py-3">
              <div className="flex min-w-0 gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-brand/20 bg-surface-1 text-brand">
                  <FileText className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">
                    {label(fr, "Private employee dossier", "Dossier privé de l’employé")}
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-ink-secondary">
                    {label(
                      fr,
                      "Identity, permit, contracts, payslips and certificates remain one protected file collection.",
                      "Identité, permis, contrats, fiches de paie et certificats restent dans une seule collection protégée.",
                    )}
                  </p>
                </div>
              </div>
              {canUploadDossier ? (
                <Button size="sm" variant="secondary" onClick={() => setDossierUpload(true)}>
                  <Plus />{label(fr, "Add", "Ajouter")}
                </Button>
              ) : null}
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto p-3">
              {dossier.isPending ? (
                <p className="text-sm text-ink-secondary">{label(fr, "Loading dossier…", "Chargement du dossier…")}</p>
              ) : dossier.isError ? (
                <p className="text-sm text-warning-ink">{label(fr, "The dossier could not be loaded.", "Le dossier n’a pas pu être chargé.")}</p>
              ) : dossier.data?.length ? (
                dossier.data.map((document) => (
                  <article key={document.id} className="rounded-lg border border-border bg-surface-1 px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{document.title}</p><p className="mt-0.5 text-xs text-ink-secondary">{pretty(document.documentKind)}{document.credentialNumber ? ` · ${document.credentialNumber}` : ""}</p>{document.expiresOn ? <p className="mt-0.5 text-xs text-ink-secondary">{label(fr, "Expires", "Expire")} · {dateValue(document.expiresOn)}</p> : null}</div>
                      {canDownloadDossier ? <a href={orgApiUrl(orgSlug, `documents/${document.id}/download`)} className="shrink-0 text-xs font-semibold text-brand hover:underline">PDF</a> : null}
                    </div>
                  </article>
                ))
              ) : (
                <p className="text-sm leading-6 text-ink-secondary">{label(fr, "No private file is linked to this employee yet.", "Aucun fichier privé n’est encore lié à cet employé.")}</p>
              )}
            </div>
          </section>
        ) : null}
        {canPerformance ? (
          <div className="rounded-xl border border-brand/20 bg-brand/5 p-3">
            <div className="flex items-start gap-2">
              <Award className="mt-0.5 size-4 text-brand" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-muted">
                  {label(
                    fr,
                    "Automatic performance",
                    "Performance automatique",
                  )}
                </p>
                {automaticPerformance.isPending ? (
                  <p className="mt-1 text-sm text-ink-secondary">
                    {label(
                      fr,
                      "Calculating from attendance, reports and tasks…",
                      "Calcul depuis présence, rapports et tâches…",
                    )}
                  </p>
                ) : automaticPerformance.data ? (
                  <>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="text-lg font-semibold text-ink">
                        {automaticPerformance.data.score === null
                          ? "—"
                          : `${Math.round(automaticPerformance.data.score)}%`}
                      </p>
                      <Badge
                        variant={
                          automaticPerformance.data.level === "excellent" ||
                          automaticPerformance.data.level === "good"
                            ? "good"
                            : automaticPerformance.data.level === "medium"
                              ? "info"
                              : automaticPerformance.data.level ===
                                  "not_enough_data"
                                ? "outline"
                                : "warning"
                        }
                      >
                        {
                          {
                            excellent: label(fr, "Excellent", "Excellent"),
                            good: label(fr, "Good", "Bon"),
                            medium: label(fr, "Average", "Moyen"),
                            needs_improvement: label(
                              fr,
                              "Needs improvement",
                              "À améliorer",
                            ),
                            critical: label(fr, "Critical", "Critique"),
                            not_enough_data: label(
                              fr,
                              "Data needed",
                              "Données insuffisantes",
                            ),
                          }[automaticPerformance.data.level]
                        }
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {automaticPerformance.data.attendance.presentDays +
                        automaticPerformance.data.attendance.lateDays}
                      /{automaticPerformance.data.attendance.scheduledDays}{" "}
                      {label(fr, "days recorded", "jours enregistrés")} ·{" "}
                      {automaticPerformance.data.dailyReports.submitted}/
                      {automaticPerformance.data.dailyReports.expected}{" "}
                      {label(fr, "reports", "rapports")}
                    </p>
                    {automaticPerformance.data.issues.length ? (
                      <p className="mt-1 text-xs font-medium text-warning-ink">
                        {label(fr, "Follow-up needed", "Suivi nécessaire")}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1 text-xs text-ink-secondary">
                    {label(
                      fr,
                      "No operational record yet.",
                      "Aucune donnée opérationnelle pour le moment.",
                    )}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : null}
        {employee.notes ? (
          <div className="rounded-xl border border-border bg-surface-2 p-3">
            <p className="text-xs font-medium text-ink-muted">
              {label(fr, "Notes", "Notes")}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-ink-secondary">
              {employee.notes}
            </p>
          </div>
        ) : null}
        {!employee.member?.memberId && !invitation && canInviteAccess ? (
          <Button
            className="w-full justify-between"
            variant="outline"
            onClick={onInvite}
          >
            <Mail />
            {label(fr, "Assign LiteHubs access", "Affecter un accès LiteHubs")}
          </Button>
        ) : null}
        {!employee.member?.memberId && invitation && canInviteAccess ? (
          <Button
            className="w-full justify-between"
            variant="outline"
            onClick={onResendAccess}
          >
            <Phone />
            {label(fr, "Resend the invitation", "Renvoyer l’invitation")}
          </Button>
        ) : null}
        {onOpenDetails ? (
          <Button
            className="w-full justify-between"
            variant="outline"
            onClick={onOpenDetails}
          >
            <CircleUserRound />
            {label(fr, "Open full employee record", "Ouvrir la fiche employé complète")}
            <ChevronRight />
          </Button>
        ) : null}
        {canDossier ? (
          <HrPdfButton
            orgSlug={orgSlug}
            report="employee"
            employeeId={employee.id}
            fr={fr}
            className="w-full justify-between border-border bg-surface-2 text-ink hover:border-brand/40 hover:bg-brand/5 hover:text-brand"
          />
        ) : null}
        <div className="grid gap-2 sm:grid-cols-2">
          <PdfButton
            path={orgUrl(orgSlug, `employees/${employee.id}/file.pdf`)}
            fileName={`fiche-employe-${employee.employeeNumber}.pdf`}
            label={label(fr, "Employee sheet", "Fiche employé")}
            className="w-full"
          />
          {canDossier ? (
            <PdfButton
              path={orgUrl(orgSlug, `employees/${employee.id}/work-certificate.pdf`)}
              fileName={`attestation-de-travail-${employee.employeeNumber}.pdf`}
              label={label(fr, "Work certificate", "Attestation de travail")}
              className="w-full"
            />
          ) : null}
        </div>
        {canUpdate ? (
          <Button
            className="w-full justify-between"
            variant="secondary"
            onClick={onEdit}
          >
            <Edit3 />
            {label(fr, "Edit employee", "Modifier l’employé")}
          </Button>
        ) : null}
        <PersonMessagePanel
          kind="employee"
          orgSlug={orgSlug}
          personId={employee.id}
          personName={employee.fullName}
          fr={fr}
          editable={canUpdate}
          className="mt-1"
        />
      </div>
      {dossierUpload ? (
        <EmployeeDossierUploadDialog
          employee={employee}
          orgSlug={orgSlug}
          fr={fr}
          onClose={() => setDossierUpload(false)}
          onUploaded={() => {
            setDossierUpload(false);
            void dossier.refetch();
          }}
        />
      ) : null}
    </aside>
  );
}

function EmployeeDetailDialog({
  employee,
  orgSlug,
  fr,
  canUpdate,
  canDossier,
  canUploadDossier,
  canPerformance,
  canContracts,
  canInviteAccess,
  invitation,
  onClose,
  onEdit,
  onInvite,
  onResendAccess,
}: {
  employee: Employee;
  orgSlug: string;
  fr: boolean;
  canUpdate: boolean;
  canDossier: boolean;
  canUploadDossier: boolean;
  canPerformance: boolean;
  canContracts: boolean;
  canInviteAccess: boolean;
  invitation: Invitation | null;
  onClose: () => void;
  onEdit: () => void;
  onInvite: () => void;
  onResendAccess: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[60] overflow-y-auto bg-ink/45 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={label(fr, "Full employee record", "Fiche employé complète")}
    >
      <section className="mx-auto my-3 w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-surface-1 shadow-2xl sm:my-8">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border bg-surface-1/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-brand">
              {label(fr, "Employee record", "Dossier employé")}
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-ink">
              {employee.fullName} · #{employee.employeeNumber}
            </p>
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={onClose}
            aria-label={label(fr, "Close", "Fermer")}
          >
            <X />
          </Button>
        </header>
        <div className="p-4 sm:p-6">
          <EmployeeProfile
            employee={employee}
            orgSlug={orgSlug}
            fr={fr}
            canUpdate={canUpdate}
            canDossier={canDossier}
            canUploadDossier={canUploadDossier}
            canPerformance={canPerformance}
            canContracts={canContracts}
            canInviteAccess={canInviteAccess}
            invitation={invitation}
            onEdit={onEdit}
            onInvite={onInvite}
            onResendAccess={onResendAccess}
          />
        </div>
      </section>
    </div>
  );
}

function EmployeeDossierUploadDialog({
  employee,
  orgSlug,
  fr,
  onClose,
  onUploaded,
}: {
  employee: Employee;
  orgSlug: string;
  fr: boolean;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) {
      setError(label(fr, "Choose one file first.", "Choisissez d’abord un fichier."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const upload = new FormData();
      upload.set("file", file);
      upload.set("title", String(form.get("title") || file.name));
      upload.set("category", "employee");
      upload.set("subjectTable", "employees");
      upload.set("subjectId", employee.id);
      upload.set("isConfidential", "true");
      const expiry = String(form.get("expiresOn") || "");
      if (expiry) upload.set("expiresOn", expiry);
      const created = await api.post<{ document: { id: string } }>(
        orgUrl(orgSlug, "documents"),
        upload,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      await post(orgUrl(orgSlug, `employees/${employee.id}/dossier/documents`), {
        documentId: created.data.document.id,
        documentKind: String(form.get("documentKind")),
        credentialNumber: String(form.get("credentialNumber") || "") || null,
        issuedOn: String(form.get("issuedOn") || "") || null,
        expiresOn: expiry || null,
        notes: String(form.get("notes") || "") || null,
      });
      onUploaded();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : label(fr, "Could not add this file.", "Impossible d’ajouter ce fichier."));
    } finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-3" role="dialog" aria-modal="true"><form onSubmit={submit} className="max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface-1 p-5 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.12em] text-brand">{label(fr, "Employee dossier", "Dossier employé")}</p><h2 className="mt-1 text-lg font-semibold text-ink">{label(fr, "Add a private file", "Ajouter un fichier privé")}</h2></div><Button type="button" variant="ghost" size="icon" onClick={onClose}><X /></Button></div><p className="mt-3 text-xs leading-5 text-ink-secondary">{label(fr, "This file is linked only to this employee and marked confidential in the company library.", "Ce fichier est lié uniquement à cet employé et marqué confidentiel dans la bibliothèque de l’entreprise.")}</p><div className="mt-5 grid gap-4"><Field label={label(fr, "File", "Fichier")} required><Input name="file" type="file" required /></Field><Field label={label(fr, "Title", "Titre")} required><Input name="title" required /></Field><Field label={label(fr, "File type", "Type de fichier")} required><select name="documentKind" className={selectClass} defaultValue="identity"><option value="identity">{label(fr, "Identity", "Identité")}</option><option value="driving_licence">{label(fr, "Driving licence", "Permis de conduire")}</option><option value="contract">{label(fr, "Contract", "Contrat")}</option><option value="payroll">{label(fr, "Payslip / payroll", "Paie / fiche de paie")}</option><option value="training_certificate">{label(fr, "Training certificate", "Certificat de formation")}</option><option value="medical_clearance">{label(fr, "Medical clearance", "Aptitude médicale")}</option><option value="other">{label(fr, "Other", "Autre")}</option></select></Field><Field label={label(fr, "Credential or licence number", "Numéro de pièce ou permis")}><Input name="credentialNumber" /></Field><Field label={label(fr, "Issue date", "Date de délivrance")}><Input name="issuedOn" type="date" /></Field><Field label={label(fr, "Expiry date", "Date d’expiration")}><Input name="expiresOn" type="date" /></Field><Field label={label(fr, "Note", "Note")}><Textarea name="notes" /></Field></div>{error ? <p className="mt-3 rounded-lg bg-critical/10 px-3 py-2 text-xs text-critical">{error}</p> : null}<div className="mt-6 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>{label(fr, "Cancel", "Annuler")}</Button><Button type="submit" loading={busy}><FileText />{label(fr, "Add file", "Ajouter le fichier")}</Button></div></form></div>;
}

function EmployeeDialog({
  employee,
  orgSlug,
  fr,
  provinces,
  sites,
  departments,
  recruitmentCandidates,
  members,
  linkedMemberIds,
  membersAvailable,
  canInviteAccess,
  canManageLoginEmail,
  pendingInvitation = null,
  onResendInvitation,
  accessRoles,
  creationProvinceIds,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  employee?: Employee;
  orgSlug: string;
  fr: boolean;
  provinces: Province[];
  sites: Site[];
  departments: Department[];
  recruitmentCandidates: RecruitmentCandidate[];
  members: Member[];
  linkedMemberIds: string[];
  membersAvailable: boolean; /** Undefined means Owner; an empty list means the delegation is exhausted. */
  canInviteAccess: boolean;
  canManageLoginEmail: boolean;
  /** A sign-in invitation already sent and not yet accepted. */
  pendingInvitation?: Invitation | null;
  onResendInvitation?: (employee: Employee, invitation: Invitation) => void;
  accessRoles: OrganizationRole[];
  creationProvinceIds?: string[];
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (submission: EmployeeFormSubmission) => void;
}) {
  const restrictedCreation = !employee && creationProvinceIds !== undefined;
  const [recruitmentApplicationId, setRecruitmentApplicationId] = useState("");
  const recruitmentCandidate = recruitmentCandidates.find(
    (candidate) => candidate.applicationId === recruitmentApplicationId,
  );
  const [selectedProvince, setSelectedProvince] = useState(
    employee?.province?.id ??
      (restrictedCreation && creationProvinceIds?.length === 1
        ? creationProvinceIds[0]
        : ""),
  );
  const [selectedSite, setSelectedSite] = useState(employee?.site?.id ?? "");
  const [accessEmail, setAccessEmail] = useState("");
  const [accessDeliveryMethod, setAccessDeliveryMethod] =
    useState<AccessDeliveryMethod>("email");
  const [accessProvinceIds, setAccessProvinceIds] = useState<string[]>([]);
  const accessRolesForInvite = accessRoles.filter(
    (role) => role.code !== "owner",
  );
  const hasAccessEmail = accessEmail.trim().length > 0;
  const selectableProvinces = provinces.filter(
    (province) =>
      province.isActive !== false &&
      (!restrictedCreation || creationProvinceIds?.includes(province.id)),
  );
  const filteredSites = sites.filter(
    (entry) =>
      entry.isActive !== false &&
      (!selectedProvince || entry.province.id === selectedProvince),
  );
  const filteredDepartments = departments.filter(
    (entry) =>
      entry.isActive !== false &&
      (!selectedSite || !entry.site?.id || entry.site.id === selectedSite),
  );
  const errorMessage = employeeError(error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const lastName = String(form.get("lastName") ?? "").trim();
    const postName = String(form.get("postName") ?? "").trim();
    const firstName = String(form.get("firstName") ?? "").trim();
    const body: Record<string, unknown> = {
      // The API keeps this composed name for search and existing HR reports,
      // while preserving each official identity part separately.
      fullName:
        [lastName, postName, firstName].filter(Boolean).join(" ") ||
        employee?.fullName ||
        "",
      jobTitle: String(form.get("jobTitle") ?? "").trim(),
      employmentStatus: String(form.get("employmentStatus") ?? "active"),
      employmentType: String(form.get("employmentType") ?? "permanent"),
    };
    if (!employee && recruitmentApplicationId) {
      body.careerApplicationId = recruitmentApplicationId;
    }
    for (const [key, value, current] of [
      ["lastName", lastName, employee?.identity?.lastName],
      ["postName", postName, employee?.identity?.postName],
      ["firstName", firstName, employee?.identity?.firstName],
    ] as const) {
      if (value) body[key] = value;
      else if (employee && current) body[key] = null;
    }
    // Create accepts omitted optional values; edit accepts null to intentionally
    // clear a stored value. Sending an empty string or null during creation
    // would fail the API's UUID/date validation.
    for (const key of [
      "memberId",
      "provinceId",
      "siteId",
      "departmentId",
      "dateOfBirth",
      "placeOfBirth",
      "identityDocumentNumber",
      "socialSecurityNumber",
      "startDate",
      "phone",
      "addressLine1",
      "addressLine2",
      "addressCity",
      "addressRegion",
      "addressPostalCode",
      "addressCountry",
      "emergencyContactName",
      "emergencyContactPhone",
      "notes",
    ]) {
      const value = optional(form, key);
      if (value) body[key] = value;
      else if (employee) body[key] = null;
    }
    const email = String(form.get("accessEmail") ?? "")
      .trim()
      .toLowerCase();
    const selectedMemberId = String(form.get("memberId") ?? "").trim();
    if (employee?.member?.memberId && canManageLoginEmail) {
      const loginEmail = String(form.get("loginEmail") ?? "")
        .trim()
        .toLowerCase();
      if (loginEmail && loginEmail !== employee.member.email?.toLowerCase()) {
        body.loginEmail = loginEmail;
      }
    }
    const assignAccess =
      canInviteAccess &&
      Boolean(email) &&
      !selectedMemberId &&
      (!employee || !employee.member?.memberId);
    const roleCode =
      String(form.get("accessRoleCode") ?? "").trim() || "employee";
    onSubmit({
      body,
      access: assignAccess
        ? {
            email,
            roleCode,
            provinceIds:
              accessProvinceIds.length > 0
                ? accessProvinceIds
                : selectedProvince
                  ? [selectedProvince]
                  : [],
            deliveryMethod: accessDeliveryMethod,
          }
        : undefined,
    });
  };
  const field = (name: string) => employeeError(error, name);
  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-ink/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={
        employee
          ? label(fr, "Edit employee", "Modifier l’employé")
          : label(fr, "Add employee", "Ajouter un employé")
      }
    >
      <section className="mx-auto my-5 w-full max-w-6xl rounded-2xl border border-border bg-surface-1 p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-brand">
              {label(fr, "Human resources", "Ressources humaines")}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-ink">
              {employee
                ? label(fr, "Edit employee", "Modifier l’employé")
                : label(fr, "Add employee", "Ajouter un employé")}
            </h2>
            {!employee ? (
              <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-secondary">
                {label(
                  fr,
                  "The employee number is assigned automatically after saving.",
                  "Le numéro d’employé est attribué automatiquement après l’enregistrement.",
                )}
              </p>
            ) : null}
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={onClose}
            aria-label={label(fr, "Close", "Fermer")}
          >
            <X />
          </Button>
        </div>
        {errorMessage ? (
          <p
            className="mt-4 rounded-lg border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical"
            role="alert"
          >
            {errorMessage}
          </p>
        ) : null}
        <form
          key={employee?.id ?? (recruitmentApplicationId || "manual")}
          className="mt-5 space-y-5"
          onSubmit={submit}
        >
          {!employee ? (
            <section className="rounded-xl border border-brand/25 bg-brand/5 p-4">
              <h3 className="text-sm font-semibold text-ink">
                {label(
                  fr,
                  "Create from a recruited candidate (optional)",
                  "Créer depuis un candidat recruté (facultatif)",
                )}
              </h3>
              <p className="mt-1 text-xs leading-5 text-ink-secondary">
                {label(
                  fr,
                  "Choose a candidate only after their offer, completed secure onboarding form, and HR validation. Their private details prefill this form; you can still create an employee manually.",
                  "Choisissez un candidat seulement après son offre, sa fiche d’intégration sécurisée complétée et la validation RH. Ses informations privées préremplissent cette fiche ; vous pouvez toujours créer un employé manuellement.",
                )}
              </p>
              <select
                name="careerApplicationId"
                value={recruitmentApplicationId}
                onChange={(event) => {
                  const applicationId = event.target.value;
                  const selected = recruitmentCandidates.find(
                    (candidate) => candidate.applicationId === applicationId,
                  );
                  setRecruitmentApplicationId(applicationId);
                  if (selected) {
                    setSelectedProvince(selected.province.id);
                    setSelectedSite(selected.site.id);
                    setAccessEmail(selected.email);
                    setAccessProvinceIds([selected.province.id]);
                  } else {
                    setAccessEmail("");
                    setAccessProvinceIds([]);
                  }
                }}
                className="mt-3 h-10 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm text-ink"
              >
                <option value="">
                  {label(
                    fr,
                    "Manual employee record",
                    "Créer une fiche employé manuellement",
                  )}
                </option>
                {recruitmentCandidates.map((candidate) => (
                  <option key={candidate.applicationId} value={candidate.applicationId}>
                    {candidate.fullName} · {candidate.jobTitle} · {candidate.site.name}
                  </option>
                ))}
              </select>
              {!recruitmentCandidates.length ? (
                <p className="mt-2 text-xs text-ink-muted">
                  {label(
                    fr,
                    "No recruited candidate with a completed onboarding form is waiting for an employee record.",
                    "Aucun candidat recruté avec fiche d’intégration complète n’attend une fiche employé.",
                  )}
                </p>
              ) : null}
            </section>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              label={label(fr, "Last name", "Nom")}
              htmlFor="employee-last-name"
              required={!employee}
              error={field("lastName")}
            >
              <Input
                id="employee-last-name"
                name="lastName"
                autoComplete="family-name"
                defaultValue={
                  employee?.identity?.lastName ??
                  recruitmentCandidate?.profile.lastName ??
                  (!employee?.identity?.postName &&
                  !employee?.identity?.firstName
                    ? (employee?.fullName ?? "")
                    : "")
                }
                required={!employee}
                invalid={Boolean(field("lastName"))}
              />
            </Field>
            <Field
              label={label(fr, "Post-name", "Post-nom")}
              htmlFor="employee-post-name"
              required={!employee}
              error={field("postName")}
            >
              <Input
                id="employee-post-name"
                name="postName"
                defaultValue={
                  employee?.identity?.postName ??
                  recruitmentCandidate?.profile.postName ??
                  ""
                }
                required={!employee}
                invalid={Boolean(field("postName"))}
              />
            </Field>
            <Field
              label={label(fr, "First name", "Prénom")}
              htmlFor="employee-first-name"
              required={!employee}
              error={field("firstName")}
            >
              <Input
                id="employee-first-name"
                name="firstName"
                autoComplete="given-name"
                defaultValue={
                  employee?.identity?.firstName ??
                  recruitmentCandidate?.profile.firstName ??
                  ""
                }
                required={!employee}
                invalid={Boolean(field("firstName"))}
              />
            </Field>
            <Field
              label={label(fr, "Job title", "Poste")}
              htmlFor="employee-job-title"
              required
              error={field("jobTitle")}
            >
              <Input
                name="jobTitle"
                defaultValue={employee?.jobTitle ?? recruitmentCandidate?.jobTitle ?? ""}
                invalid={Boolean(field("jobTitle"))}
              />
            </Field>
            <Field
              label={label(
                fr,
                "Role-derived level",
                "Niveau calculé par le rôle",
              )}
              htmlFor="employee-position-category"
              hint={label(
                fr,
                "Follows the LiteHubs role automatically.",
                "Suit automatiquement le rôle LiteHubs.",
              )}
            >
              <Input
                value={
                  employee
                    ? pretty(employee.positionCategory)
                    : label(
                        fr,
                        "Employee until a LiteHubs role is assigned",
                        "Employé jusqu’à l’attribution d’un rôle LiteHubs",
                      )
                }
                disabled
                readOnly
              />
            </Field>
          </div>
          <div className="rounded-xl border border-border bg-surface-2/45 p-4">
            <h3 className="text-sm font-semibold text-ink">
              {label(fr, "Official identity", "Identité officielle")}
            </h3>
            <p className="mt-1 text-xs leading-5 text-ink-secondary">
              {label(
                fr,
                "Optional. Filled automatically for a recruited candidate.",
                "Facultatif. Rempli automatiquement pour un candidat recruté.",
              )}
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={label(fr, "Date of birth", "Date de naissance")} htmlFor="employee-date-of-birth" error={field("dateOfBirth")}>
                <Input id="employee-date-of-birth" name="dateOfBirth" type="date" defaultValue={employee?.identity?.dateOfBirth ?? recruitmentCandidate?.profile.dateOfBirth ?? ""} invalid={Boolean(field("dateOfBirth"))} />
              </Field>
              <Field label={label(fr, "Place of birth", "Lieu de naissance")} htmlFor="employee-place-of-birth" error={field("placeOfBirth")}>
                <Input id="employee-place-of-birth" name="placeOfBirth" defaultValue={employee?.identity?.placeOfBirth ?? recruitmentCandidate?.profile.placeOfBirth ?? ""} invalid={Boolean(field("placeOfBirth"))} />
              </Field>
              <Field label={label(fr, "Identity document number", "Numéro de pièce d’identité")} htmlFor="employee-identity-document-number" error={field("identityDocumentNumber")}>
                <Input id="employee-identity-document-number" name="identityDocumentNumber" defaultValue={employee?.identity?.identityDocumentNumber ?? recruitmentCandidate?.profile.identityDocumentNumber ?? ""} invalid={Boolean(field("identityDocumentNumber"))} />
              </Field>
              <Field label={label(fr, "INSS / NSS number", "Numéro INSS / NSS")} htmlFor="employee-social-security-number" error={field("socialSecurityNumber")}>
                <Input id="employee-social-security-number" name="socialSecurityNumber" defaultValue={employee?.identity?.socialSecurityNumber ?? recruitmentCandidate?.profile.socialSecurityNumber ?? ""} invalid={Boolean(field("socialSecurityNumber"))} />
              </Field>
            </div>
          </div>
          {employee && pendingInvitation && !employee.member?.memberId ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand/25 bg-brand/5 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/15 text-brand">
                <Mail className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">
                  {label(fr, "LiteHubs access: waiting for activation", "Accès LiteHubs : en attente d’activation")}
                </p>
                <p className="truncate text-xs text-ink-secondary">
                  {label(fr, "Invitation sent to", "Invitation envoyée à")} {pendingInvitation.email}
                </p>
              </div>
              {onResendInvitation ? (
                <Button type="button" onClick={() => onResendInvitation(employee, pendingInvitation)}>
                  <Send />
                  {label(fr, "Resend invitation", "Renvoyer l’invitation")}
                </Button>
              ) : null}
            </div>
          ) : null}
          {employee && !pendingInvitation ? (
            <details
              className="group rounded-xl border border-border bg-surface-2 p-4"
              open={Boolean(employee.member?.memberId)}
            >
              <summary className="flex cursor-pointer list-none items-start gap-2">
                <ShieldCheck className="mt-0.5 size-4 text-brand" />
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    {employee.member?.memberId
                      ? label(fr, "Linked LiteHubs account", "Compte LiteHubs lié")
                      : label(
                          fr,
                          "Link an existing LiteHubs account (older records)",
                          "Lier un compte LiteHubs existant (anciennes fiches)",
                        )}
                  </h3>
                  {!employee.member?.memberId ? (
                    <p className="mt-0.5 text-xs leading-5 text-ink-secondary">
                      {label(
                        fr,
                        "Rarely needed. To give access, use “LiteHubs sign-in access” below.",
                        "Rarement utile. Pour donner un accès, utilisez « Accès de connexion LiteHubs » ci-dessous.",
                      )}
                    </p>
                  ) : null}
                </div>
              </summary>
              {employee.member?.email ? (
                <div className="mt-4 rounded-lg border border-brand/20 bg-brand/5 p-3">
                  <Field
                    label={label(
                      fr,
                      "LiteHubs sign-in email",
                      "E-mail de connexion LiteHubs",
                    )}
                    htmlFor="employee-linked-access-email"
                    error={field("loginEmail")}
                    hint={
                      canManageLoginEmail
                        ? label(
                            fr,
                            "Owner-only security setting. Saving a new address signs the employee out of active devices; they use the new address at next sign-in.",
                            "Paramètre de sécurité réservé au propriétaire. Après modification, l’employé est déconnecté de ses appareils et se reconnecte avec la nouvelle adresse.",
                          )
                        : label(
                            fr,
                            "This login address is managed only by the Owner for security. Roles and access scope are managed in Team and access.",
                            "Cette adresse de connexion est gérée uniquement par le propriétaire pour des raisons de sécurité. Le rôle et le périmètre se gèrent dans Équipe et accès.",
                          )
                    }
                  >
                    <Input
                      id="employee-linked-access-email"
                      name="loginEmail"
                      type="email"
                      defaultValue={employee.member.email}
                      readOnly={!canManageLoginEmail}
                      disabled={!canManageLoginEmail}
                      invalid={Boolean(field("loginEmail"))}
                    />
                  </Field>
                </div>
              ) : null}
              {employee?.member?.memberId ? (
                // Already linked: keep the link as is. Offering every team
                // account here only invites a wrong re-link to someone else.
                <input type="hidden" name="memberId" value={employee.member.memberId} />
              ) : (
              <div className="mt-3">
                <select
                  name="memberId"
                  defaultValue={employee?.member?.memberId ?? ""}
                  className={selectClass}
                  disabled={!membersAvailable}
                >
                  <option value="">
                    {membersAvailable
                      ? label(
                          fr,
                          "No LiteHubs account linked",
                          "Aucun compte LiteHubs lié",
                        )
                      : label(
                          fr,
                          "You cannot view team accounts",
                          "Vous ne pouvez pas consulter les comptes de l’équipe",
                        )}
                  </option>
                  {members
                    .filter(
                      (member) =>
                        member.memberId === employee?.member?.memberId ||
                        // Never the owner, nor someone already tied to another employee record.
                        (member.status === "active" &&
                          !member.isOwner &&
                          !member.employee &&
                          !linkedMemberIds.includes(member.memberId)),
                    )
                    .map((member) => (
                      <option key={member.memberId} value={member.memberId}>
                        {member.fullName} · {member.email}
                      </option>
                    ))}
                </select>
              </div>
              )}
            </details>
          ) : null}
          {canInviteAccess && (!employee || !employee.member?.memberId) && !pendingInvitation ? (
            <div className="rounded-xl border border-brand/25 bg-brand/5 p-4">
              <h3 className="text-sm font-semibold text-ink">
                {label(
                  fr,
                  "LiteHubs sign-in access",
                  "Accès de connexion LiteHubs",
                )}
              </h3>
              <p className="mt-1 text-xs leading-5 text-ink-secondary">
                {label(
                  fr,
                  employee
                    ? "This employee does not yet have a LiteHubs account. Add their email to send secure access."
                    : "Required: every employee receives a LiteHubs account to view their schedule, tasks, attendance and permitted documents.",
                  employee
                    ? "Cet employé n’a pas encore de compte LiteHubs. Ajoutez son e-mail pour lui envoyer un accès sécurisé."
                    : "Obligatoire : chaque employé reçoit un compte LiteHubs pour consulter ses horaires, tâches, présence et documents autorisés.",
                )}
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field
                  label={label(
                    fr,
                    "LiteHubs sign-in email",
                    "E-mail de connexion LiteHubs",
                  )}
                  htmlFor="employee-create-access-email"
                  required={!employee}
                >
                  <Input
                    id="employee-create-access-email"
                    name="accessEmail"
                    type="email"
                    autoComplete="email"
                    value={accessEmail}
                    onChange={(event) => setAccessEmail(event.target.value)}
                    placeholder={label(
                      fr,
                      "name@example.com",
                      "nom@exemple.com",
                    )}
                    required={!employee}
                  />
                </Field>
                {hasAccessEmail ? (
                  <Field
                    label={label(fr, "LiteHubs role", "Rôle LiteHubs")}
                    htmlFor="employee-create-access-role"
                    required
                  >
                    <select
                      id="employee-create-access-role"
                      name="accessRoleCode"
                      className={selectClass}
                      defaultValue={
                        accessRolesForInvite.some(
                          (role) => role.code === "employee",
                        )
                          ? "employee"
                          : ""
                      }
                      required
                      disabled={!accessRolesForInvite.length}
                    >
                      <option value="">
                        {label(fr, "Select a role", "Sélectionnez un rôle")}
                      </option>
                      {accessRolesForInvite.map((role) => (
                        <option key={role.id} value={role.code}>
                          {role.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : (
                  <div className="rounded-lg border border-dashed border-brand/25 bg-surface-1/70 px-3 py-2 text-xs leading-5 text-ink-muted">
                    {label(
                      fr,
                      "Enter the email, then choose the employee’s role and access scope here.",
                      "Saisissez l’e-mail, puis choisissez ici le rôle et le périmètre d’accès de l’employé.",
                    )}
                  </div>
                )}
              </div>
              {hasAccessEmail ? (
                <fieldset className="mt-4">
                  <legend className="text-xs font-semibold text-ink">
                    {label(fr, "Activation delivery", "Envoi de l’activation")}
                  </legend>
                  <p className="mt-1 text-xs leading-5 text-ink-secondary">
                    {label(
                      fr,
                      "The email stays the sign-in address. SMS sends the secure link to the phone entered below; it never contains a password.",
                      "L’e-mail reste l’identifiant de connexion. Le SMS envoie le lien sécurisé au téléphone saisi plus bas ; il ne contient jamais un mot de passe.",
                    )}
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {(
                      [
                        ["email", "Email", "E-mail"],
                        ["sms", "SMS", "SMS"],
                        ["both", "Email and SMS", "E-mail et SMS"],
                      ] as const
                    ).map(([value, english, french]) => (
                      <label
                        key={value}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                          accessDeliveryMethod === value
                            ? "border-brand bg-brand/10 text-ink"
                            : "border-border bg-surface-1 text-ink-secondary"
                        }`}
                      >
                        <input
                          type="radio"
                          name="accessDeliveryMethod"
                          value={value}
                          checked={accessDeliveryMethod === value}
                          onChange={() => setAccessDeliveryMethod(value)}
                          className="size-3.5 accent-[var(--brand)]"
                        />
                        {value === "email" ? (
                          <Mail className="size-3.5" />
                        ) : (
                          <Phone className="size-3.5" />
                        )}
                        {label(fr, english, french)}
                      </label>
                    ))}
                  </div>
                  <p className="mt-4 text-xs font-semibold text-ink">
                    {label(fr, "Province access", "Accès aux provinces")}
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary">
                    {label(
                      fr,
                      "The employee province is used by default. Select extra provinces only if this role needs them.",
                      "La province de l’employé est utilisée par défaut. Sélectionnez d’autres provinces seulement si ce rôle en a besoin.",
                    )}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                    {selectableProvinces.map((province) => (
                      <label
                        key={province.id}
                        className="flex items-center gap-2 text-xs text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={accessProvinceIds.includes(province.id)}
                          onChange={() =>
                            setAccessProvinceIds((current) =>
                              current.includes(province.id)
                                ? current.filter((id) => id !== province.id)
                                : [...current, province.id],
                            )
                          }
                          className="size-4 accent-[var(--brand)]"
                        />
                        {province.name}
                      </label>
                    ))}
                  </div>
                  <p className="mt-3 text-xs leading-5 text-ink-secondary">
                    {label(
                      fr,
                      "When saved, LiteHubs sends the secure activation message by the selected channel. The employee chooses their own password; no password is ever sent.",
                      "À l’enregistrement, LiteHubs envoie le message d’activation sécurisé par le canal choisi. L’employé choisit son mot de passe ; aucun mot de passe n’est jamais envoyé.",
                    )}
                  </p>
                </fieldset>
              ) : null}
            </div>
          ) : null}{" "}
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {label(fr, "Work assignment", "Affectation de travail")}
            </h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <Field
                label={label(fr, "Province", "Province")}
                htmlFor="employee-province"
              >
                <select
                  name="provinceId"
                  value={selectedProvince}
                  onChange={(event) => {
                    setSelectedProvince(event.target.value);
                    setSelectedSite("");
                  }}
                  className={selectClass}
                  required={restrictedCreation}
                >
                  {!restrictedCreation ? (
                    <option value="">
                      {label(
                        fr,
                        "Company-wide / no province",
                        "Toute l’entreprise / sans province",
                      )}
                    </option>
                  ) : null}
                  {selectableProvinces.map((province) => (
                    <option key={province.id} value={province.id}>
                      {province.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label={label(fr, "Site / farm", "Site / ferme")}
                htmlFor="employee-site"
                hint={
                  !filteredSites.length
                    ? label(
                        fr,
                        "No eligible site is available.",
                        "Aucun site admissible n’est disponible.",
                      )
                    : undefined
                }
              >
                <select
                  name="siteId"
                  value={selectedSite}
                  onChange={(event) => setSelectedSite(event.target.value)}
                  className={selectClass}
                >
                  <option value="">
                    {label(fr, "No site assigned", "Aucun site affecté")}
                  </option>
                  {filteredSites.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label={label(fr, "Department", "Département")}
                htmlFor="employee-department"
              >
                <select
                  name="departmentId"
                  defaultValue={employee?.department?.id ?? ""}
                  className={selectClass}
                >
                  <option value="">
                    {label(
                      fr,
                      "No department assigned",
                      "Aucun département affecté",
                    )}
                  </option>
                  {filteredDepartments.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {label(fr, "Residential address", "Adresse résidentielle")}
            </h3>
            <p className="mt-1 text-xs leading-5 text-ink-secondary">
              {label(
                fr,
                "This is the employee’s personal address. It does not change their work province or assigned site.",
                "Il s’agit de l’adresse personnelle de l’employé. Elle ne modifie ni sa province de travail ni son site affecté.",
              )}
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field
                className="sm:col-span-2"
                label={label(
                  fr,
                  "Street, avenue, plot or village",
                  "Avenue, rue, parcelle ou village",
                )}
                htmlFor="employee-address-line1"
                error={field("addressLine1")}
              >
                <Input
                  id="employee-address-line1"
                  name="addressLine1"
                  defaultValue={employee?.address?.line1 ?? recruitmentCandidate?.profile.addressLine1 ?? ""}
                  invalid={Boolean(field("addressLine1"))}
                />
              </Field>
              <Field
                label={label(fr, "Quarter / commune", "Quartier / commune")}
                htmlFor="employee-address-line2"
                error={field("addressLine2")}
              >
                <Input
                  id="employee-address-line2"
                  name="addressLine2"
                  defaultValue={employee?.address?.line2 ?? recruitmentCandidate?.profile.addressLine2 ?? ""}
                  invalid={Boolean(field("addressLine2"))}
                />
              </Field>
              <Field
                label={label(fr, "City / territory", "Ville / territoire")}
                htmlFor="employee-address-city"
                error={field("addressCity")}
              >
                <Input
                  id="employee-address-city"
                  name="addressCity"
                  defaultValue={employee?.address?.city ?? recruitmentCandidate?.profile.addressCity ?? ""}
                  invalid={Boolean(field("addressCity"))}
                />
              </Field>
              <Field
                label={label(fr, "Province / region", "Province / région")}
                htmlFor="employee-address-region"
                error={field("addressRegion")}
              >
                <Input
                  id="employee-address-region"
                  name="addressRegion"
                  defaultValue={employee?.address?.region ?? recruitmentCandidate?.profile.addressRegion ?? ""}
                  invalid={Boolean(field("addressRegion"))}
                />
              </Field>
              <Field
                label={label(fr, "Postal code", "Code postal")}
                htmlFor="employee-address-postal-code"
                error={field("addressPostalCode")}
              >
                <Input
                  id="employee-address-postal-code"
                  name="addressPostalCode"
                  defaultValue={employee?.address?.postalCode ?? recruitmentCandidate?.profile.addressPostalCode ?? ""}
                  invalid={Boolean(field("addressPostalCode"))}
                />
              </Field>
              <Field
                label={label(fr, "Country", "Pays")}
                htmlFor="employee-address-country"
                error={field("addressCountry")}
              >
                <Input
                  id="employee-address-country"
                  name="addressCountry"
                  defaultValue={
                    employee?.address?.country ?? recruitmentCandidate?.profile.addressCountry ??
                    label(
                      fr,
                      "Democratic Republic of the Congo",
                      "République démocratique du Congo",
                    )
                  }
                  invalid={Boolean(field("addressCountry"))}
                />
              </Field>
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {label(fr, "Employment", "Emploi")}
            </h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <Field
                label={label(fr, "Employment status", "Statut d’emploi")}
                htmlFor="employee-status"
              >
                <select
                  name="employmentStatus"
                  defaultValue={employee?.employment.status ?? "active"}
                  className={selectClass}
                >
                  {[
                    "active",
                    "probation",
                    "on_leave",
                    "suspended",
                    "terminated",
                  ].map((value) => (
                    <option key={value} value={value}>
                      {pretty(value)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label={label(fr, "Employment type", "Type de contrat")}
                htmlFor="employee-type"
              >
                <select
                  name="employmentType"
                  defaultValue={employee?.employment.type ?? "permanent"}
                  className={selectClass}
                >
                  {[
                    "permanent",
                    "temporary",
                    "contract",
                    "casual",
                    "intern",
                  ].map((value) => (
                    <option key={value} value={value}>
                      {pretty(value)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label={label(fr, "Start date", "Date de début")}
                htmlFor="employee-start-date"
                error={field("startDate")}
              >
                <Input
                  name="startDate"
                  type="date"
                  defaultValue={dateValue(employee?.employment.startDate)}
                  invalid={Boolean(field("startDate"))}
                />
              </Field>
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {label(fr, "Contact and notes", "Contact et notes")}
            </h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field
                label={label(fr, "Phone", "Téléphone")}
                htmlFor="employee-phone"
              >
                <PhoneInput
                  name="phone"
                  defaultValue={employee?.contact.phone ?? recruitmentCandidate?.phone ?? ""}
                  fr={fr}
                />
              </Field>
              <Field
                label={label(
                  fr,
                  "Emergency contact name",
                  "Nom du contact d’urgence",
                )}
                htmlFor="employee-emergency-name"
              >
                <Input
                  name="emergencyContactName"
                  defaultValue={employee?.contact.emergencyContactName ?? recruitmentCandidate?.profile.emergencyContactName ?? ""}
                />
              </Field>
              <Field
                label={label(
                  fr,
                  "Emergency contact phone",
                  "Téléphone du contact d’urgence",
                )}
                htmlFor="employee-emergency-phone"
              >
                <PhoneInput
                  name="emergencyContactPhone"
                  defaultValue={employee?.contact.emergencyContactPhone ?? recruitmentCandidate?.profile.emergencyContactPhone ?? ""}
                  fr={fr}
                />
              </Field>
              <Field
                className="sm:col-span-2"
                label={label(fr, "Notes", "Notes")}
                htmlFor="employee-notes"
              >
                <Textarea name="notes" defaultValue={employee?.notes ?? ""} />
              </Field>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-5">
            <Button type="button" variant="secondary" onClick={onClose}>
              {label(fr, "Cancel", "Annuler")}
            </Button>
            <Button type="submit" loading={busy}>
              <FileText />
              {employee
                ? label(fr, "Save changes", "Enregistrer les modifications")
                : label(fr, "Create employee", "Créer l’employé")}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}

function statusVariant(status: Employee["employment"]["status"]) {
  return status === "active"
    ? ("good" as const)
    : status === "on_leave" || status === "probation"
      ? ("warning" as const)
      : ("neutral" as const);
}
function uniqueProvinces(rows: Employee[]): Province[] {
  const seen = new Map<string, Province>();
  for (const row of rows)
    if (row.province?.id)
      seen.set(row.province.id, {
        id: row.province.id,
        code: row.province.code ?? row.province.id,
        name: row.province.name,
        isActive: true,
      });
  return [...seen.values()];
}
function uniqueSites(rows: Employee[]): Site[] {
  const seen = new Map<string, Site>();
  for (const row of rows)
    if (row.site?.id)
      seen.set(row.site.id, {
        id: row.site.id,
        code: row.site.code ?? row.site.id,
        name: row.site.name,
        province: row.province ?? { id: "", name: "" },
      });
  return [...seen.values()];
}

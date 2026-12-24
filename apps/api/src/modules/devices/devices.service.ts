/**
 * Company phones and tablets (Android Enterprise, fully managed). LiteHubs is
 * the EMM: it binds the organization to an Android Enterprise, keeps two
 * policies ("kiosk": LiteHubs only, "work": LiteHubs + Chrome), enrolls
 * devices by QR code and sends commands. Device facts come from Google.
 */
import type { PoolClient } from "pg";
import { env } from "../../config/env";
import { BadRequestError, ConflictError, NotFoundError } from "../../utils/errors";
import { withTenantContext } from "../../utils/tenant-query";
import { amapi, amapiConfigured, projectId } from "./amapi";

export type DeviceContext = {
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  userId: string;
  memberId: string;
};
type Row = Record<string, unknown>;
const APP_PACKAGE = "com.litehubs.app";
export const POLICIES = ["kiosk", "work"] as const;
export type PolicyCode = (typeof POLICIES)[number];

/** What each policy allows. Factory reset and uninstall stay blocked: a lost phone is wiped from LiteHubs. */
function policyBody(code: PolicyCode) {
  const common = {
    statusReportingSettings: { hardwareStatusEnabled: true, softwareInfoEnabled: true, deviceSettingsEnabled: true, powerManagementEventsEnabled: true, networkInfoEnabled: true, memoryInfoEnabled: true },
    factoryResetDisabled: true,
    uninstallAppsDisabled: true,
    addUserDisabled: true,
    modifyAccountsDisabled: true,
    locationMode: "LOCATION_ENFORCED",
    advancedSecurityOverrides: { developerSettings: "DEVELOPER_SETTINGS_DISABLED", untrustedAppsPolicy: "DISALLOW_INSTALL" },
    systemUpdate: { type: "WINDOWED", startMinutes: 120, endMinutes: 300 },
  };
  if (code === "kiosk")
    return {
      ...common,
      applications: [{ packageName: APP_PACKAGE, installType: "KIOSK", defaultPermissionPolicy: "GRANT" }],
      kioskCustomization: { powerButtonActions: "POWER_BUTTON_AVAILABLE", systemNavigation: "NAVIGATION_DISABLED", statusBar: "NOTIFICATIONS_AND_SYSTEM_INFO_DISABLED", deviceSettings: "SETTINGS_ACCESS_BLOCKED" },
    };
  return {
    ...common,
    passwordPolicies: [{ passwordMinimumLength: 6, passwordQuality: "NUMERIC_COMPLEX" }],
    applications: [
      { packageName: APP_PACKAGE, installType: "FORCE_INSTALLED", defaultPermissionPolicy: "GRANT" },
      { packageName: "com.android.chrome", installType: "AVAILABLE" },
    ],
  };
}

async function enterpriseOf(client: PoolClient, context: DeviceContext) {
  const row = (await client.query<{ enterprise_name: string | null; signup_url_name: string | null }>(
    "SELECT enterprise_name, signup_url_name FROM device_enterprises WHERE organization_id=$1", [context.organizationId])).rows[0];
  return row ?? { enterprise_name: null, signup_url_name: null };
}
async function requireEnterprise(client: PoolClient, context: DeviceContext) {
  const { enterprise_name } = await enterpriseOf(client, context);
  if (!enterprise_name) throw new BadRequestError("Reliez d’abord l’entreprise à Google (bouton « Activer »).");
  return enterprise_name;
}
const policyName = (enterprise: string, code: PolicyCode) => `${enterprise}/policies/${code}`;

async function ensurePolicies(enterprise: string) {
  for (const code of POLICIES) await amapi("PATCH", policyName(enterprise, code), policyBody(code));
}

type GoogleDevice = {
  name: string; state?: string; policyName?: string; enrollmentTime?: string; lastStatusReportTime?: string;
  enrollmentTokenData?: string;
  hardwareInfo?: { manufacturer?: string; model?: string; serialNumber?: string };
  softwareInfo?: { androidVersion?: string };
  powerManagementEvents?: Array<{ eventType?: string; batteryLevel?: number; createTime?: string }>;
};

/** Pulls the device list from Google and stores what LiteHubs shows. */
async function syncDevices(client: PoolClient, context: DeviceContext, enterprise: string) {
  let pageToken: string | undefined;
  const seen: string[] = [];
  do {
    const page = await amapi<{ devices?: GoogleDevice[]; nextPageToken?: string }>("GET", `${enterprise}/devices`, undefined, { pageSize: "100", ...(pageToken ? { pageToken } : {}) });
    for (const device of page.devices ?? []) {
      seen.push(device.name);
      const extra = (() => { try { return JSON.parse(device.enrollmentTokenData ?? "{}") as { employeeId?: string; label?: string }; } catch { return {}; } })();
      const battery = [...(device.powerManagementEvents ?? [])].reverse().find((event) => typeof event.batteryLevel === "number")?.batteryLevel;
      const policy = (device.policyName ?? "").split("/").pop();
      await client.query(
        `INSERT INTO managed_devices (organization_id,device_name,label,employee_id,policy_code,state,manufacturer,model,android_version,serial_number,battery_level,last_status_at,enrolled_at)
         VALUES ($1,$2,$3,(SELECT id FROM employees WHERE organization_id=$1 AND id::text=$4),$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (organization_id,device_name) DO UPDATE SET state=EXCLUDED.state, manufacturer=EXCLUDED.manufacturer, model=EXCLUDED.model,
           android_version=EXCLUDED.android_version, serial_number=EXCLUDED.serial_number,
           battery_level=COALESCE(EXCLUDED.battery_level, managed_devices.battery_level),
           last_status_at=EXCLUDED.last_status_at, enrolled_at=EXCLUDED.enrolled_at, updated_at=now()`,
        [context.organizationId, device.name, extra.label ?? null, extra.employeeId ?? "", POLICIES.includes(policy as PolicyCode) ? policy : "kiosk",
         device.state ?? null, device.hardwareInfo?.manufacturer ?? null, device.hardwareInfo?.model ?? null, device.softwareInfo?.androidVersion ?? null,
         device.hardwareInfo?.serialNumber ?? null, battery ?? null, device.lastStatusReportTime ?? null, device.enrollmentTime ?? null],
      );
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  // Devices removed at Google (wiped elsewhere) leave the list.
  await client.query("DELETE FROM managed_devices WHERE organization_id=$1 AND NOT (device_name = ANY($2::text[]))", [context.organizationId, seen]);
}

const mapDevice = (row: Row) => ({
  id: row.id, label: row.label, employeeId: row.employee_id, employeeName: row.employee_name, policy: row.policy_code, state: row.state,
  manufacturer: row.manufacturer, model: row.model, androidVersion: row.android_version, serialNumber: row.serial_number,
  batteryLevel: row.battery_level, lastStatusAt: row.last_status_at, enrolledAt: row.enrolled_at,
});

export async function overview(context: DeviceContext) {
  return withTenantContext(context, async (client) => {
    const enterprise = await enterpriseOf(client, context);
    let syncError: string | null = null;
    if (enterprise.enterprise_name && amapiConfigured())
      await syncDevices(client, context, enterprise.enterprise_name).catch((error: unknown) => { syncError = error instanceof Error ? error.message : String(error); });
    const devices = await client.query<Row>(
      `SELECT d.*, e.full_name AS employee_name FROM managed_devices d
         LEFT JOIN employees e ON e.organization_id=d.organization_id AND e.id=d.employee_id
        WHERE d.organization_id=$1 ORDER BY d.label NULLS LAST, d.enrolled_at DESC NULLS LAST`, [context.organizationId]);
    // For "who uses this phone": the people of the company (name and number only).
    const people = await client.query<{ id: string; full_name: string; employee_number: string | null }>(
      "SELECT id, full_name, employee_number FROM employees WHERE organization_id=$1 AND employment_status <> 'terminated' ORDER BY full_name LIMIT 1000", [context.organizationId]);
    return {
      configured: amapiConfigured(), connected: Boolean(enterprise.enterprise_name), syncError, devices: devices.rows.map(mapDevice),
      employees: people.rows.map((row) => ({ id: row.id, name: row.full_name, number: row.employee_number })),
    };
  });
}

/** Step 1: Google's sign-up page, where the company admin accepts Android Enterprise. */
export async function startSignup(context: DeviceContext) {
  const callbackUrl = `${env.frontendUrl.replace(/\/$/, "")}/${context.organizationSlug}/devices`;
  const signup = await amapi<{ name: string; url: string }>("POST", "signupUrls", undefined, { projectId: projectId(), callbackUrl });
  await withTenantContext(context, (client) => client.query(
    `INSERT INTO device_enterprises (organization_id, signup_url_name, created_by_member_id) VALUES ($1,$2,$3)
     ON CONFLICT (organization_id) DO UPDATE SET signup_url_name=EXCLUDED.signup_url_name, updated_at=now()`,
    [context.organizationId, signup.name, context.memberId]));
  return { url: signup.url };
}

/** Step 2: Google sends the admin back with a token; the enterprise is created and the policies set. */
export async function completeSignup(context: DeviceContext, enterpriseToken: string) {
  return withTenantContext(context, async (client) => {
    const current = await enterpriseOf(client, context);
    if (current.enterprise_name) return { connected: true };
    if (!current.signup_url_name) throw new BadRequestError("Recommencez l’activation depuis LiteHubs.");
    const enterprise = await amapi<{ name: string }>("POST", "enterprises", { enterpriseDisplayName: context.organizationName },
      { projectId: projectId(), signupUrlName: current.signup_url_name, enterpriseToken });
    await ensurePolicies(enterprise.name);
    await client.query("UPDATE device_enterprises SET enterprise_name=$2, signup_url_name=NULL, updated_at=now() WHERE organization_id=$1", [context.organizationId, enterprise.name]);
    return { connected: true };
  });
}

/** A one-hour, one-use QR code: factory-reset phone → tap 6 times → scan. */
export async function enrollmentQr(context: DeviceContext, input: { policy: PolicyCode; employeeId?: string | null; label?: string | null }) {
  return withTenantContext(context, async (client) => {
    const enterprise = await requireEnterprise(client, context);
    if (input.employeeId) {
      const found = await client.query("SELECT 1 FROM employees WHERE organization_id=$1 AND id=$2", [context.organizationId, input.employeeId]);
      if (!found.rowCount) throw new NotFoundError("Employé introuvable");
    }
    await ensurePolicies(enterprise);
    const token = await amapi<{ qrCode: string; value: string; expirationTimestamp: string }>("POST", `${enterprise}/enrollmentTokens`, {
      policyName: policyName(enterprise, input.policy),
      duration: "3600s",
      oneTimeOnly: true,
      allowPersonalUsage: "PERSONAL_USAGE_DISALLOWED",
      additionalData: JSON.stringify({ employeeId: input.employeeId ?? undefined, label: input.label?.trim() || undefined }),
    });
    return { qrCode: token.qrCode, code: token.value, expiresAt: token.expirationTimestamp };
  });
}

async function deviceRow(client: PoolClient, context: DeviceContext, id: string) {
  const row = (await client.query<Row>("SELECT * FROM managed_devices WHERE organization_id=$1 AND id=$2", [context.organizationId, id])).rows[0];
  if (!row) throw new NotFoundError("Appareil introuvable");
  return row;
}

export async function updateDevice(context: DeviceContext, id: string, input: { label?: string | null; employeeId?: string | null; policy?: PolicyCode }) {
  return withTenantContext(context, async (client) => {
    const row = await deviceRow(client, context, id);
    const enterprise = await requireEnterprise(client, context);
    if (input.employeeId) {
      const found = await client.query("SELECT 1 FROM employees WHERE organization_id=$1 AND id=$2", [context.organizationId, input.employeeId]);
      if (!found.rowCount) throw new NotFoundError("Employé introuvable");
    }
    if (input.policy && input.policy !== row.policy_code)
      await amapi("PATCH", String(row.device_name), { policyName: policyName(enterprise, input.policy) }, { updateMask: "policyName" });
    await client.query(
      `UPDATE managed_devices SET label=CASE WHEN $3 THEN $4 ELSE label END, employee_id=CASE WHEN $5 THEN $6::uuid ELSE employee_id END,
              policy_code=COALESCE($7, policy_code), updated_at=now() WHERE organization_id=$1 AND id=$2`,
      [context.organizationId, id, input.label !== undefined, input.label?.trim() || null, input.employeeId !== undefined, input.employeeId ?? null, input.policy ?? null]);
    return { ok: true };
  });
}

export async function sendCommand(context: DeviceContext, id: string, type: "LOCK" | "REBOOT") {
  return withTenantContext(context, async (client) => {
    const row = await deviceRow(client, context, id);
    await requireEnterprise(client, context);
    await amapi("POST", `${String(row.device_name)}:issueCommand`, { type });
    return { ok: true };
  });
}

/** Erases the phone (factory reset) and removes it from the company. Cannot be undone. */
export async function wipeDevice(context: DeviceContext, id: string, confirmLabel: string) {
  return withTenantContext(context, async (client) => {
    const row = await deviceRow(client, context, id);
    await requireEnterprise(client, context);
    const expected = String(row.label ?? "") || "EFFACER";
    if (confirmLabel.trim() !== expected) throw new ConflictError(`Écrivez exactement « ${expected} » pour confirmer l’effacement.`);
    await amapi("DELETE", String(row.device_name), undefined, { wipeReasonMessage: "Téléphone retiré par l’entreprise" });
    await client.query("DELETE FROM managed_devices WHERE organization_id=$1 AND id=$2", [context.organizationId, id]);
    return { ok: true };
  });
}

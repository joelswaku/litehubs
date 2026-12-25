/** "My account" data: one call gives schedule, attendance, leave, contracts and payslips. */
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { OfflineError, useAuth } from "./auth";
import { cached } from "./outbox";
import { errorText } from "./format";
import { tr } from "./i18n";

export type WeekDay = { day: number; enabled: boolean; startsAt?: string; endsAt?: string; breakMinutes: number };
export type Account = {
  organization: { name: string };
  employee: { employeeNumber: string; fullName: string; jobTitle: string; site?: { name?: string | null } | null; department?: { name?: string | null } | null; employment: { status: string; type: string; startDate?: string | null } };
  schedule: { name: string; startsAt: string; endsAt: string; weeklySchedule?: WeekDay[]; exceptions?: Array<{ id: string; workDate: string; isWorking: boolean; startsAt?: string | null; endsAt?: string | null; note?: string | null }>; siteName: string; effectiveFrom: string; effectiveTo?: string | null } | null;
  attendance: Array<{ id: string; workDate: string; status: string; clockInAt?: string | null; clockOutAt?: string | null; expectedHours?: number | null; workedHours?: number | null; overtimeHours?: number | null; shiftName?: string | null; siteName?: string | null }>;
  leave: {
    balances: Array<{ id: string; type: string; isPaid: boolean; entitledDays: number; carriedOverDays: number; takenDays: number; remainingDays: number }>;
    requests: Array<{ id: string; type: string; isPaid: boolean; startsOn: string; endsOn: string; requestedDays: number; status: string }>;
  };
  payslips: Array<{ id: string; reference: string; periodStart: string; periodEnd: string; payDate: string; currency: string; status: string; grossPay: number; totalDeductions: number; netPay: number; paymentMethod?: string | null;
    lines: Array<{ id: string; code: string; name: string; type: "earning" | "deduction" | "employer_cost"; amount: number; basis?: string | null }> }>;
};

export function useMyAccount() {
  const { api, org, orgSlug } = useAuth();
  const [account, setAccount] = useState<Account | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const result = await cached(`my-account.${orgSlug}`, () => api<{ account: Account }>("GET", org("my-account")));
      setAccount(result.data.account);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? tr("Pas de réseau.", "No network.") : errorText(cause));
    }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  return { account, offline, error, reload: load };
}

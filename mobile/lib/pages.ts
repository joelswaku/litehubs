/** Employee pages of litehubs.com opened inside the app (administration stays on the website). */
export type EmployeePage = {
  path: string;
  title: string;
  icon: string;
  /** Needs an employee profile in the workspace. */
  employee?: boolean;
  /** Any one of these permissions. */
  permission?: string[];
  /** Native app screen, when there is one (otherwise the website page). */
  native?: string;
};

export const EMPLOYEE_PAGES: EmployeePage[] = [
  { path: "my-tasks", native: "/tasks", title: "Mes tâches", icon: "checkbox-outline", employee: true },
  { path: "daily-work", native: "/daily-work", title: "Travail du jour", icon: "today-outline", permission: ["daily_operations.read"] },
  { path: "my-schedule", native: "/me/schedule", title: "Mon planning", icon: "calendar-outline", employee: true },
  { path: "my-attendance", native: "/me/attendance", title: "Mes présences", icon: "time-outline", employee: true },
  { path: "my-leave", native: "/me/leave", title: "Mes congés", icon: "airplane-outline", employee: true },
  { path: "my-trainings", native: "/me/trainings", title: "Mes formations", icon: "school-outline", employee: true },
  { path: "my-fleet", native: "/fleet", title: "Mon véhicule / engin", icon: "car-outline" },
  { path: "poultry", native: "/poultry", title: "Aviculture", icon: "egg-outline", permission: ["poultry.flocks.read", "poultry.daily_records.read"] },
  { path: "pigs", title: "Porcs", icon: "paw-outline", permission: ["pigs.animals.read"] },
  { path: "agriculture", title: "Agriculture", icon: "leaf-outline", permission: ["agriculture.farms.read"] },
  { path: "my-payslips", native: "/me/payslips", title: "Mes fiches de paie", icon: "document-text-outline", employee: true },
  { path: "my-pay-history", native: "/me/payslips", title: "Historique des paiements", icon: "cash-outline", employee: true },
  { path: "my-contracts", native: "/me/contracts", title: "Mes contrats", icon: "document-lock-outline", employee: true },
  { path: "my-performance", native: "/me/performance", title: "Ma performance", icon: "trending-up-outline", employee: true },
  { path: "chat", native: "/chat", title: "Chat équipe", icon: "chatbubbles-outline" },
  { path: "notifications", native: "/notifications", title: "Notifications", icon: "notifications-outline" },
  { path: "my-account", title: "Mon compte", icon: "person-circle-outline", employee: true },
];

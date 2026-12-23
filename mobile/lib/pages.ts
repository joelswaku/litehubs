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
  /** "work": company phones/tablets. "personal": the employee's own phone. "both": everywhere. */
  area: "work" | "personal" | "both";
};

export const EMPLOYEE_PAGES: EmployeePage[] = [
  { path: "my-tasks", native: "/tasks", title: "Mes tâches", icon: "checkbox-outline", employee: true, area: "work" },
  { path: "daily-work", native: "/daily-work", title: "Travail du jour", icon: "today-outline", permission: ["daily_operations.read"], area: "work" },
  { path: "my-schedule", native: "/me/schedule", title: "Mon planning", icon: "calendar-outline", employee: true, area: "personal" },
  { path: "my-attendance", native: "/me/attendance", title: "Mes présences", icon: "time-outline", employee: true, area: "both" },
  { path: "my-leave", native: "/me/leave", title: "Mes congés", icon: "airplane-outline", employee: true, area: "personal" },
  { path: "my-trainings", native: "/me/trainings", title: "Mes formations", icon: "school-outline", employee: true, area: "personal" },
  { path: "my-fleet", native: "/fleet", title: "Mon véhicule / engin", icon: "car-outline", area: "work" },
  { path: "poultry", native: "/poultry", title: "Aviculture", icon: "egg-outline", permission: ["poultry.flocks.read", "poultry.daily_records.read"], area: "work" },
  { path: "pigs", native: "/pigs", title: "Porcs", icon: "paw-outline", permission: ["pigs.animals.read"], area: "work" },
  { path: "agriculture", native: "/agriculture", title: "Agriculture", icon: "leaf-outline", permission: ["agriculture.farms.read"], area: "work" },
  { path: "my-payslips", native: "/me/payslips", title: "Mes fiches de paie", icon: "document-text-outline", employee: true, area: "personal" },
  { path: "my-contracts", native: "/me/contracts", title: "Mes contrats", icon: "document-lock-outline", employee: true, area: "personal" },
  { path: "my-performance", native: "/me/performance", title: "Ma performance", icon: "trending-up-outline", employee: true, area: "personal" },
  { path: "chat", native: "/chat", title: "Chat équipe", icon: "chatbubbles-outline", area: "both" },
  { path: "notifications", native: "/notifications", title: "Notifications", icon: "notifications-outline", area: "both" },
  { path: "my-account", native: "/me/account", title: "Mon compte", icon: "person-circle-outline", employee: true, area: "personal" },
];

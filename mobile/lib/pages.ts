/** Employee pages of litehubs.com opened inside the app (administration stays on the website). */
export type EmployeePage = {
  path: string;
  title: string;
  titleEn: string;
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
  { path: "my-tasks", native: "/tasks", title: "Mes tâches", titleEn: "My tasks", icon: "checkbox-outline", employee: true, area: "work" },
  { path: "daily-work", native: "/daily-work", title: "Travail du jour", titleEn: "Today’s work", icon: "today-outline", permission: ["daily_operations.read"], area: "work" },
  { path: "my-schedule", native: "/me/schedule", title: "Mon planning", titleEn: "My schedule", icon: "calendar-outline", employee: true, area: "personal" },
  { path: "my-attendance", native: "/me/attendance", title: "Mes présences", titleEn: "My attendance", icon: "time-outline", employee: true, area: "both" },
  { path: "my-leave", native: "/me/leave", title: "Mes congés", titleEn: "My leave", icon: "airplane-outline", employee: true, area: "personal" },
  { path: "my-trainings", native: "/me/trainings", title: "Mes formations", titleEn: "My training", icon: "school-outline", employee: true, area: "personal" },
  { path: "my-fleet", native: "/fleet", title: "Mon véhicule / engin", titleEn: "My vehicle / machine", icon: "car-outline", area: "work" },
  { path: "poultry", native: "/poultry", title: "Aviculture", titleEn: "Poultry", icon: "egg-outline", permission: ["poultry.flocks.read", "poultry.daily_records.read"], area: "work" },
  { path: "pigs", native: "/pigs", title: "Porcs", titleEn: "Pigs", icon: "paw-outline", permission: ["pigs.animals.read"], area: "work" },
  { path: "agriculture", native: "/agriculture", title: "Agriculture", titleEn: "Crops", icon: "leaf-outline", permission: ["agriculture.farms.read"], area: "work" },
  { path: "my-payslips", native: "/me/payslips", title: "Mes fiches de paie", titleEn: "My payslips", icon: "document-text-outline", employee: true, area: "personal" },
  { path: "my-contracts", native: "/me/contracts", title: "Mes contrats", titleEn: "My contracts", icon: "document-lock-outline", employee: true, area: "personal" },
  { path: "my-performance", native: "/me/performance", title: "Ma performance", titleEn: "My performance", icon: "trending-up-outline", employee: true, area: "personal" },
  { path: "chat", native: "/chat", title: "Chat équipe", titleEn: "Team chat", icon: "chatbubbles-outline", area: "both" },
  { path: "notifications", native: "/notifications", title: "Notifications", titleEn: "Notifications", icon: "notifications-outline", area: "both" },
  { path: "my-account", native: "/me/account", title: "Mon compte", titleEn: "My account", icon: "person-circle-outline", employee: true, area: "personal" },
];

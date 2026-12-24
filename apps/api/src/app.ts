import express, {
  type Application,
  type Request,
  type Response,
} from "express";
import { pingDatabase } from "./config/database";
import { env } from "./config/env";
import { httpLogger } from "./config/logger";
import { realClientIp, securityMiddleware } from "./config/security";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware";
import { idempotency } from "./middleware/idempotency.middleware";
import { authRoutes } from "./modules/auth";
import { attendanceRoutes } from "./modules/attendance";
import { agricultureRoutes } from "./modules/agriculture";
import { alertRoutes } from "./modules/alerts";
import { patrolRoutes } from "./modules/patrols";
import { deviceRoutes } from "./modules/devices";
import { companySetupRoutes } from "./modules/company-setup";
import { dailyWorkRoutes } from "./modules/daily-work";
import { disciplineRoutes } from "./modules/discipline";
import { documentsRoutes } from "./modules/documents";
import { contractsRoutes } from "./modules/contracts";
import { contactRoutes } from "./modules/contact";
import { auditRoutes } from "./modules/audit";
import { employeeRoutes } from "./modules/employees";
import { fileUploadRoutes } from "./modules/files";
import { organizationRoutes } from "./modules/organization";
import { ownerManagementRoutes } from "./modules/owner-management";
import { personalFinanceRoutes } from "./modules/personal-finance";
import { portfolioRoutes } from "./modules/portfolio";
import { leaveRoutes } from "./modules/leave";
import { trainingRoutes } from "./modules/training";
import { platformStaffRoutes } from "./modules/platform-staff";
import { performanceRoutes } from "./modules/performance";
import { payrollRoutes } from "./modules/payroll";
import { poultryRoutes } from "./modules/poultry";
import { pigRoutes } from "./modules/pigs";
import { notificationRoutes } from "./modules/notifications";
import { reportsRoutes } from "./modules/reports/reports.routes";
import { salesRoutes } from "./modules/sales";
import { appointmentRoutes } from "./modules/appointments";
import { careersRoutes } from "./modules/careers";
import { mailRoutes } from "./modules/mail";
import { chatRoutes } from "./modules/chat";
import { aiInstructionsRoutes } from "./modules/ai-instructions";
import { socialRoutes } from "./modules/social";
import { displayRoutes } from "./modules/displays";
import { dashboardRoutes } from "./modules/dashboard";
import { shopRoutes } from "./modules/shop";
import { publicAccountRoutes } from "./modules/public-accounts";

export const API_PREFIX = "/api/v1";

export function createApp(): Application {
  const app = express();

  app.disable("x-powered-by");
  // Trust one proxy hop so rate limiting and req.ip see the real client.
  app.set("trust proxy", 1);

  app.use(httpLogger);
  app.use(realClientIp);
  app.use(securityMiddleware());
  app.use(
    express.json({
      limit: "2mb",
      // Meta signs the exact bytes it sends: keep them for the webhook check.
      verify: (req, _res, buffer) => {
        if ((req as { url?: string }).url?.startsWith(`${API_PREFIX}/public/meta/webhook`))
          (req as unknown as { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
      },
    }),
  );
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));
  // Phone app actions sent again after a lost answer are not done twice.
  app.use(API_PREFIX, idempotency);

  // Liveness: is the process up. Never touches the database.
  app.get("/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      service: "litehubs-api",
      environment: env.nodeEnv,
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // Readiness: can the process actually serve traffic.
  app.get(`${API_PREFIX}/health`, async (_req: Request, res: Response) => {
    const databaseUp = await pingDatabase();
    res.status(databaseUp ? 200 : 503).json({
      status: databaseUp ? "ok" : "degraded",
      service: "litehubs-api",
      environment: env.nodeEnv,
      checks: { database: databaseUp ? "up" : "down" },
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.use(`${API_PREFIX}/auth`, authRoutes);
  app.use(API_PREFIX, publicAccountRoutes);
  app.use(API_PREFIX, platformStaffRoutes);
  app.use(API_PREFIX, performanceRoutes);
  app.use(API_PREFIX, payrollRoutes);
  app.use(API_PREFIX, organizationRoutes);
  app.use(API_PREFIX, companySetupRoutes);
  app.use(API_PREFIX, dailyWorkRoutes);
  app.use(API_PREFIX, disciplineRoutes);
  app.use(API_PREFIX, documentsRoutes);
  app.use(API_PREFIX, contractsRoutes);
  app.use(API_PREFIX, contactRoutes);
  app.use(API_PREFIX, auditRoutes);
  app.use(API_PREFIX, employeeRoutes);
  app.use(API_PREFIX, fileUploadRoutes);
  app.use(API_PREFIX, agricultureRoutes);
  app.use(API_PREFIX, alertRoutes);
  app.use(API_PREFIX, patrolRoutes);
  app.use(API_PREFIX, deviceRoutes);
  app.use(API_PREFIX, attendanceRoutes);
  app.use(API_PREFIX, leaveRoutes);
  app.use(API_PREFIX, trainingRoutes);
  app.use(API_PREFIX, poultryRoutes);
  app.use(API_PREFIX, pigRoutes);
  app.use(API_PREFIX, ownerManagementRoutes);
  app.use(API_PREFIX, personalFinanceRoutes);
  app.use(API_PREFIX, portfolioRoutes);
  app.use(API_PREFIX, notificationRoutes);
  app.use(API_PREFIX, reportsRoutes);
  app.use(API_PREFIX, salesRoutes);
  app.use(API_PREFIX, appointmentRoutes);
  app.use(API_PREFIX, careersRoutes);
  app.use(API_PREFIX, mailRoutes);
  app.use(API_PREFIX, chatRoutes);
  app.use(API_PREFIX, aiInstructionsRoutes);
  app.use(API_PREFIX, socialRoutes);
  app.use(API_PREFIX, displayRoutes);
  app.use(API_PREFIX, dashboardRoutes);
  app.use(API_PREFIX, shopRoutes);

  // Tenant module routers mount here as they are built. Each one goes under
  // /organizations/:orgSlug and behind requireOrganization, so no handler can
  // run without a proved membership and a pinned RLS context.

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

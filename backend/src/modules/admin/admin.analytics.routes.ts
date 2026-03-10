import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { getAnalyticsOverview } from "./admin.analytics.controller";

export const adminAnalyticsRouter = Router();

adminAnalyticsRouter.use(requireAuth, requireRole(["admin"]));

adminAnalyticsRouter.get("/overview", (req, res) => {
  getAnalyticsOverview(req, res);
});


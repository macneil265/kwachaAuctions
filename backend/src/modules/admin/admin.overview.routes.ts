import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { getAdminOverview } from "./admin.overview.controller";

export const adminOverviewRouter = Router();

adminOverviewRouter.use(requireAuth, requireRole(["admin"]));

adminOverviewRouter.get("/", (req, res) => {
  getAdminOverview(req, res);
});

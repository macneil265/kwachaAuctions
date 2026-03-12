import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { listAdminActivity } from "./admin.activity.controller";

export const adminActivityRouter = Router();

adminActivityRouter.use(requireAuth, requireRole(["admin"]));

adminActivityRouter.get("/", (req, res) => {
  listAdminActivity(req, res);
});

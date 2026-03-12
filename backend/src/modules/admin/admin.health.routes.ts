import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { getServicesHealth } from "./admin.health.controller";

export const adminHealthRouter = Router();

adminHealthRouter.use(requireAuth, requireRole(["admin"]));

adminHealthRouter.get("/services", (req, res) => {
  getServicesHealth(req, res);
});

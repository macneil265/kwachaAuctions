import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { listAuditEvents } from "./admin.audit.controller";

export const adminAuditRouter = Router();

adminAuditRouter.use(requireAuth, requireRole(["admin"]));

adminAuditRouter.get("/", (req, res) => {
  listAuditEvents(req, res);
});

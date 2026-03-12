import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { listAdminErrors } from "./admin.errors.controller";

export const adminErrorsRouter = Router();

adminErrorsRouter.use(requireAuth, requireRole(["admin"]));

adminErrorsRouter.get("/", (req, res) => {
  listAdminErrors(req, res);
});

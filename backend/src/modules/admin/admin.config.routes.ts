import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { getAdminConfig, updateAdminConfig } from "./admin.config.controller";

export const adminConfigRouter = Router();

adminConfigRouter.use(requireAuth, requireRole(["admin"]));

adminConfigRouter.get("/", (req, res) => {
  getAdminConfig(req, res);
});

adminConfigRouter.patch("/", (req, res) => {
  updateAdminConfig(req, res);
});

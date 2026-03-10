import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { getFinanceOverview } from "./admin.finance.controller";

export const adminFinanceRouter = Router();

adminFinanceRouter.use(requireAuth, requireRole(["admin"]));

adminFinanceRouter.get("/overview", (req, res) => {
  getFinanceOverview(req, res);
});


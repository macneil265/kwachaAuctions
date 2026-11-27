import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  createAdminSubscriptionPlan,
  deleteAdminSubscriptionPlan,
  listAdminSubscriptionPlans,
  updateAdminSubscriptionPlan,
} from "./admin.subscriptions.controller";

export const adminSubscriptionsRouter = Router();

adminSubscriptionsRouter.use(requireAuth, requireRole(["admin"]));

adminSubscriptionsRouter.get("/", listAdminSubscriptionPlans);
adminSubscriptionsRouter.post("/", createAdminSubscriptionPlan);
adminSubscriptionsRouter.patch("/:planId", updateAdminSubscriptionPlan);
adminSubscriptionsRouter.delete("/:planId", deleteAdminSubscriptionPlan);

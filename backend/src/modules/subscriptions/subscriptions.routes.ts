import { Router } from "express";
import { listSubscriptionPlans } from "./subscriptions.controller";

export const subscriptionsRouter = Router();

subscriptionsRouter.get("/plans", listSubscriptionPlans);

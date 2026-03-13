import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { getBuyerDashboard } from "./buyer.controller";

export const buyerRouter = Router();

buyerRouter.use(requireAuth, requireRole(["buyer", "seller", "admin"]));

buyerRouter.get("/dashboard", (req, res) => {
  getBuyerDashboard(req, res);
});

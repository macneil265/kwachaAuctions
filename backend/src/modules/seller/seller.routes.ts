import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  getSellerOverview,
  getSellerProfile,
  listSellerPayouts,
  requestSellerPayout,
  updateSellerProfile,
} from "./seller.controller";
import { getSellerFinance } from "./seller.finance.controller";

export const sellerRouter = Router();

sellerRouter.get("/overview", requireAuth, requireRole(["seller", "admin"]), getSellerOverview);
sellerRouter.get("/finance", requireAuth, requireRole(["seller", "admin"]), getSellerFinance);
sellerRouter.get("/profile", requireAuth, requireRole(["seller", "admin"]), getSellerProfile);
sellerRouter.patch("/profile", requireAuth, requireRole(["seller", "admin"]), updateSellerProfile);
sellerRouter.get("/payouts", requireAuth, requireRole(["seller", "admin"]), listSellerPayouts);
sellerRouter.post("/payouts/request", requireAuth, requireRole(["seller", "admin"]), requestSellerPayout);

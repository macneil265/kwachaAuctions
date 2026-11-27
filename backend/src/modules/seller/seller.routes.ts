import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  cancelSellerAuction,
  changeSellerPassword,
  getSellerOverview,
  getSellerProfile,
  getSellerSubscription,
  listSellerHandovers,
  listSellerPayouts,
  markSellerHandoverReady,
  requestSellerPayout,
  updateSellerProfile,
} from "./seller.controller";
import { getSellerFinance } from "./seller.finance.controller";

export const sellerRouter = Router();

sellerRouter.get("/overview", requireAuth, requireRole(["seller", "admin"]), getSellerOverview);
sellerRouter.get("/handovers", requireAuth, requireRole(["seller", "admin"]), listSellerHandovers);
sellerRouter.get("/finance", requireAuth, requireRole(["seller", "admin"]), getSellerFinance);
sellerRouter.get("/profile", requireAuth, requireRole(["seller", "admin"]), getSellerProfile);
sellerRouter.get("/subscriptions", requireAuth, requireRole(["seller", "admin"]), getSellerSubscription);
sellerRouter.patch("/profile", requireAuth, requireRole(["seller", "admin"]), updateSellerProfile);
sellerRouter.patch(
  "/profile/password",
  requireAuth,
  requireRole(["seller", "admin"]),
  changeSellerPassword,
);
sellerRouter.get("/payouts", requireAuth, requireRole(["seller", "admin"]), listSellerPayouts);
sellerRouter.post("/payouts/request", requireAuth, requireRole(["seller", "admin"]), requestSellerPayout);
sellerRouter.post("/auctions/:id/cancel", requireAuth, requireRole(["seller", "admin"]), cancelSellerAuction);
sellerRouter.post(
  "/handovers/:transactionId/ready",
  requireAuth,
  requireRole(["seller", "admin"]),
  markSellerHandoverReady,
);

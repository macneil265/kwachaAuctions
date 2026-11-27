import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  getAnalyticsOverview,
  getAuctionPerformance,
  getCategoryPerformance,
  getLeaderboards,
  getReserveDecisionStats,
  getUserGrowth,
} from "./admin.analytics.controller";

export const adminAnalyticsRouter = Router();

adminAnalyticsRouter.use(requireAuth, requireRole(["admin"]));

adminAnalyticsRouter.get("/overview", (req, res) => {
  getAnalyticsOverview(req, res);
});

adminAnalyticsRouter.get("/auctions", (req, res) => {
  getAuctionPerformance(req, res);
});

adminAnalyticsRouter.get("/categories", (req, res) => {
  getCategoryPerformance(req, res);
});

adminAnalyticsRouter.get("/users", (req, res) => {
  getUserGrowth(req, res);
});

adminAnalyticsRouter.get("/leaderboards", (req, res) => {
  getLeaderboards(req, res);
});

adminAnalyticsRouter.get("/reserve-decisions", (req, res) => {
  getReserveDecisionStats(req, res);
});

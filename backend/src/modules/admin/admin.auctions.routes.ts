import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  approveAuction,
  cancelAuction,
  editAuction,
  extendAuction,
  exportAuctionsCsv,
  flagAuction,
  listAuctions,
  listPendingAuctions,
  overrideReserveDecision,
  rejectAuction,
  listBidsForAuction,
} from "./admin.auctions.controller";

export const adminAuctionsRouter = Router();

adminAuctionsRouter.use(requireAuth, requireRole(["admin"]));

adminAuctionsRouter.get("/", (req, res) => {
  listAuctions(req, res);
});

adminAuctionsRouter.get("/export", (req, res) => {
  exportAuctionsCsv(req, res);
});

adminAuctionsRouter.get("/pending", (req, res) => {
  listPendingAuctions(req, res);
});

adminAuctionsRouter.patch("/:id/approve", (req, res) => {
  approveAuction(req, res);
});

adminAuctionsRouter.patch("/:id/reject", (req, res) => {
  rejectAuction(req, res);
});

adminAuctionsRouter.patch("/:id/extend", (req, res) => {
  extendAuction(req, res);
});

adminAuctionsRouter.patch("/:id/edit", (req, res) => {
  editAuction(req, res);
});

adminAuctionsRouter.patch("/:id/flag", (req, res) => {
  flagAuction(req, res);
});

adminAuctionsRouter.patch("/:id/cancel", (req, res) => {
  cancelAuction(req, res);
});

adminAuctionsRouter.patch("/:id/override-reserve", (req, res) => {
  overrideReserveDecision(req, res);
});

adminAuctionsRouter.get("/:id/bids", (req, res) => {
  listBidsForAuction(req, res);
});

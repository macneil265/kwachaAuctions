import { Router } from "express";
import { createRateLimit } from "../auth/auth.rate-limit";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  createAuction,
  decideReserve,
  deleteAuction,
  getAuctionById,
  listAuctionBids,
  listAuctions,
  placeBid,
  relistAuction,
  submitAuctionDraft,
  updateAuction,
} from "./auctions.controller";

export const auctionsRouter = Router();

const publicAuctionReadRateLimit = createRateLimit({
  keyPrefix: "auctions:read",
  limit: 120,
  windowSeconds: 60,
  message: "Too many auction requests. Please slow down.",
});

auctionsRouter.get("/", publicAuctionReadRateLimit, (req, res) => {
  listAuctions(req, res);
});

auctionsRouter.get("/:id", publicAuctionReadRateLimit, (req, res) => {
  getAuctionById(req, res);
});

auctionsRouter.get("/:id/bids", publicAuctionReadRateLimit, (req, res) => {
  listAuctionBids(req, res);
});

auctionsRouter.post("/", requireAuth, requireRole(["seller", "admin"]), (req, res) => {
  createAuction(req, res);
});

auctionsRouter.patch("/:id", requireAuth, requireRole(["seller", "admin"]), (req, res) => {
  updateAuction(req, res);
});

auctionsRouter.post("/:id/submit", requireAuth, requireRole(["seller", "admin"]), (req, res) => {
  submitAuctionDraft(req, res);
});

auctionsRouter.post("/:id/relist", requireAuth, requireRole(["seller", "admin"]), (req, res) => {
  relistAuction(req, res);
});

auctionsRouter.post("/:id/reserve-decision", requireAuth, requireRole(["seller", "admin"]), (req, res) => {
  decideReserve(req, res);
});

auctionsRouter.delete("/:id", requireAuth, requireRole(["seller", "admin"]), (req, res) => {
  deleteAuction(req, res);
});

auctionsRouter.post("/:id/bids", requireAuth, (req, res) => {
  placeBid(req, res);
});

import { Router } from "express";
import { createRateLimit } from "../auth/auth.rate-limit";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { createAuction, getAuctionById, listAuctionBids, listAuctions, placeBid } from "./auctions.controller";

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

auctionsRouter.post("/:id/bids", requireAuth, (req, res) => {
  placeBid(req, res);
});

import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { createAuction, getAuctionById, listAuctionBids, listAuctions, placeBid } from "./auctions.controller";

export const auctionsRouter = Router();

auctionsRouter.get("/", (req, res) => {
  listAuctions(req, res);
});

auctionsRouter.get("/:id", (req, res) => {
  getAuctionById(req, res);
});

auctionsRouter.get("/:id/bids", (req, res) => {
  listAuctionBids(req, res);
});

auctionsRouter.post("/", requireAuth, requireRole(["seller", "admin"]), (req, res) => {
  createAuction(req, res);
});

auctionsRouter.post("/:id/bids", requireAuth, (req, res) => {
  placeBid(req, res);
});

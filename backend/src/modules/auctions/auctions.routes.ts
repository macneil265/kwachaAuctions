import { user_role } from "@prisma/client";
import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { createAuction, getAuctionById, listAuctions } from "./auctions.controller";

export const auctionsRouter = Router();

auctionsRouter.get("/", (req, res) => {
  listAuctions(req, res);
});

auctionsRouter.get("/:id", (req, res) => {
  getAuctionById(req, res);
});

auctionsRouter.post("/", requireAuth, requireRole([user_role.seller, user_role.admin]), (req, res) => {
  createAuction(req, res);
});

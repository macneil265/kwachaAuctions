import { user_role } from "@prisma/client";
import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { approveAuction, listPendingAuctions, rejectAuction } from "./admin.auctions.controller";

export const adminAuctionsRouter = Router();

adminAuctionsRouter.use(requireAuth, requireRole([user_role.admin]));

adminAuctionsRouter.get("/pending", (req, res) => {
  listPendingAuctions(req, res);
});

adminAuctionsRouter.patch("/:id/approve", (req, res) => {
  approveAuction(req, res);
});

adminAuctionsRouter.patch("/:id/reject", (req, res) => {
  rejectAuction(req, res);
});

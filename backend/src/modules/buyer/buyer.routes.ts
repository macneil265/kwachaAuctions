import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  confirmEscrowReceipt,
  createBuyerPaymentSession,
  getBuyerDashboard,
  listTransactionMessages,
  openTransactionDispute,
  sendTransactionMessage,
} from "./buyer.controller";

export const buyerRouter = Router();

buyerRouter.use(requireAuth, requireRole(["buyer", "seller", "admin"]));

buyerRouter.get("/dashboard", (req, res) => {
  getBuyerDashboard(req, res);
});

buyerRouter.post("/auctions/:id/checkout", (req, res) => {
  createBuyerPaymentSession(req, res);
});

buyerRouter.post("/escrow/:id/confirm", (req, res) => {
  confirmEscrowReceipt(req, res);
});

buyerRouter.get(
  "/transactions/:transactionId/messages",
  (req, res) => {
    listTransactionMessages(req, res);
  },
);

buyerRouter.post("/transactions/:transactionId/messages", (req, res) => {
  sendTransactionMessage(req, res);
});

buyerRouter.post("/transactions/:transactionId/dispute", (req, res) => {
  openTransactionDispute(req, res);
});

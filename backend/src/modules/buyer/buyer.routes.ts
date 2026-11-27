import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  changeBuyerPassword,
  confirmEscrowReceipt,
  createBuyerPaymentSession,
  getBuyerDashboard,
  getBuyerProfile,
  listBuyerTransactions,
  listTransactionMessages,
  openTransactionDispute,
  sendTransactionMessage,
  updateBuyerProfile,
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

buyerRouter.get("/profile", (req, res) => {
  getBuyerProfile(req, res);
});

buyerRouter.patch("/profile", (req, res) => {
  updateBuyerProfile(req, res);
});

buyerRouter.patch("/profile/password", (req, res) => {
  changeBuyerPassword(req, res);
});

buyerRouter.get("/transactions", (req, res) => {
  listBuyerTransactions(req, res);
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

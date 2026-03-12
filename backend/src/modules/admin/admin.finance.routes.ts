import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  exportTransactionsCsv,
  getFinanceOverview,
  getRevenueOverview,
  listEscrowRecords,
  listPayouts,
  listTransactions,
  refundTransaction,
  releaseEscrow,
  triggerPayout,
} from "./admin.finance.controller";

export const adminFinanceRouter = Router();

adminFinanceRouter.use(requireAuth, requireRole(["admin"]));

adminFinanceRouter.get("/overview", (req, res) => {
  getFinanceOverview(req, res);
});

adminFinanceRouter.get("/revenue", (req, res) => {
  getRevenueOverview(req, res);
});

adminFinanceRouter.get("/transactions", (req, res) => {
  listTransactions(req, res);
});

adminFinanceRouter.get("/escrow", (req, res) => {
  listEscrowRecords(req, res);
});

adminFinanceRouter.get("/payouts", (req, res) => {
  listPayouts(req, res);
});

adminFinanceRouter.post("/payouts/:id/trigger", (req, res) => {
  triggerPayout(req, res);
});

adminFinanceRouter.post("/escrow/:id/release", (req, res) => {
  releaseEscrow(req, res);
});

adminFinanceRouter.post("/transactions/:id/refund", (req, res) => {
  refundTransaction(req, res);
});

adminFinanceRouter.get("/export", (req, res) => {
  exportTransactionsCsv(req, res);
});

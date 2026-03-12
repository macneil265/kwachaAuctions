import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  listDisputes,
  getDispute,
  ruleDispute,
  requestMoreInfo,
  escalateDispute,
  closeDispute,
} from "./admin.disputes.controller";

export const adminDisputesRouter = Router();

adminDisputesRouter.use(requireAuth, requireRole(["admin"]));

adminDisputesRouter.get("/", (req, res) => {
  listDisputes(req, res);
});

adminDisputesRouter.get("/:id", (req, res) => {
  getDispute(req, res);
});

adminDisputesRouter.post("/:id/request-info", (req, res) => {
  requestMoreInfo(req, res);
});

adminDisputesRouter.post("/:id/rule", (req, res) => {
  ruleDispute(req, res);
});

adminDisputesRouter.post("/:id/escalate", (req, res) => {
  escalateDispute(req, res);
});

adminDisputesRouter.post("/:id/close", (req, res) => {
  closeDispute(req, res);
});

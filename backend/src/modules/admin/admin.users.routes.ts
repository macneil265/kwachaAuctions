import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  banUser,
  getUserProfile,
  getUserSummary,
  listUsers,
  resetBidLimit,
  suspendUser,
  unbanUser,
  unsuspendUser,
  updateUserRoles,
  verifyUser,
  warnUser,
  impersonateUser,
  exportUsersCsv,
} from "./admin.users.controller";

export const adminUsersRouter = Router();

adminUsersRouter.use(requireAuth, requireRole(["admin"]));

adminUsersRouter.get("/", (req, res) => {
  listUsers(req, res);
});

adminUsersRouter.get("/export", (req, res) => {
  exportUsersCsv(req, res);
});

adminUsersRouter.patch("/:id/roles", (req, res) => {
  updateUserRoles(req, res);
});

adminUsersRouter.patch("/:id/verify", (req, res) => {
  verifyUser(req, res);
});

adminUsersRouter.patch("/:id/ban", (req, res) => {
  banUser(req, res);
});

adminUsersRouter.patch("/:id/suspend", (req, res) => {
  suspendUser(req, res);
});

adminUsersRouter.patch("/:id/unsuspend", (req, res) => {
  unsuspendUser(req, res);
});

adminUsersRouter.patch("/:id/unban", (req, res) => {
  unbanUser(req, res);
});

adminUsersRouter.post("/:id/warn", (req, res) => {
  warnUser(req, res);
});

adminUsersRouter.post("/:id/reset-bid-limit", (req, res) => {
  resetBidLimit(req, res);
});

adminUsersRouter.get("/:id/summary", (req, res) => {
  getUserSummary(req, res);
});

adminUsersRouter.get("/:id/profile", (req, res) => {
  getUserProfile(req, res);
});

adminUsersRouter.post("/:id/impersonate", (req, res) => {
  impersonateUser(req, res);
});

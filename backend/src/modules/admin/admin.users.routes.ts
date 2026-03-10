import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { listUsers, updateUserRoles } from "./admin.users.controller";

export const adminUsersRouter = Router();

adminUsersRouter.use(requireAuth, requireRole(["admin"]));

adminUsersRouter.get("/", (req, res) => {
  listUsers(req, res);
});

adminUsersRouter.patch("/:id/roles", (req, res) => {
  updateUserRoles(req, res);
});


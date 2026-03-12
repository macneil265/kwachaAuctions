import { Router } from "express";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { broadcastNotification, listNotifications, sendTargetedNotification } from "./admin.notifications.controller";

export const adminNotificationsRouter = Router();

adminNotificationsRouter.use(requireAuth, requireRole(["admin"]));

adminNotificationsRouter.get("/", (req, res) => {
  listNotifications(req, res);
});

adminNotificationsRouter.post("/broadcast", (req, res) => {
  broadcastNotification(req, res);
});

adminNotificationsRouter.post("/target", (req, res) => {
  sendTargetedNotification(req, res);
});

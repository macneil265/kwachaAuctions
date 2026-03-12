import { Router } from "express";
import { requireAuth } from "../auth/auth.middleware";
import { listUserNotifications, markAllNotificationsRead, markNotificationRead } from "./notifications.controller";

export const notificationsRouter = Router();

notificationsRouter.get("/", requireAuth, listUserNotifications);
notificationsRouter.patch("/read-all", requireAuth, markAllNotificationsRead);
notificationsRouter.patch("/:id/read", requireAuth, markNotificationRead);

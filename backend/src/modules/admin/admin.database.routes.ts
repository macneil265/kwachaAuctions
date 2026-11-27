import { Router } from "express";
import multer from "multer";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { restoreDatabaseBackup, streamDatabaseBackup } from "./admin.database.controller";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 150 * 1024 * 1024 } });

export const adminDatabaseRouter = Router();
adminDatabaseRouter.use(requireAuth, requireRole(["admin"]));

adminDatabaseRouter.get("/backup", streamDatabaseBackup);
adminDatabaseRouter.post("/restore", upload.single("database"), restoreDatabaseBackup);

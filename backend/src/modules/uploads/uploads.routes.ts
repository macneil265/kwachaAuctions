import { Router } from "express";
import multer from "multer";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { uploadListingImages } from "./uploads.controller";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 10,
  },
});

export const uploadsRouter = Router();

uploadsRouter.post("/images", requireAuth, requireRole(["seller", "admin"]), upload.array("images", 10), (req, res) => {
  uploadListingImages(req, res).catch(() => {
    res.status(500).json({ status: "error", message: "Failed to upload images" });
  });
});

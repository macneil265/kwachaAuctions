import { Router } from "express";
import multer from "multer";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { createRateLimit } from "../auth/auth.rate-limit";
import { uploadListingImages } from "./uploads.controller";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 10,
  },
});

export const uploadsRouter = Router();

const uploadRateLimit = createRateLimit({
  keyPrefix: "uploads:images",
  limit: 20,
  windowSeconds: 15 * 60,
  message: "Too many image upload attempts. Please try again later.",
  keyParts: (req) => [req.user?.id],
});

uploadsRouter.post("/images", requireAuth, requireRole(["seller", "admin"]), uploadRateLimit, upload.array("images", 10), (req, res) => {
  uploadListingImages(req, res).catch(() => {
    res.status(500).json({ status: "error", message: "Failed to upload images" });
  });
});

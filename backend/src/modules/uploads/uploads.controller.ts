import { Request, Response } from "express";
import { logger } from "../../core/config/logger";
import { getCloudinary } from "../../core/config/cloudinary";

function uploadBuffer(buffer: Buffer, folder: string): Promise<string> {
  const cloudinary = getCloudinary();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          reject(error ?? new Error("Cloudinary upload failed"));
          return;
        }
        resolve(result.secure_url);
      },
    );
    stream.end(buffer);
  });
}

export async function uploadListingImages(req: Request, res: Response): Promise<void> {
  const files = (req.files ?? []) as Express.Multer.File[];
  if (!files.length) {
    res.status(400).json({ status: "error", message: "No files uploaded. Use field name 'images'." });
    return;
  }

  const allowed = files.filter((file) => file.mimetype.startsWith("image/"));
  if (allowed.length !== files.length) {
    res.status(400).json({ status: "error", message: "Only image files are allowed" });
    return;
  }

  try {
    const urls = await Promise.all(allowed.map((file) => uploadBuffer(file.buffer, "kwacha-auctions/listings")));
    res.status(201).json({
      status: "ok",
      message: "Images uploaded",
      data: {
        urls,
      },
    });
  } catch (error) {
    logger.error("Upload listing images failed", error, { route: "/api/v1/uploads/images" });
    res.status(500).json({ status: "error", message: "Failed to upload images" });
  }
}

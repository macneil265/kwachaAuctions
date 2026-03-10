import { Request, Response } from "express";
import { logger } from "../../core/config/logger";
import { getCloudinary } from "../../core/config/cloudinary";

function isSupportedImageBuffer(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;

  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a;
  const gif = buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a";
  const webp = buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";

  return jpeg || png || gif || webp;
}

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

  const allowed = files.filter((file) => file.mimetype.startsWith("image/") && isSupportedImageBuffer(file.buffer));
  if (allowed.length !== files.length) {
    res.status(400).json({ status: "error", message: "Only valid JPEG, PNG, GIF, or WebP images are allowed" });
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

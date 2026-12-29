import { createHash } from "node:crypto";
import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import { BadRequestError } from "../utils/errors.js";

const router = Router();

const UPLOAD_FOLDERS = {
  "event-banner": "zephyr/events/banners",
  "sponsor-logo": "zephyr/sponsors/logos",
  "club-logo": "zephyr/clubs/logos",
};

router.post("/sign", authenticate, (req, res, next) => {
  try {
    if (!["club", "admin", "platform_admin"].includes(req.auth?.role)) {
      return res.status(403).json({ error: "Admin access required" });
    }

    const assetType = req.body?.assetType;
    const folder = Object.hasOwn(UPLOAD_FOLDERS, assetType)
      ? UPLOAD_FOLDERS[assetType]
      : undefined;
    if (!folder) {
      throw new BadRequestError("Unsupported image asset type");
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
    const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET?.trim() || "";
    if (!cloudName || !apiKey || !apiSecret) {
      return res.status(503).json({ error: "Image uploads are not configured" });
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signedParams = {
      folder,
      timestamp,
      ...(uploadPreset ? { upload_preset: uploadPreset } : {}),
    };
    const signatureBase = Object.entries(signedParams)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`)
      .join("&");
    const signature = createHash("sha1")
      .update(`${signatureBase}${apiSecret}`)
      .digest("hex");

    return res.json({
      cloudName,
      apiKey,
      timestamp,
      folder,
      signature,
      uploadPreset,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;

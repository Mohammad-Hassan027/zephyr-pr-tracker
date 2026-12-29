import { Router } from "express";
import SiteConfig from "../models/SiteConfig.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import { requirePlatformAdmin } from "../middleware/authorize.js";
import { BadRequestError } from "../utils/errors.js";
import {
  getPublishedFestivalTotals,
  preparePublicSiteConfig,
} from "../utils/festival-totals.js";

const router = Router();
const ACTIVE_KEY = "zephyr-active";

// GET /api/site-config - Public published festival configuration
router.get("/", async (_req, res, next) => {
  try {
    const doc = await SiteConfig.findOne({ key: ACTIVE_KEY })
      .select("published")
      .lean();
    const year = Number(doc?.published?.edition?.year) || 2027;
    const festivalTotals = await getPublishedFestivalTotals({
      Club,
      Event,
      year,
    });
    if (!doc || !doc.published) {
      return res.json({
        ok: true,
        source: "default",
        config: null,
        festivalTotals,
      });
    }
    return res.json({
      ok: true,
      source: "database",
      config: preparePublicSiteConfig(doc.published, festivalTotals),
      festivalTotals,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/site-config/admin - Protected platform super-admin view (published + draft)
router.get("/admin", requirePlatformAdmin, async (_req, res, next) => {
  try {
    const doc = await SiteConfig.findOne({ key: ACTIVE_KEY }).lean();
    return res.json({
      ok: true,
      published: doc?.published || null,
      draft: doc?.draft || doc?.published || null,
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/site-config - Save draft and optionally publish immediately (Platform Super Admin only)
router.put("/", requirePlatformAdmin, async (req, res, next) => {
  try {
    const { config, publish = false } = req.body || {};
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      throw new BadRequestError("Valid site configuration object is required");
    }

    const updateDoc = {
      draft: config,
    };

    if (publish) {
      updateDoc.published = config;
    }

    const doc = await SiteConfig.findOneAndUpdate(
      { key: ACTIVE_KEY },
      {
        $set: updateDoc,
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    ).lean();

    return res.json({
      ok: true,
      message: publish
        ? "Site configuration published live"
        : "Draft site configuration saved",
      published: doc.published,
      draft: doc.draft,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/site-config/publish - Publish current draft live (Platform Super Admin only)
router.post("/publish", requirePlatformAdmin, async (req, res, next) => {
  try {
    const doc = await SiteConfig.findOne({ key: ACTIVE_KEY });
    if (!doc || !doc.draft) {
      throw new BadRequestError("No saved draft configuration available to publish");
    }

    doc.published = doc.draft;
    await doc.save();

    return res.json({
      ok: true,
      message: "Draft configuration published",
      published: doc.published,
      draft: doc.draft,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

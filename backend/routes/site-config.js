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

function getEditorIdentity(auth) {
  if (!auth) return { editor: "unknown", editorRole: "unknown" };
  if (auth.role === "platform_admin") {
    return { editor: "platform-admin", editorRole: "platform_admin" };
  }
  return {
    editor: auth.clubSlug || String(auth.clubId || "club-admin"),
    editorRole: auth.role || "club",
  };
}

// GET /api/site-config - Public published festival configuration
router.get("/", async (_req, res, next) => {
  try {
    const doc = await SiteConfig.findOne({ key: ACTIVE_KEY })
      .select("published publishedAt publishedBy updatedAt")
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
        publishedAt: null,
      });
    }
    return res.json({
      ok: true,
      source: "database",
      config: preparePublicSiteConfig(doc.published, festivalTotals),
      festivalTotals,
      publishedAt: doc.publishedAt,
      publishedBy: doc.publishedBy,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/site-config/admin - Protected platform super-admin view (published + draft + audit log)
router.get("/admin", requirePlatformAdmin, async (_req, res, next) => {
  try {
    const doc = await SiteConfig.findOne({ key: ACTIVE_KEY }).lean();
    return res.json({
      ok: true,
      published: doc?.published || null,
      draft: doc?.draft || doc?.published || null,
      publishedAt: doc?.publishedAt || null,
      publishedBy: doc?.publishedBy || null,
      updatedBy: doc?.updatedBy || null,
      updatedAt: doc?.updatedAt || null,
      auditLog: Array.isArray(doc?.auditLog)
        ? [...doc.auditLog].slice(-25).reverse()
        : [],
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/site-config - Save draft and optionally publish immediately (Platform Super Admin only)
router.put("/", requirePlatformAdmin, async (req, res, next) => {
  try {
    const { config, publish = false, summary = "" } = req.body || {};
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      throw new BadRequestError("Valid site configuration object is required");
    }

    const { editor, editorRole } = getEditorIdentity(req.auth);
    const now = new Date();
    const cleanSummary =
      typeof summary === "string" && summary.trim()
        ? summary.trim().slice(0, 240)
        : publish
          ? "Updated and published Zephyr edition configuration"
          : "Saved draft edition configuration";

    const updateDoc = {
      draft: config,
      updatedBy: editor,
    };

    if (publish) {
      updateDoc.published = config;
      updateDoc.publishedAt = now;
      updateDoc.publishedBy = editor;
    }

    const doc = await SiteConfig.findOneAndUpdate(
      { key: ACTIVE_KEY },
      {
        $set: updateDoc,
        $push: {
          auditLog: {
            $each: [
              {
                action: publish ? "published" : "draft_saved",
                editor,
                editorRole,
                summary: cleanSummary,
                timestamp: now,
              },
            ],
            $slice: -50,
          },
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();

    return res.json({
      ok: true,
      message: publish
        ? "Site configuration published live"
        : "Draft site configuration saved",
      published: doc.published,
      draft: doc.draft,
      publishedAt: doc.publishedAt,
      publishedBy: doc.publishedBy,
      updatedBy: doc.updatedBy,
      auditLog: [...(doc.auditLog || [])].slice(-25).reverse(),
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

    const { editor, editorRole } = getEditorIdentity(req.auth);
    const now = new Date();
    doc.published = doc.draft;
    doc.publishedAt = now;
    doc.publishedBy = editor;
    doc.updatedBy = editor;
    doc.auditLog.push({
      action: "published",
      editor,
      editorRole,
      summary:
        typeof req.body?.summary === "string" && req.body.summary.trim()
          ? req.body.summary.trim().slice(0, 240)
          : "Published draft configuration",
      timestamp: now,
    });
    if (doc.auditLog.length > 50) {
      doc.auditLog = doc.auditLog.slice(-50);
    }
    await doc.save();

    return res.json({
      ok: true,
      message: "Draft configuration published",
      published: doc.published,
      draft: doc.draft,
      publishedAt: doc.publishedAt,
      publishedBy: doc.publishedBy,
      auditLog: [...doc.auditLog].slice(-25).reverse(),
    });
  } catch (err) {
    next(err);
  }
});

export default router;

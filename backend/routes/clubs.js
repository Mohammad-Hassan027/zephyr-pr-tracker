import { Router } from "express";
import bcrypt from "bcryptjs";
import Club from "../models/Club.js";
import {
  createSessionToken,
  isValidPlatformAdminPassword,
  requireClub,
  requirePlatformAdmin,
} from "../utils/auth.js";
import {
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} from "../utils/errors.js";

const router = Router();

// POST /api/clubs/signup
router.post("/signup", async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const slug = String(req.body.slug || "").trim().toLowerCase();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!name || !slug || !email || !password) {
      throw new BadRequestError("All fields are required (name, slug, email, password)");
    }

    const existingSlug = await Club.findOne({ slug });
    if (existingSlug) {
      throw new ConflictError("A club with this slug already exists");
    }

    const existingEmail = await Club.findOne({ email });
    if (existingEmail) {
      throw new ConflictError("A club with this email already exists");
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const club = await Club.create({
      name,
      slug,
      email,
      passwordHash,
      status: "pending",
    });

    res.status(201).json({
      message: "Your club registration is pending approval.",
      club: { id: club._id, name: club.name, slug: club.slug, email: club.email, status: club.status },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/clubs/login
router.post("/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!email || !password) {
      throw new BadRequestError("Email and password are required");
    }

    const club = await Club.findOne({ email });
    if (!club) {
      throw new UnauthorizedError("Invalid email or password");
    }

    const validPassword = await bcrypt.compare(password, club.passwordHash);
    if (!validPassword) {
      throw new UnauthorizedError("Invalid email or password");
    }

    if (club.status === "pending") {
      throw new ForbiddenError("Your club is awaiting approval");
    }
    if (club.status === "rejected") {
      throw new ForbiddenError("Your club application was rejected");
    }
    if (club.status !== "approved") {
      throw new ForbiddenError("Your club account is inactive");
    }

    const token = createSessionToken({
      role: "club",
      clubId: club._id,
      clubSlug: club.slug,
      tokenVersion: club.tokenVersion ?? 1,
    });

    res.json({
      token,
      id: club._id,
      slug: club.slug,
      name: club.name,
      email: club.email,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/clubs/logout
// Bumps the club token version, invalidating every outstanding club session.
router.post("/logout", requireClub, async (req, res, next) => {
  try {
    const club = await Club.findById(req.auth.clubId);
    if (club) {
      club.tokenVersion = (club.tokenVersion || 1) + 1;
      await club.save();
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/clubs/platform/login
router.post("/platform/login", (req, res, next) => {
  try {
    const { password } = req.body;
    if (!isValidPlatformAdminPassword(password)) {
      throw new UnauthorizedError("Invalid platform admin password");
    }

    const token = createSessionToken({ role: "platform_admin" });
    res.json({ token });
  } catch (err) {
    next(err);
  }
});

// GET /api/clubs/pending
router.get("/pending", requirePlatformAdmin, async (_req, res, next) => {
  try {
    const pendingClubs = await Club.find({ status: "pending" })
      .select("-passwordHash")
      .sort({ createdAt: -1 });
    res.json(pendingClubs);
  } catch (err) {
    next(err);
  }
});

// GET /api/clubs/platform/all
router.get("/platform/all", requirePlatformAdmin, async (req, res, next) => {
  try {
    const filter = {};
    const status = req.query.status ? String(req.query.status).trim().toLowerCase() : "all";
    if (status !== "all" && ["pending", "approved", "rejected"].includes(status)) {
      filter.status = status;
    }

    if (req.query.q) {
      const q = String(req.query.q).trim();
      filter.$or = [
        { name: { $regex: q, $options: "i" } },
        { slug: { $regex: q, $options: "i" } },
        { email: { $regex: q, $options: "i" } },
      ];
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const [total, clubs] = await Promise.all([
      Club.countDocuments(filter),
      Club.find(filter)
        .select("-passwordHash")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.json({
      items: clubs,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/clubs/:id/approve
router.patch("/:id/approve", requirePlatformAdmin, async (req, res, next) => {
  try {
    const club = await Club.findById(req.params.id);
    if (!club) throw new NotFoundError("Club not found");

    club.status = "approved";
    await club.save();

    res.json({ ok: true, id: club._id, status: club.status });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/clubs/:id/reject
router.patch("/:id/reject", requirePlatformAdmin, async (req, res, next) => {
  try {
    const club = await Club.findById(req.params.id);
    if (!club) throw new NotFoundError("Club not found");

    club.status = "rejected";
    await club.save();

    res.json({ ok: true, id: club._id, status: club.status });
  } catch (err) {
    next(err);
  }
});

// GET /api/clubs/me
router.get("/me", requireClub, async (req, res, next) => {
  try {
    const club = await Club.findById(req.auth.clubId).select("-passwordHash");
    if (!club) throw new NotFoundError("Club not found");
    res.json(club);
  } catch (err) {
    next(err);
  }
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeOptionalString(value, maxLength, fieldLabel) {
  const trimmed = String(value ?? "").trim();
  if (trimmed.length > maxLength) {
    throw new BadRequestError(`${fieldLabel} must be ${maxLength} characters or fewer`);
  }
  return trimmed;
}

function normalizeOptionalUrl(value, fieldLabel) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.length > 500) {
    throw new BadRequestError(`${fieldLabel} must be 500 characters or fewer`);
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestError(`${fieldLabel} must be a valid http:// or https:// URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new BadRequestError(`${fieldLabel} must use http:// or https://`);
  }
  return parsed.toString();
}

function normalizeOptionalEmail(value, fieldLabel) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
    throw new BadRequestError(`${fieldLabel} must be a valid email address`);
  }
  return trimmed;
}

function serializeClubProfile(club) {
  return {
    _id: club._id,
    name: club.name,
    slug: club.slug,
    email: club.email,
    status: club.status,
    shortName: club.shortName || "",
    logoUrl: club.logoUrl || "",
    description: club.description || "",
    category: club.category || "",
    institution: club.institution || "",
    socialLinks: {
      instagram: club.socialLinks?.instagram || "",
      linkedin: club.socialLinks?.linkedin || "",
      website: club.socialLinks?.website || "",
    },
    contactName: club.contactName || "",
    contactRole: club.contactRole || "",
    contactPhone: club.contactPhone || "",
    contactEmail: club.contactEmail || "",
    registrationRules: club.registrationRules || "",
    published: club.published !== false,
    updatedAt: club.updatedAt,
    createdAt: club.createdAt,
  };
}

// PATCH /api/clubs/me
router.patch("/me", requireClub, async (req, res, next) => {
  try {
    const {
      name,
      currentPassword,
      newPassword,
      shortName,
      logoUrl,
      description,
      category,
      institution,
      socialLinks,
      contactName,
      contactRole,
      contactPhone,
      contactEmail,
      registrationRules,
      published,
    } = req.body;
    const club = await Club.findById(req.auth.clubId);
    if (!club) throw new NotFoundError("Club not found");

    if (name !== undefined) {
      const normalizedName = normalizeOptionalString(name, 160, "Club name");
      if (!normalizedName) {
        throw new BadRequestError("Club name cannot be empty");
      }
      club.name = normalizedName;
    }
    if (shortName !== undefined) {
      club.shortName = normalizeOptionalString(shortName, 40, "Short name");
    }
    if (logoUrl !== undefined) {
      club.logoUrl = normalizeOptionalUrl(logoUrl, "Logo URL");
    }
    if (description !== undefined) {
      club.description = normalizeOptionalString(description, 2000, "Description");
    }
    if (category !== undefined) {
      club.category = normalizeOptionalString(category, 80, "Category");
    }
    if (institution !== undefined) {
      club.institution = normalizeOptionalString(institution, 200, "Institution");
    }
    if (socialLinks && typeof socialLinks === "object") {
      club.socialLinks = {
        instagram:
          socialLinks.instagram !== undefined
            ? normalizeOptionalUrl(socialLinks.instagram, "Instagram URL")
            : club.socialLinks?.instagram || "",
        linkedin:
          socialLinks.linkedin !== undefined
            ? normalizeOptionalUrl(socialLinks.linkedin, "LinkedIn URL")
            : club.socialLinks?.linkedin || "",
        website:
          socialLinks.website !== undefined
            ? normalizeOptionalUrl(socialLinks.website, "Website URL")
            : club.socialLinks?.website || "",
      };
    }
    if (contactName !== undefined) {
      club.contactName = normalizeOptionalString(contactName, 120, "Coordinator name");
    }
    if (contactRole !== undefined) {
      club.contactRole = normalizeOptionalString(contactRole, 120, "Coordinator role");
    }
    if (contactPhone !== undefined) {
      club.contactPhone = normalizeOptionalString(contactPhone, 40, "Contact phone");
    }
    if (contactEmail !== undefined) {
      club.contactEmail = normalizeOptionalEmail(contactEmail, "Contact email");
    }
    if (registrationRules !== undefined) {
      club.registrationRules = normalizeOptionalString(
        registrationRules,
        2000,
        "Participation guidelines",
      );
    }
    if (published !== undefined) club.published = Boolean(published);

    if (newPassword) {
      if (!currentPassword) throw new BadRequestError("Current password required");
      const isMatch = await bcrypt.compare(currentPassword, club.passwordHash);
      if (!isMatch) throw new UnauthorizedError("Incorrect current password");
      club.passwordHash = await bcrypt.hash(newPassword, 10);
      // Invalidate all existing sessions after a password change.
      club.tokenVersion = (club.tokenVersion || 1) + 1;
    }
    await club.save();
    res.json({
      ok: true,
      message: "Profile updated successfully",
      club: serializeClubProfile(club),
    });
  } catch (err) {
    next(err);
  }
});

const PUBLIC_CLUB_PROJECTION =
  "name slug shortName logoUrl description category institution socialLinks contactName contactRole contactPhone contactEmail registrationRules published";

// GET /api/clubs
router.get("/", async (_req, res, next) => {
  try {
    const clubs = await Club.find({
      status: "approved",
      published: { $ne: false },
      archived: { $ne: true },
      slug: { $ne: "t", $not: /^presentation-/i },
    })
      .select(PUBLIC_CLUB_PROJECTION)
      .sort({ name: 1 });
    res.json(clubs);
  } catch (err) {
    next(err);
  }
});

// GET /api/clubs/public/:slug
router.get("/public/:slug", async (req, res, next) => {
  try {
    const slug = String(req.params.slug).trim().toLowerCase();
    if (!slug || slug === "t" || /^presentation-/i.test(slug)) {
      throw new NotFoundError("Club not found");
    }
    const club = await Club.findOne({
      slug,
      status: "approved",
      published: { $ne: false },
      archived: { $ne: true },
    }).select(PUBLIC_CLUB_PROJECTION);
    if (!club) throw new NotFoundError("Club not found");
    res.json(club);
  } catch (err) {
    next(err);
  }
});

export default router;

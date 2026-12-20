import mongoose from "mongoose";

const auditEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ["draft_saved", "published", "reset_defaults"],
      required: true,
    },
    editor: { type: String, required: true },
    editorRole: { type: String, default: "organizer" },
    summary: { type: String, default: "" },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const siteConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: "zephyr-active",
    },
    published: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    draft: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: String, default: null },
    updatedBy: { type: String, default: null },
    auditLog: {
      type: [auditEntrySchema],
      default: [],
    },
  },
  { timestamps: true },
);

export default mongoose.models.SiteConfig ||
  mongoose.model("SiteConfig", siteConfigSchema);

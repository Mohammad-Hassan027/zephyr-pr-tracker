import mongoose from "mongoose";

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
  },
  { timestamps: true },
);

export default mongoose.models.SiteConfig ||
  mongoose.model("SiteConfig", siteConfigSchema);

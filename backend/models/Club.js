import mongoose from "mongoose";

const clubSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    shortName: { type: String, default: "", trim: true },
    archived: { type: Boolean, default: false },
    logoUrl: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    category: { type: String, default: "", trim: true },
    institution: {
      type: String,
      default: "Thakur College of Engineering and Technology, Mumbai",
      trim: true,
    },
    socialLinks: {
      instagram: { type: String, default: "", trim: true },
      linkedin: { type: String, default: "", trim: true },
      website: { type: String, default: "", trim: true },
    },
    contactName: { type: String, default: "", trim: true },
    contactRole: { type: String, default: "", trim: true },
    contactPhone: { type: String, default: "", trim: true },
    contactEmail: { type: String, default: "", trim: true },
    registrationRules: { type: String, default: "", trim: true },
    published: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model("Club", clubSchema);

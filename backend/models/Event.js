import mongoose from "mongoose";

const eventSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true },
    shortTitle: { type: String, default: "" },
    description: { type: String, default: "" },
    venue: { type: String, default: "" },
    mapLink: { type: String, default: "" },
    fee: { type: Number, default: 0 },
    date: { type: Date },
    eventType: { type: String, default: "" },
    category: { type: String, default: "" },
    format: { type: String, default: "" },
    chapters: [{ type: String, trim: true }],
    prize: { type: String, default: "" },
    teamSize: { type: String, default: "" },
    eligibility: { type: String, default: "" },
    requiredMaterials: { type: String, default: "" },
    rulesUrl: { type: String, default: "" },
    bannerUrl: { type: String, default: "" },
    bannerAlt: { type: String, default: "" },
    registrationOpensAt: { type: Date, default: null },
    registrationDeadline: { type: Date, default: null },
    expectations: { type: String, default: "" },
    rules: { type: String, default: "" },
    perks: { type: String, default: "" },
    contactInfo: { type: String, default: "" },
    featured: { type: Boolean, default: false },
    sortPriority: { type: Number, default: 100 },
    editionYear: { type: Number, default: 2027 },
    capacity: { type: Number, default: null, min: 0 }, // null = unlimited
    /**
     * Atomic counter of currently approved registrations.
     * Incremented via reserveEventCapacity() and decremented via releaseEventCapacity()
     * using findOneAndUpdate with conditional filters to prevent race conditions.
     *
     * Invariant: 0 <= approvedCount <= capacity (when capacity is not null, unless overridden by admin)
     */
    approvedCount: { type: Number, default: 0, min: 0 },
    waitlistEnabled: { type: Boolean, default: true },
    waitlistedCount: { type: Number, default: 0, min: 0 },
    capacityHistory: [
      {
        action: {
          type: String,
          enum: ["capacity_created", "capacity_updated", "capacity_override"],
          required: true,
        },
        previousCapacity: { type: Number, default: null },
        newCapacity: { type: Number, default: null },
        approvedCountAtChange: { type: Number, default: 0 },
        reason: { type: String, default: "" },
        performedBy: { type: String, default: null },
        isOverride: { type: Boolean, default: false },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    club: { type: mongoose.Schema.Types.ObjectId, ref: "Club", required: true },
    status: {
      type: String,
      enum: ["draft", "open", "closed", "completed"],
      default: "open",
    },
    /**
     * Festival confirmation state for this event. Persisted because the public
     * event API exposes it; UI defaults must not claim confirmation the
     * organizers have not given.
     */
    confirmationStatus: {
      type: String,
      enum: ["confirmed_2027", "pending_2027", "historical_2026"],
      default: "pending_2027",
    },
    published: { type: Boolean, default: true },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true },
);

eventSchema.index({ club: 1, slug: 1 }, { unique: true });
eventSchema.index({ club: 1, status: 1, date: 1 });

/**
 * Pre-save guard: enforce 0 <= approvedCount <= capacity invariant.
 * This is a last-resort safety net; the primary enforcement is done
 * atomically in the repository layer via conditional findOneAndUpdate.
 * Allows approvedCount > capacity only when explicitly flagged as an admin capacity override.
 */
eventSchema.pre("save", function () {
  if (this.approvedCount < 0) {
    this.approvedCount = 0;
  }
  if (this.waitlistedCount < 0) {
    this.waitlistedCount = 0;
  }
  if (
    this.capacity !== null &&
    this.approvedCount > this.capacity &&
    !this.$locals?.allowCapacityOverride
  ) {
    throw new Error(
      `Event capacity invariant violated: approvedCount (${this.approvedCount}) exceeds capacity (${this.capacity})`,
    );
  }
});

export default mongoose.model("Event", eventSchema);

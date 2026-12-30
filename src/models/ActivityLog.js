const mongoose = require("mongoose");

const ActivityLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    level: {
      type: String,
      enum: ["info", "success", "warning", "error"],
      default: "info",
    },

    action: { type: String, required: true }, // login, update_profile, add_asset...
    description: { type: String },

    ip: { type: String },
    userAgent: { type: String },
  },
  { timestamps: true }
);

ActivityLogSchema.index({ userId: 1 });
ActivityLogSchema.index({ action: 1 });
ActivityLogSchema.index({ level: 1 });
ActivityLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model("ActivityLog", ActivityLogSchema);

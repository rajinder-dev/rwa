const mongoose = require("mongoose");

const StateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    country: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Country",
      required: true,
    },
  },
  { timestamps: true }
);

StateSchema.index({ name: 1, country: 1 }, { unique: true });

module.exports = mongoose.model("State", StateSchema);

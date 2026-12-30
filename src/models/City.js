const mongoose = require("mongoose");

const CitySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    state: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "State",
      required: true,
    },
  },
  { timestamps: true }
);

CitySchema.index({ name: 1, state: 1 }, { unique: true });

module.exports = mongoose.model("City", CitySchema);

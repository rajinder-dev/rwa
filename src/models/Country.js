const mongoose = require("mongoose");

const CountrySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    code: { type: String, required: true, unique: true }, // IN, US, UK
    flag: { type: String, required: true }, // 🌍 or URL to PNG
  },
  { timestamps: true }
);

module.exports = mongoose.model("Country", CountrySchema);

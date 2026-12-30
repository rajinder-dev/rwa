const mongoose = require("mongoose");
const { seedAssetCategories } = require("../seed/assetCategories");
const { seedMaster } = require("../seed/master.seed");

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("✅ MongoDB connected successfully");
    await seedAssetCategories();
    // await seedCountries();
    await seedMaster();
    console.log(
      "🌱 Seed: Asset categories and countries inserted successfully"
    );
  } catch (error) {
    console.error("❌ MongoDB connection failed:", error.message);
    process.exit(1); // Stop the server if DB connection fails
  }
};

module.exports = connectDB;

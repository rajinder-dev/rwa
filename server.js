require("dotenv").config();
const express = require("express");
const { startPayoutCron } = require("./src/jobs/payoutCron");
const {
  startPortfolioSnapshotCron,
} = require("./src/jobs/portfolioSnapshotCron");
const { startStakingCron } = require("./src/jobs/stakingCron");
const cors = require("cors");
const path = require("path");
// const { PORT } = require("./src/config");
const connectDB = require("./src/config/db");
const { connectRedis } = require("./src/config/redis");
const authRoutes = require("./src/routes/auth.routes");
const ownerRoutes = require("./src/routes/owner.routes");
const investorRoutes = require("./src/routes/investor.routes");
const secondaryRoutes = require("./src/routes/secondary.routes");
const adminRoutes = require("./src/routes/admin.routes");
const errorHandler = require("./src/middlewares/errorHandler");
const nafathRoutes = require("./src/routes/nafath.routes");
const stripeRoutes = require("./src/routes/stripe.routes");
// const assetRoutes = require("./src/routes/asset.routes");
const walletRoutes = require("./src/routes/walletLink.routes");
const locationRoutes = require("./src/routes/location.routes");
const categoryRoutes = require("./src/routes/category.routes");
const blockchainRoutes = require("./src/routes/blockchain.routes");

const app = express();
app.set("trust proxy", 1);
// Stripe webhook must be mounted before express.json() to keep raw body intact.
app.use("/api/stripe", stripeRoutes);
app.use(express.json());
// app.use("/uploads", express.static(path.join(__dirname, "src", "uploads")));
app.use(
  "/uploads",
  express.static(
    path.join(__dirname, "src", "uploads"),
    // {
    //   setHeaders: (res) => {
    //     res.setHeader("Content-Disposition", "inline");
    //   }
    // }
  ),
);

const allowedOrigins = ["http://localhost:3000", process.env.CLIENT_URL].filter(
  Boolean,
); // Removes undefined if CLIENT_URL is not set

app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "ngrok-skip-browser-warning",
    ],
    credentials: true,
  }),
);

// app.use(
//   cors({
//     origin: ["http://localhost:3000", "https://c2d19c512228.ngrok-free.app"],
//     methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
//     allowedHeaders: [
//       "Content-Type",
//       "Authorization",
//       "ngrok-skip-browser-warning",
//     ],
//   })
// );

const PORT = process.env.PORT || 3000;

app.use("/get", async (req, res) => {
  res.send("Server is up and running");
});
app.use("/api/auth", authRoutes);
app.use("/api/owner", ownerRoutes);
app.use("/api/investor", investorRoutes);
app.use("/api/secondary", secondaryRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/nafath", nafathRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/location", locationRoutes);
app.use("/api/category", categoryRoutes);
app.use("/api/blockchain", blockchainRoutes);

app.use(errorHandler);

(async () => {
  await connectDB();
  await connectRedis();
  startPayoutCron();
  startPortfolioSnapshotCron();
  startStakingCron();
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
})();

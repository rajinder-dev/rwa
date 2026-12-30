const { createClient } = require("redis");

const client = createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379",
});

client.on("connect", () => console.log("✅ Redis connected successfully"));
client.on("error", (err) => console.error("❌ Redis error:", err));

const connectRedis = async () => {
  try {
    if (!client.isOpen) await client.connect();
  } catch (error) {
    console.error("❌ Redis connection failed:", error.message);
    process.exit(1);
  }
};

module.exports = { client, connectRedis };

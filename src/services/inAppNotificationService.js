const Notification = require("../models/Notification");
const { client } = require("../config/redis");

exports.sendInAppNotification = async (
  userId,
  title,
  message,
  type
) => {
  try {
    // Clear cache if notifications are cached in Redis
    const cacheKey = `notifications:${userId}`;
    // Check if notification cache exists
    const cachedNotifications = await client.get(cacheKey);

    // Clear cache only if exists
    if (cachedNotifications) {
      await client.del(cacheKey);
    }

    // Create notification in DB
    const notification = await Notification.create({
      userId,
      title,
      message,
      type,
    });

    return notification;

  } catch (error) {
    console.log("Error sending in-app notification:", error);
    throw error;
  }
};

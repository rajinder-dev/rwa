const User = require("../models/User");
const Notification = require("../models/Notification");
const { sendEmail } = require("./emailService");
const { sendSMS } = require("./smsService");
const { sendInAppNotification } = require("./inAppNotificationService");
const { client } = require("../config/redis");

exports.sendNotificationToUser = async (userId, type, message, title = "") => {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");

  // const allowedTypes = {
  //   payoutUpdates: user.payoutUpdates,
  //   tokenIssuance: user.tokenIssuance,
  //   complianceAlerts: user.complianceAlerts,
  //   propertyUpdates: user.propertyUpdates,
  //   marketingPromotions: user.marketingPromotions,
  // };

  // if (!allowedTypes[type]) {
  //   console.log("❌ This notification type is disabled by user.");
  //   return;
  // }

  // const channels = [];

  // if (user.emailNotifications) channels.push("email");
  // if (user.smsNotifications) channels.push("sms");

  // // Instead of push -> in-app notification
  // if (user.pushNotifications) channels.push("push");

  // // Always store simple/internal notifications
  // channels.push("inApp");

  // for (const channel of channels) {
  //   switch (channel) {
  //     case "email":
  //       await sendEmail(user.email, title || type, message);
  //       break;

  //     case "sms":
  //       await sendSMS(user.mobile, message);
  //       break;

  //     case "push":
  //       await sendInAppNotification(userId, title || type, message, type);
  //       break;
  //   }
  // }

  await sendInAppNotification(userId, title || type, message, type);
  console.log("Notification sent");
  return { success: true, message: "Notification sent" };
};

exports.getMyNotifications = async (req, res) => {
  try {
    const userId = req.user.id;
    let page = parseInt(req.query.page) || 1; // default page = 1
    let limit = parseInt(req.query.limit) || 10; // default limit = 10

    let skip = (page - 1) * limit;
    const [notifications, total, unreadNotifications] = await Promise.all([
      Notification.find({ userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Notification.countDocuments({ userId }),
      Notification.countDocuments({ userId, isRead:false }),
    ]);

    return {
      message: "Notifications fetched successfully",
      data: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / limit),
        notifications,
        unreadNotifications,
      },
    };
  } catch (error) {
    throw new Error(error.message || "User fetching failed.");
  }
};

exports.markNotificationRead = async (req, res) => {
  try {
    const notificationId = req.body.notificationId;
    const userId = req.user.id; // logged-in user

    // Update only user's notification
    const updated = await Notification.findOneAndUpdate(
      { _id: notificationId, userId },
      { $set: { isRead: true } },
      { new: true, projection: { __v: 0 } }
    ).lean();

    if (!updated) {
      throw new Error("Notification not found.");
    }
    return {
      success: true,
      message: "Notification marked as read",
    };
  } catch (err) {
    throw new Error(err.message || "User fetching failed.");
  }
};

exports.markAllNotificationsRead = async (req, res) => {
  try {
    const userId = req.user.id;

    // Bulk update all unread notifications for this user
    const result = await Notification.updateMany(
      { userId, isRead: false },
      { $set: { isRead: true } }
    );

     // Clear cache if notifications are cached in Redis
     const cacheKey = `notifications:${userId}`;
     // Check if notification cache exists
     const cachedNotifications = await client.get(cacheKey);
 
     // Clear cache only if exists
     if (cachedNotifications) {
       await client.del(cacheKey);
     }

    return {
      success: true,
      message: "All notifications marked as read",
      updatedCount: result.modifiedCount,
    };
  } catch (err) {
    throw new Error(err.message || "User fetching failed.");
  }
};

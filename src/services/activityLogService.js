const ActivityLog = require("../models/ActivityLog");
const { ROLES, MESSAGES } = require("../applicationConstants");

exports.createLog = async ({
  userId,
  level = "info",
  action,
  description,
  ip,
  userAgent,
}) => {
  try {
    await ActivityLog.create({
      userId,
      level,
      action,
      description,
      ip,
      userAgent,
    });
  } catch (error) {
    console.log("Activity Log Error:", error.message);
  }
};

exports.getLogs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      userId,
      level,
      action,
      search,
      startDate,
      endDate,
    } = req.query;

    const role = req.user.role;
    if (role !== ROLES.ADMIN) {
      throw new Error(MESSAGES.FORBIDDEN);
    }

    const filter = {};

    if (userId) filter.userId = userId;
    if (level) filter.level = level;
    if (action) filter.action = action;

    if (search) {
      filter.description = { $regex: search, $options: "i" };
    }

    // Date range filter
    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) filter.createdAt.$gte = new Date(startDate);
      if (endDate) filter.createdAt.$lte = new Date(endDate);
    }

    const skip = (page - 1) * limit;

    const [logs, total] = await Promise.all([
      ActivityLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),

      ActivityLog.countDocuments(filter),
    ]);

    return {
      message: "Logs fetched successfully",
      data: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / limit),
        logs,
      },
    };
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch logs",
      error: error.message,
    });
  }
};

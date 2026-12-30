const User = require("../models/User");
const Platform = require("../models/Platform");
const { generateToken, verifyToken } = require("./tokenService");
const {
  MESSAGES,
  TOKEN_TYPES,
  LOGS_LEVEL,
  LOGS_MESSAGES,
  ROLES,
  DOCUMENTS_TYPES,
  MAX_FILE_SIZE,
  STATUS,
} = require("../applicationConstants");
const bcrypt = require("bcryptjs");
const { sendTransactionalEmail: sendEmail } = require("./emailService");
const jwt = require("jsonwebtoken");
const { client } = require("../config/redis");
const logs = require("./activityLogService");

const {
  uploadFileToS3,
  getSignObjectS3,
  deleteFileFromS3,
} = require("../config/aws");
const { sendNotificationToUser } = require("./notificationService");

// ✅ Register function
const register = async (req) => {
  try {
    const {
      firstName,
      lastName,
      phoneNumber,
      email,
      password,
      role,
      country,
      dateOfBirth,
      nationality,
      address,
      city,
      state,
      zipCode,
      idType,
      idNumber,
      privacyPolicy = false,
      accreditedInvestor = false,
      pdplConsent = false,
      newInvestmentOpportunities = false,
      investorType = "",

      ownerType = "",
      primaryAssetType,
      assetsOwned,

      investmentExperience,
      annualIncome,
      netWorth,
      riskTolerance,
      primaryInvestmentGoal,
    } = req.body;

    const files = req.files;

    // Validate all files first
    if (role === ROLES.INVESTOR || role === ROLES.OWNER) {
      // ---- ID Proof ----
      if (!files.idProofDocument?.[0])
        throw new Error("Missing required file: idProofDocument");

      const idDoc = files.idProofDocument[0];

      if (!DOCUMENTS_TYPES.includes(idDoc.mimetype))
        throw new Error(
          "Invalid idProofDocument file type. Only PDF, JPG, JPEG, PNG allowed."
        );

      if (idDoc.size > MAX_FILE_SIZE)
        throw new Error("idProofDocument size must be less than 10 MB.");

      // ---- Address Proof ----
      if (!files.addressProofDocument?.[0])
        throw new Error("Missing required file: addressProofDocument");

      const addressDoc = files.addressProofDocument[0];

      if (!DOCUMENTS_TYPES.includes(addressDoc.mimetype))
        throw new Error(
          "Invalid addressProofDocument file type. Only PDF, JPG, JPEG, PNG allowed."
        );

      if (addressDoc.size > MAX_FILE_SIZE)
        throw new Error("addressProofDocument size must be less than 10 MB.");
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) throw new Error(MESSAGES.EMAIL_ALREADY_EXISTS);

    const userData = {
      firstName,
      lastName,
      phoneNumber,
      email,
      password,
      role,
      country,
      dateOfBirth,
      nationality,
      address,
      city,
      state,
      zipCode,
      idType,
      idNumber,
      privacyPolicy,
      accreditedInvestor,
      pdplConsent,
      newInvestmentOpportunities,
    };
    // Add REGA verification field ONLY for selected roles
    if (role === ROLES.OWNER) {
      userData.verifiedByREGA = false; // insert into DB
    }
    if (role === ROLES.INVESTOR) {
      userData.investorType = investorType;
      userData.investmentExperience = investmentExperience;
      userData.annualIncome = annualIncome;
      userData.netWorth = netWorth;
      userData.riskTolerance = riskTolerance;
      userData.primaryInvestmentGoal = primaryInvestmentGoal;
    }
    if (role === ROLES.OWNER) {
      userData.ownerType = ownerType;
      userData.primaryAssetType = primaryAssetType;
      userData.assetsOwned = assetsOwned;
    }
    if (role === ROLES.INVESTOR || role === ROLES.OWNER) {
      // Upload all files concurrently for performance
      const [idProofDocument, addressProofDocument] = await Promise.all([
        uploadFileToS3({
          fileBuffer: files.idProofDocument[0].buffer,
          fileName: `idProofDocument_${Date.now()}_${
            files.idProofDocument[0].originalname
          }`,
          folder: `id_proof`,
        }),
        uploadFileToS3({
          fileBuffer: files.addressProofDocument[0].buffer,
          fileName: `addressProofDocument_${Date.now()}_${
            files.addressProofDocument[0].originalname
          }`,
          folder: `address_proof`,
        }),
      ]);
      userData.idProofDocument = idProofDocument;
      userData.addressProofDocument = addressProofDocument;
    }

    const user = await User.create(userData);

    if (!user) throw new Error(MESSAGES.USER_CREATION_FAILED);

    // const token = await generateToken(user);

    // const userResponse = {
    //   id: user._id,
    //   firstName: user.firstName,
    //   lastName: user.lastName,
    //   email: user.email,
    //   role: user.role,
    //   phoneNumber: user.phoneNumber,
    //   country: user.country,
    // };

    await client.set(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${user._id}`,
      JSON.stringify(user)
    );
    const logPayload = {
      userId: user._id,
      level: LOGS_LEVEL.SUCCESS,
      action: "Register",
      description:
        `${LOGS_MESSAGES[role]} registered successfully` ||
        "User registered successfully",
      ip: req.clientInfo?.ip || req.ip,
      userAgent: req.clientInfo?.userAgent || req.headers["user-agent"],
    };
    await logs.createLog(logPayload);

    await Promise.all([
        sendEmail({
        to: user.email,
        subject: "Tokenitize Account Registration",
        text: `Your account has been created successfully. We're verifying your information with our admin team.`,
      
      }).catch((err) => {
        console.log("Error sending email to user while registering", err);
      }),

      sendNotificationToUser(user._id, "Register", "Your account has been created successfully. We're verifying your information with our admin team.", "Account Registered"),
    ]);

    return {
      userId: user._id.toString(),
      message: MESSAGES.USER_CREATED,
    };
  } catch (error) {
    throw new Error(error.message || "User registration failed.");
  }
};

// ✅ Login function
const login = async (req) => {
  const { email, password, role } = req.body;
  const user = await User.findOne({ email, role }).select("+password");
  if (!user) throw new Error(MESSAGES.INVALID_CREDENTIALS);

  // if (!user.verifiedByAdmin) {
  //   throw new Error(MESSAGES.UNDER_REVIEW);
  // }

  if (user.status === STATUS.INACTIVE) {
    throw new Error(MESSAGES.INACTIVE);
  }

  if (user.status === STATUS.SUSPENDED) {
    throw new Error(MESSAGES.SUSPENDED);
  }

  // If account is locked
  if (user.isLocked()) {
    throw new Error(MESSAGES.ACCOUNT_LOCKED);
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    const platformData = await Platform.findOne({}, { maxLoginAttempts: 1 });
    const maxAttempts = platformData.maxLoginAttempts;
    await user.incrementLoginAttempts(maxAttempts);
    const logPayload = {
      userId: user._id,
      level: LOGS_LEVEL.WARNING,
      action: "Login",
      description:
        `${LOGS_MESSAGES[user.role]} failed login` || "User failed login",
      ip: req.clientInfo?.ip || req.ip,
      userAgent: req.clientInfo?.userAgent || req.headers["user-agent"],
    };
    await logs.createLog(logPayload);
    throw new Error(MESSAGES.INVALID_CREDENTIALS);
  }
  user.loginAttempts = 0;
  user.lockUntil = undefined;
  await user.save();

  const token = await generateToken(user);

  const safeUser = {
    id: user._id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,
  };
  const logPayload = {
    userId: user._id,
    level: LOGS_LEVEL.INFO,
    action: "Login",
    description:
      `${LOGS_MESSAGES[user.role]} login success` || "User login success",
    ip: req.clientInfo?.ip || req.ip,
    userAgent: req.clientInfo?.userAgent || req.headers["user-agent"],
  };
  await logs.createLog(logPayload);

  // await sendNotificationToUser(user._id, "payoutUpdates", "test", "test one");
  return {
    message: MESSAGES.LOGIN_SUCCESS,
    data: safeUser,
    token,
  };
};

const forgotPassword = async (req) => {
  const { email, role } = req.body;
  const user = await User.findOne({ email, role });
  let userRole = "User";
  if (role === ROLES.INVESTOR) userRole = "Investor";
  if (role === ROLES.OWNER) userRole = "Owner";
  // if (role === ROLES.ADMIN) userRole = ROLES.ADMIN;
  if (!user) throw new Error(`${userRole} with email ${email} not found`);

  // Create password reset token
  const resetToken = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
    expiresIn: "15m",
  });

  const resetLink = `${process.env.CLIENT_URL}/reset-password/${resetToken}?role=${role}`;

  // Send email (using your utility)
  await Promise.all([
    sendEmail({
    to: email,
    subject: "Password Reset Request",
    text: `Click here to reset your password: ${resetLink}`,
  }).catch((err) => {
    console.log("Error sending email to user while resetting password", err);
  }),
]);

  return { message: "Reset link sent successfully" };
};

const resetPassword = async (req, token, newPassword) => {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (!user) throw new Error("User not found");

    user.password = newPassword;
    await user.save();

    const logPayload = {
      userId: user._id,
      level: LOGS_LEVEL.INFO,
      action: "Forgot",
      description:
        `${LOGS_MESSAGES[user.role]} changed password` ||
        "User changed password",
      ip: req.clientInfo?.ip || req.ip,
      userAgent: req.clientInfo?.userAgent || req.headers["user-agent"],
    };
    await logs.createLog(logPayload);

    return { message: "Password reset successful" };
  } catch (err) {
    throw new Error("Invalid or expired token");
  }
};

const logout = async (req) => {
  try {
    const token = req.token;
    if (!token) return error(res, "Token missing", 400);
    // Verify and decode token
    const decoded = await verifyToken(token);
    if (!decoded || !decoded.exp) throw new Error("Invalid token");

    const expiry = decoded.exp; // UNIX timestamp (seconds)
    const ttl = expiry - Math.floor(Date.now() / 1000); // remaining lifetime

    if (ttl > 0) {
      await client.setEx(
        `${TOKEN_TYPES.RWA_BLACKLIST}${token}`,
        ttl,
        "blacklisted"
      );
    }
    const logPayload = {
      userId: decoded._id,
      level: LOGS_LEVEL.INFO,
      action: "Forgot",
      description: `${LOGS_MESSAGES[req.user.role]} Logout` || "User Logout",
      ip: req.clientInfo?.ip || req.ip,
      userAgent: req.clientInfo?.userAgent || req.headers["user-agent"],
    };
    await logs.createLog(logPayload);
    return { success: true, message: MESSAGES.LOGOUT_SUCCESS };
  } catch (err) {
    console.log("Logout error:", err.message);
    throw new Error("Invalid or expired token");
  }
};

const checkEmailAlreadyExists = async (req) => {
  const { email, role } = req.query;
  const user = await User.findOne({ email });
  if (user) return { message: "Email already exists" , success: false};
  return { message: "Email is available" , success: true};
};

// Export all functions together
module.exports = {
  register,
  login,
  forgotPassword,
  resetPassword,
  logout,
  checkEmailAlreadyExists,
};

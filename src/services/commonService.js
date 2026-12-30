const User = require("../models/User");
const { client } = require("../config/redis");
const VaraVerification = require("../models/VaraVerification");
const {
  MESSAGES,
  FAQ,
  PLATFORM_ALLOWED_FIELDS,
  TOKEN_TYPES,
  DOCUMENTS_TYPES,
  MAX_FILE_SIZE,
  VERIFICATION_STATUS,
  ROLES,
} = require("../applicationConstants");
const Platform = require("../models/Platform");
const api = require("../utils/nafathApi");
const {
  uploadFileToS3,
  getSignObjectS3,
  deleteFileFromS3,
} = require("../config/aws");

// ✅ Register function
const myProfile = async (req) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId).select("-password").lean();
    let varaDetails = null;
    if(user.role === ROLES.OWNER){
      const vara = await VaraVerification.findOne({ userId: user._id }).lean();
      if(vara){
        varaDetails = {
          varaId: vara._id,
          varaPassportNumber: vara.passportNumber,
          varaCryptoWalletAddress: vara.cryptoWalletAddress,
          varaSourceOfFunds: vara.sourceOfFunds,
          varaTradingExperience: vara.tradingExperience,
          varaPassportDoc: vara.passportDoc,
          varaProofOfFundsDoc: vara.proofOfFundsDoc,
          varaProofOfAddressDoc: vara.proofOfAddressDoc,
          varaVerifiedAt: vara.verifiedAt,
          varaStatus: vara.status,
          varaRejectionReason: vara.rejectionReason,
          varaFilesNeedToBeUpdated: vara.filesNeedToBeUpdated,
          varaCreatedAt: vara.createdAt,
          varaUpdatedAt: vara.updatedAt,
        };
        if(vara.passportDoc) varaDetails.varaPassportDoc = (await getSignObjectS3(vara.passportDoc)).signedUrl;
        if(vara.proofOfFundsDoc) varaDetails.varaProofOfFundsDoc = (await getSignObjectS3(vara.proofOfFundsDoc)).signedUrl;
        if(vara.proofOfAddressDoc) varaDetails.varaProofOfAddressDoc = (await getSignObjectS3(vara.proofOfAddressDoc)).signedUrl;
      }
    }
    if (user.idProofDocument) {
      user.idProofDocument = (
        await getSignObjectS3(user.idProofDocument)
      ).signedUrl;
    }
    if (user.addressProofDocument) {
      user.addressProofDocument = (
        await getSignObjectS3(user.addressProofDocument)
      ).signedUrl;
    }

    if (!user) {
      return new Error(MESSAGES.USER_NOT_FOUND || "User not found");
    }
    if(varaDetails){
      user.varaDetails = varaDetails;
    }

    return {
      message: MESSAGES.USER_FETCHED || "User fetched successfully",
      data: user,
    };
  } catch (error) {
    throw new Error(error.message || "User fetching failed.");
  }
};

const changeMyPassword = async (req) => {
  try {
    const userId = req.user.id;
    const { currentPassword, newPassword } = req.body;

    const user = await User.findById(userId).select("+password");
    if (!user) {
      throw new Error(MESSAGES.USER_NOT_FOUND || "User not found");
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      throw new Error(MESSAGES.PASSWORD_NOT_MATCH || "Invalid credentials");
    }

    user.password = newPassword;
    await user.save();

    return {
      message: MESSAGES.PASSWORD_RESET_SUCCESS || "Password reset successfully",
    };
  } catch (error) {
    throw new Error(error.message || "Password reset failed.");
  }
};

const updateMyProfileSettings = async (req) => {
  try {
    const userId = req.user.id;
    const data = req.body;

    const user = await User.findById(userId);

    if (!user) {
      throw new Error("User not found");
    }

    // If email is being updated → check for duplicate
    if (data.email && data.email !== user.email) {
      const exists = await User.findOne({ email: data.email });
      if (exists) {
        throw new Error("Email already exists");
      }
    }

    // Update fields dynamically
    Object.keys(data).forEach((key) => {
      user[key] = data[key];
    });

    await user.save();

    // Convert to plain object to remove mongoose metadata
    const updatedUser = user.toObject();

    // Update Redis cache with new details
    await client.set(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${updatedUser._id}`,
      JSON.stringify(updatedUser)
    );

    return {
      message: MESSAGES.PROFILE_UPDATED || "profile updated successfully",
    };
  } catch (error) {
    console.log(error);
    throw new Error(error.message || "Password reset failed.");
  }
};

const faq = async (req) => {
  return {
    message: MESSAGES.FAQ_GET_SUCCESS,
    FAQ,
  };
};

const platformSettings = async (req) => {
  try {
    const settings = await Platform.findOne();
    if (!settings) {
      return new Error(MESSAGES.USER_NOT_FOUND || "Settings not found");
    }
    // Pick only allowed fields
    const filtered = {};
    PLATFORM_ALLOWED_FIELDS.forEach((field) => {
      if (settings[field] !== undefined) {
        filtered[field] = settings[field];
      }
    });
    return {
      message: MESSAGES.DATA_GET_SUCCESS || "Data get successfully",
      data: filtered,
    };
  } catch (error) {
    throw new Error(error.message || "User fetching failed.");
  }
};

const startNafath = async (req) => {
  try {
    const { idNumber } = req.body;
    const payload = {
      id: idNumber,
      action: "Login",
    };
    const { data } = await api.post("/mfa/request", payload);
    return data;
  } catch (err) {
    throw new Error(err.response?.data || err.message);
  }
};

const checkStatus = async (req) => {
  try {
    const { transId } = req.body;
    const userId = req.user.id;
    const payload = { transId };
    const { data } = await api.post("/mfa/request/status", payload);
    const user = await User.findById(userId);
    if (!user) {
      throw new Error("User not found");
    }
    user.nafathStatus = data.status;
    user.nafathTransId = transId;
    if (data.status === "SUCCESS") {
      user.verifiedByNafath = true;
      user.nafathVerifiedAt = new Date();
    }
    await user.save();

    // Convert to plain object to remove mongoose metadata
    const updatedUser = user.toObject();

    // Update Redis cache with new details
    await client.set(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${updatedUser._id}`,
      JSON.stringify(updatedUser)
    );

    return data; // APPROVED / REJECTED / PENDING
  } catch (err) {
    throw new Error(err.response?.data || err.message);
  }
};

const validateProofFile = (file, label) => {
  if (!DOCUMENTS_TYPES.includes(file.mimetype)) {
    throw new Error(
      `Invalid ${label} file type. Only PDF, JPG, JPEG, PNG allowed.`
    );
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`${label} size must be less than 10 MB.`);
  }
};

/** Replace ID and/or address proof for the logged-in user (same rules as registration uploads). */
const updateNafathProofDocuments = async (req) => {
  try {
    const userId = req.user.id;
    const files = req.files || {};
    const idFile = files.idProofDocument?.[0];
    const addressFile = files.addressProofDocument?.[0];

    if (!idFile && !addressFile) {
      throw new Error(
        "Provide at least one file: idProofDocument and/or addressProofDocument"
      );
    }

    const user = await User.findById(userId);
    if (!user) {
      throw new Error("User not found");
    }
    if(user.verifiedByNafath){
      throw new Error("User is already verified by Nafath. Please contact support if you need to update your documents.");
    }

    if (idFile) validateProofFile(idFile, "idProofDocument");
    if (addressFile) validateProofFile(addressFile, "addressProofDocument");

    if (idFile) {
      if (user.idProofDocument) {
        try {
          await deleteFileFromS3(user.idProofDocument);
        } catch (_) {
          /* best-effort cleanup */
        }
      }
      user.idProofDocument = await uploadFileToS3({
        fileBuffer: idFile.buffer,
        fileName: `idProofDocument_${Date.now()}_${idFile.originalname}`,
        folder: "id_proof",
      });
    }

    if (addressFile) {
      if (user.addressProofDocument) {
        try {
          await deleteFileFromS3(user.addressProofDocument);
        } catch (_) {
          /* best-effort cleanup */
        }
      }
      user.addressProofDocument = await uploadFileToS3({
        fileBuffer: addressFile.buffer,
        fileName: `addressProofDocument_${Date.now()}_${addressFile.originalname}`,
        folder: "address_proof",
      });
    }

    if(user.nafathStatus === VERIFICATION_STATUS[3]){
      user.nafathStatus = VERIFICATION_STATUS[0];
      user.nafathVerifiedAt = null;
      user.nafathRejectionReason = null;
      user.nafathFilesNeedToBeUpdated = [];
    }

    await user.save();
    const updatedUser = user.toObject();
    if (updatedUser.password) delete updatedUser.password;
    await client.set(
      `${TOKEN_TYPES.RWA_USER_DETAILS}${updatedUser._id}`,
      JSON.stringify(updatedUser)
    );

    return {
      message: "Nafath proof documents updated successfully",
      data: {
        idProofUpdated: Boolean(idFile),
        addressProofUpdated: Boolean(addressFile),
      },
    };
  } catch (error) {
    throw new Error(error.message || "Failed to update proof documents.");
  }
};

module.exports = {
  myProfile,
  changeMyPassword,
  updateMyProfileSettings,
  faq,
  platformSettings,
  startNafath,
  checkStatus,
  updateNafathProofDocuments,
};

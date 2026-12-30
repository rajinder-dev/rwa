const mongoose = require("mongoose");
const User = require("../models/User");
const { MESSAGES, TOKEN_TYPES, ASSET_CATEGORIES, VERIFICATION_STATUS, VERIFICATION_TYPES, VERIFICATION_TEXT, KYC, ROLES, ASSET_VERIFICATION_STATUS, MAX_FILE_SIZE } = require("../applicationConstants");
const Notification = require("../models/Notification");
const VaraVerification = require("../models/VaraVerification");
const Asset = require("../models/Asset");
const Investment = require("../models/Investment");
const AssetCategory = require("../models/Category");
const Country = require("../models/Country");
const State = require("../models/State");
const City = require("../models/City");
const { createAssetSchema } = require("../validations/assetValidations");
const notificationService = require("../services/notificationService");
const RegaVerification = require("../models/RegaVerification");
const { client } = require("../config/redis");

const {
  uploadFileToS3,
  getSignObjectS3,
  deleteFileFromS3,
} = require("../config/aws");

const { signFile, signFileArray } = require("../commonFunctions");
const { sendTransactionalEmail: sendEmail } = require("./emailService");
const { sendNotificationToUser } = require("./notificationService");
const { getStripeClient } = require("../config/stripe");

// ✅ Register function
const getMyNotifications = async (req, res) => {
  try {
    return await notificationService.getMyNotifications(req, res);
    // let page = parseInt(req.query.page) || 1; // default page = 1
    // let limit = parseInt(req.query.limit) || 10; // default limit = 10

    // let skip = (page - 1) * limit;

    // const notifications = await Notification.find({ userId: req.user.id })
    //   .sort({ createdAt: -1 })
    //   .skip(skip)
    //   .limit(limit);

    // const total = await Notification.countDocuments({ userId: req.user.id });
    // return {
    //   message: "Notifications fetched successfully",
    //   data: {
    //     total,
    //     page: Number(page),
    //     limit: Number(limit),
    //     pages: Math.ceil(total / limit),
    //     notifications,
    //   },
    // };
  } catch (error) {
    throw new Error(error.message || "User fetching failed.");
  }
};

const markNotificationRead = async (req, res) => {
  try {
    return await notificationService.markNotificationRead(req, res);
    // const notificationId = req.body.notificationId;
    // const userId = req.user.id; // logged-in user

    // // Update only user's notification
    // const updated = await Notification.findOneAndUpdate(
    //   { _id: notificationId, userId },
    //   { $set: { isRead: true } },
    //   { new: true, projection: { __v: 0 } }
    // ).lean();

    // if (!updated) {
    //   throw new Error("Notification not found.");
    // }

    // return {
    //   success: true,
    //   message: "Notification marked as read",
    // };
  } catch (err) {
    throw new Error(err.message || "User fetching failed.");
  }
};

const markAllNotificationsRead = async (req, res) => {
  try {
    return await notificationService.markAllNotificationsRead(req, res);
    // const userId = req.user.id;

    // // Bulk update all unread notifications for this user
    // const result = await Notification.updateMany(
    //   { userId, isRead: false },
    //   { $set: { isRead: true } }
    // );

    // return {
    //   success: true,
    //   message: "All notifications marked as read",
    //   updatedCount: result.modifiedCount,
    // };
  } catch (err) {
    throw new Error(err.message || "User fetching failed.");
  }
};

const varaVerificationDetails = async (req, res) => {
  try {
    const { userId, role } = req.body;
    if (role !== ROLES.OWNER) {
      throw new Error("You are not Authorized");
    }
    const exists = await VaraVerification.findOne({ userId });
    if (exists) {
      throw new Error("Verification request already exists");
    }

    const {
      passportNumber,
      cryptoWalletAddress,
      sourceOfFunds,
      tradingExperience,
    } = req.body;

    const files = req.files;

    if (!passportNumber || !cryptoWalletAddress || !sourceOfFunds) {
      throw new Error("Missing required fields");
    }
    // Validate all files first
    if (!files.passportDoc?.[0])
      throw new Error("Missing required file: passportDoc");
    if (!files.proofOfFundsDoc?.[0])
      throw new Error("Missing required file: proofOfFundsDoc");
    if (!files.proofOfAddressDoc?.[0])
      throw new Error("Missing required file: proofOfAddressDoc");

    if (files.passportDoc[0].size > MAX_FILE_SIZE)
      throw new Error("passportDoc size must be less than 10 MB.");
    if (files.proofOfFundsDoc[0].size > MAX_FILE_SIZE)
      throw new Error("proofOfFundsDoc size must be less than 10 MB.");
    if (files.proofOfAddressDoc[0].size > MAX_FILE_SIZE)
      throw new Error("proofOfAddressDoc size must be less than 10 MB.");

    // Upload all files concurrently for performance
    const [passportDoc, proofOfFundsDoc, proofOfAddressDoc] = await Promise.all(
      [
        uploadFileToS3({
          fileBuffer: files.passportDoc[0].buffer,
          fileName: `passportDoc_${files.passportDoc[0].originalname}`,
          folder: `vara/${userId}`,
        }),
        uploadFileToS3({
          fileBuffer: files.proofOfFundsDoc[0].buffer,
          fileName: `proofOfFundsDoc_${files.proofOfFundsDoc[0].originalname}`,
          folder: `vara/${userId}`,
        }),
        uploadFileToS3({
          fileBuffer: files.proofOfAddressDoc[0].buffer,
          fileName: `proofOfAddressDoc_${files.proofOfAddressDoc[0].originalname}`,
          folder: `vara/${userId}`,
        }),
      ]
    );

    // Save to DB
    await VaraVerification.create({
      userId,
      passportNumber,
      cryptoWalletAddress,
      sourceOfFunds,
      tradingExperience: tradingExperience || "",
      passportDoc: passportDoc,
      proofOfFundsDoc: proofOfFundsDoc,
      proofOfAddressDoc: proofOfAddressDoc,
    });

    return {
      success: true,
      message: "VARA verification submitted",
    };
  } catch (error) {
    throw new Error(error.message || "Vara verification submission failed.");
  }
};
const updateVaraVerificationDocument = async (req, res) => {
  try {
    const userId = req.user.id;

    const verificationRecord = await VaraVerification.findOne({ userId });
    if (!verificationRecord) {
      throw new Error("Vara verification record not found");
    }
    if (verificationRecord.status === VERIFICATION_STATUS[1]) {
      throw new Error("Vara verification is already approved. Please contact support if you need to update your documents.");
    }

    const {
      passportNumber,
      cryptoWalletAddress,
      sourceOfFunds,
      tradingExperience,
    } = req.body;
    const files = req.files;

    let updateData = {};

    // Update only keys that exist in request body
    if (passportNumber) updateData.passportNumber = passportNumber;
    if (cryptoWalletAddress)
      updateData.cryptoWalletAddress = cryptoWalletAddress;
    if (sourceOfFunds) updateData.sourceOfFunds = sourceOfFunds;
    if (tradingExperience) updateData.tradingExperience = tradingExperience;

    // File configuration mapping
    const fileMappings = [
      { key: "passportDoc", prefix: "passportDoc" },
      { key: "proofOfFundsDoc", prefix: "proofOfFundsDoc" },
      { key: "proofOfAddressDoc", prefix: "proofOfAddressDoc" },
    ];

    for (const mapping of fileMappings) {
      const file = files?.[mapping.key]?.[0];
      if (file) {
        // Remove old file
        await deleteFileFromS3(verificationRecord[mapping.key]);

        // Upload new file
        const uploadedPath = await uploadFileToS3({
          fileBuffer: file.buffer,
          fileName: `${mapping.prefix}_${file.originalname}`,
          folder: `vara/${userId}`,
        });

        updateData[mapping.key] = uploadedPath; // add only if file exists
      }
    }
    if (verificationRecord.status === VERIFICATION_STATUS[3]) {
      updateData.status = VERIFICATION_STATUS[0];
      updateData.verifiedAt = null;
      updateData.rejectionReason = null;
      updateData.filesNeedToBeUpdated = [];
    }

    // If nothing to update
    if (Object.keys(updateData).length === 0) {
      throw new Error("No fields provided for update");
    }
    await Promise.all([
      VaraVerification.findOneAndUpdate(
        { userId },
        { $set: updateData },
        { new: true }
      ),
      User.findByIdAndUpdate(
        userId,
        { $set: { verifiedByVARA: VERIFICATION_STATUS[0] } },
        { new: true }
      )
    ]);
    return {
      success: true,
      message: "Vara verification updated successfully",
    };
  } catch (error) {
    throw new Error(error.message || "Vara verification update failed.");
  }
};

// -------------------------------------------------------
// CREATE ASSET
// -------------------------------------------------------
// const create_Asset = async (req) => {
//   try {
//     const data = JSON.parse(req.body.data); // All JSON data comes as string in form-data
//     const userId = req.user.id;
//     data.createdBy = userId;

//     const files = req.files;

//     // ---------------------------
//     // Validate category
//     // ---------------------------
//     const category = await AssetCategory.findById(data.assetCategory);
//     if (!category) throw new Error("Invalid asset category");

//     // ---------------------------
//     // Validate address
//     // ---------------------------
//     const address = data.basicInfo?.comlpleteAddress;
//     if (!address) throw new Error("Address details are required");

//     const country = await Country.findById(address.country);
//     if (!country) throw new Error("Invalid country ID");

//     const state = await State.findOne({ _id: address.state, country: address.country });
//     if (!state) throw new Error("Invalid state ID OR state does not belong to country");

//     const city = await City.findOne({ _id: address.city, state: address.state });
//     if (!city) throw new Error("Invalid city ID OR city does not belong to state");

//     // ---------------------------
//     // Real Estate specific fields
//     // ---------------------------
//     if (category.name === "Real Estate") {
//       if (!data.basicInfo.propertySpecifications?.propertyType) {
//         throw new Error("propertyType is required for Real Estate category");
//       }
//       if (data.basicInfo.featuresAndAmenities) {
//         data.basicInfo.featuresAndAmenities = data.basicInfo.featuresAndAmenities.filter(f => f);
//       }
//     } else {
//       if (data.basicInfo.propertySpecifications) delete data.basicInfo.propertySpecifications;
//       if (data.basicInfo.featuresAndAmenities) delete data.basicInfo.featuresAndAmenities;
//     }

//     // ---------------------------
//     // Upload files
//     // ---------------------------
//     // Asset Images
//     if (!files.mainImage?.[0]) throw new Error("Main image is required");
//     data.assetImages = data.assetImages || {};
//     const mainImage = await uploadFileToS3({
//       fileBuffer: files.mainImage[0].buffer,
//       fileName: `mainImage_${files.mainImage[0].originalname}`,
//       folder: `assets/${userId}`,
//     });
//     data.assetImages.mainImage = {
//       fileUrl: mainImage,
//       fileType: files.mainImage[0].originalname.split(".").pop(),
//       fileSize: files.mainImage[0].size,
//     };

//     if (files.galleryImages?.length) {
//       data.assetImages.galleryImages = await Promise.all(
//         files.galleryImages.map(async (file, idx) => {
//           const uploaded = await uploadFileToS3({
//             fileBuffer: file.buffer,
//             fileName: `galleryImage_${idx}_${file.originalname}`,
//             folder: `assets/${userId}`,
//           });
//           return {
//             fileUrl: uploaded,
//             fileType: file.originalname.split(".").pop(),
//             fileSize: file.size,
//           };
//         })
//       );
//     }

//     // SPV Documents
//     if (!files.spvDocuments?.length) throw new Error("At least one SPV document is required");
//     data.spvDetails = data.spvDetails || {};
//     data.spvDetails.spvDocuments = await Promise.all(
//       files.spvDocuments.map(async (file, idx) => {
//         const uploaded = await uploadFileToS3({
//           fileBuffer: file.buffer,
//           fileName: `spvDocument_${idx}_${file.originalname}`,
//           folder: `assets/${userId}`,
//         });
//         return {
//           documentName: file.originalname,
//           fileUrl: uploaded,
//           fileType: file.originalname.split(".").pop(),
//           fileSize: file.size,
//         };
//       })
//     );

//     // Financial Details - valuation report
//     if (!files.valuationReport?.[0]) throw new Error("Valuation report is required");
//     const valuationReport = await uploadFileToS3({
//       fileBuffer: files.valuationReport[0].buffer,
//       fileName: `valuationReport_${files.valuationReport[0].originalname}`,
//       folder: `assets/${userId}`,
//     });
//     data.financialDetails = data.financialDetails || {};
//     data.financialDetails.valuationReport = {
//       fileUrl: valuationReport,
//       fileType: files.valuationReport[0].originalname.split(".").pop(),
//       fileSize: files.valuationReport[0].size,
//     };

//     // Documentation
//     data.documentation = data.documentation || {};
//     if (!files.regaCertificate?.[0]) throw new Error("Rega certificate is required");
//     const rega = await uploadFileToS3({
//       fileBuffer: files.regaCertificate[0].buffer,
//       fileName: `regaCertificate_${files.regaCertificate[0].originalname}`,
//       folder: `assets/${userId}`,
//     });
//     data.documentation.regaCertificate = {
//       fileUrl: rega,
//       fileType: files.regaCertificate[0].originalname.split(".").pop(),
//       fileSize: files.regaCertificate[0].size,
//     };

//     if (files.legalDocuments?.length) {
//       data.documentation.legalDocuments = await Promise.all(
//         files.legalDocuments.map(async (file, idx) => {
//           const uploaded = await uploadFileToS3({
//             fileBuffer: file.buffer,
//             fileName: `legalDocument_${idx}_${file.originalname}`,
//             folder: `assets/${userId}`,
//           });
//           return {
//             fileUrl: uploaded,
//             fileType: file.originalname.split(".").pop(),
//             fileSize: file.size,
//           };
//         })
//       );
//     }

//     // ---------------------------
//     // Create Asset
//     // ---------------------------
//     const asset = await Asset.create(data);
//     return asset;
//   } catch (err) {
//     throw new Error(err.message || "Asset creation failed");
//   }
// };

// const create_Asset = async (req) => {
//   try {
//     // console.log("Creating asset...", req.body.data);
//     const data = JSON.parse(req.body.data); // JSON comes as string in form-data
//     const userId = req.user.id;
//     data.createdBy = userId;

//     const files = req.files;

//     // ---------------------------
//     // Validate category
//     // ---------------------------
//     console.log("Validating category:", data.assetCategory);
//     const category = await AssetCategory.findById(data.assetCategory);
//     if (!category) throw new Error("Invalid asset category");

//     // ---------------------------
//     // Validate address
//     // ---------------------------
//     const address = data.basicInfo?.comlpleteAddress;
//     if (!address) throw new Error("Address details are required");

//     const country = await Country.findById(address.country);
//     if (!country) throw new Error("Invalid country ID");

//     const state = await State.findOne({
//       _id: address.state,
//       country: address.country,
//     });
//     if (!state)
//       throw new Error("Invalid state ID OR state does not belong to country");

//     const city = await City.findOne({
//       _id: address.city,
//       state: address.state,
//     });
//     if (!city)
//       throw new Error("Invalid city ID OR city does not belong to state");

//     // ---------------------------
//     // Category-specific fields
//     // ---------------------------
//     if (category.name === "Real Estate") {
//       if (!data.basicInfo.propertySpecifications?.propertyType) {
//         throw new Error("propertyType is required for Real Estate category");
//       }
//       if (data.basicInfo.featuresAndAmenities) {
//         data.basicInfo.featuresAndAmenities =
//           data.basicInfo.featuresAndAmenities.filter((f) => f);
//       }
//     } else {
//       delete data.basicInfo.propertySpecifications;
//       delete data.basicInfo.featuresAndAmenities;
//     }

//     // ---------------------------
//     // Define required files
//     // ---------------------------
//     const requiredFiles = {
//       mainImage: "Main image is required",
//       spvDocuments: "At least one SPV document is required",
//       valuationReport: "Valuation report is required",
//       regaCertificate: "Rega certificate is required",
//     };

//     // ---------------------------
//     // Validate required files
//     // ---------------------------
//     for (const [key, errMsg] of Object.entries(requiredFiles)) {
//       if (!files[key] || files[key].length === 0) throw new Error(errMsg);
//     }

//     // ---------------------------
//     // Prepare file upload tasks
//     // ---------------------------
//     const uploadTasks = [];
//     const uploadedFiles = {};

//     // Utility function to prepare file metadata after upload
//     const createFileMeta = (file, url) => ({
//       fileUrl: url,
//       fileType: file.originalname.split(".").pop(),
//       fileSize: file.size,
//     });

//     // Main Image
//     uploadTasks.push(
//       (async () => {
//         const url = await uploadFileToS3({
//           fileBuffer: files.mainImage[0].buffer,
//           fileName: `mainImage_${files.mainImage[0].originalname}`,
//           folder: `assets/${userId}`,
//         });
//         uploadedFiles.mainImage = createFileMeta(files.mainImage[0], url);
//       })()
//     );

//     // Gallery Images (optional)
//     if (files.galleryImages?.length) {
//       uploadTasks.push(
//         (async () => {
//           uploadedFiles.galleryImages = await Promise.all(
//             files.galleryImages.map(async (file, idx) => {
//               const url = await uploadFileToS3({
//                 fileBuffer: file.buffer,
//                 fileName: `galleryImage_${idx}_${file.originalname}`,
//                 folder: `assets/${userId}`,
//               });
//               return createFileMeta(file, url);
//             })
//           );
//         })()
//       );
//     }

//     // SPV Documents
//     uploadTasks.push(
//       (async () => {
//         uploadedFiles.spvDocuments = await Promise.all(
//           files.spvDocuments.map(async (file, idx) => {
//             const url = await uploadFileToS3({
//               fileBuffer: file.buffer,
//               fileName: `spvDocument_${idx}_${file.originalname}`,
//               folder: `assets/${userId}`,
//             });
//             return {
//               documentName: file.originalname,
//               ...createFileMeta(file, url),
//             };
//           })
//         );
//       })()
//     );

//     // Valuation Report
//     uploadTasks.push(
//       (async () => {
//         const file = files.valuationReport[0];
//         const url = await uploadFileToS3({
//           fileBuffer: file.buffer,
//           fileName: `valuationReport_${file.originalname}`,
//           folder: `assets/${userId}`,
//         });
//         uploadedFiles.valuationReport = createFileMeta(file, url);
//       })()
//     );

//     // Rega Certificate
//     uploadTasks.push(
//       (async () => {
//         const file = files.regaCertificate[0];
//         const url = await uploadFileToS3({
//           fileBuffer: file.buffer,
//           fileName: `regaCertificate_${file.originalname}`,
//           folder: `assets/${userId}`,
//         });
//         uploadedFiles.regaCertificate = createFileMeta(file, url);
//       })()
//     );

//     // Legal Documents (optional)
//     if (files.legalDocuments?.length) {
//       uploadTasks.push(
//         (async () => {
//           uploadedFiles.legalDocuments = await Promise.all(
//             files.legalDocuments.map(async (file, idx) => {
//               const url = await uploadFileToS3({
//                 fileBuffer: file.buffer,
//                 fileName: `legalDocument_${idx}_${file.originalname}`,
//                 folder: `assets/${userId}`,
//               });
//               return createFileMeta(file, url);
//             })
//           );
//         })()
//       );
//     }

//     // Execute all uploads concurrently
//     await Promise.all(uploadTasks);

//     // ---------------------------
//     // Assign uploaded files to data
//     // ---------------------------
//     data.assetImages = {
//       mainImage: uploadedFiles.mainImage,
//       galleryImages: uploadedFiles.galleryImages || [],
//     };

//     data.spvDetails = {
//       spvDocuments: uploadedFiles.spvDocuments,
//     };

//     data.financialDetails = {
//       valuationReport: uploadedFiles.valuationReport,
//     };

//     data.documentation = {
//       regaCertificate: uploadedFiles.regaCertificate,
//       legalDocuments: uploadedFiles.legalDocuments || [],
//     };

//     // ---------------------------
//     // Create Asset
//     // ---------------------------
//     const asset = await Asset.create(data);
//     return asset;
//   } catch (err) {
//     throw new Error(err.message || "Asset creation failed");
//   }
// };

// const create_Asset = async (data, files, userId) => {
//   try {
//     // -----------------------------
//     // Validate category
//     // -----------------------------
//     const category = await AssetCategory.findById(data.assetCategory);
//     if (!category) throw new Error("Invalid asset category");

//     // -----------------------------
//     // Validate Address
//     // -----------------------------
//     const address = data.basicInfo.comlpleteAddress;

//     const country = await Country.findById(address.country);
//     if (!country) throw new Error("Invalid country");

//     const state = await State.findOne({
//       _id: address.state,
//       country: address.country,
//     });
//     if (!state) throw new Error("Invalid state");

//     const city = await City.findOne({
//       _id: address.city,
//       state: address.state,
//     });
//     if (!city) throw new Error("Invalid city");

//     // -----------------------------
//     // Upload Main Image
//     // ------------------------------
//     if (!files.mainImage?.[0]) throw new Error("Main image is required");

//     const mainImgUpload = await uploadFileToS3({
//       fileBuffer: files.mainImage[0].buffer,
//       fileName: `main_${Date.now()}_${files.mainImage[0].originalname}`,
//       folder: `assets/${userId}`,
//     });

//     data.assetImages.mainImage = {
//       fileUrl: mainImgUpload,
//       fileType: files.mainImage[0].originalname.split(".").pop(),
//       fileSize: files.mainImage[0].size,
//     };

//     // Gallery Images
//     if (files.galleryImages?.length) {
//       data.assetImages.galleryImages = await Promise.all(
//         files.galleryImages.map(async (file, idx) => {
//           const upload = await uploadFileToS3({
//             fileBuffer: file.buffer,
//             fileName: `gallery_${idx}_${file.originalname}`,
//             folder: `assets/${userId}`,
//           });

//           return {
//             fileUrl: upload,
//             fileType: file.originalname.split(".").pop(),
//             fileSize: file.size,
//           };
//         })
//       );
//     }

//     // -----------------------------
//     // SPV DOCUMENTS
//     // -----------------------------
//     if (!files.spvDocuments?.length)
//       throw new Error("SPV documents are required");

//     data.spvDetails.spvDocuments = await Promise.all(
//       files.spvDocuments.map(async (file, idx) => {
//         const upload = await uploadFileToS3({
//           fileBuffer: file.buffer,
//           fileName: `spv_${idx}_${file.originalname}`,
//           folder: `assets/${userId}/spv`,
//         });

//         return {
//           documentName: file.originalname,
//           fileUrl: upload,
//           fileType: file.originalname.split(".").pop(),
//           fileSize: file.size,
//         };
//       })
//     );

//     // -----------------------------
//     // Valuation Report
//     // -----------------------------
//     if (!files.valuationReport?.[0])
//       throw new Error("Valuation report required");

//     const valuationFile = files.valuationReport[0];

//     const valuationUpload = await uploadFileToS3({
//       fileBuffer: valuationFile.buffer,
//       fileName: `valuation_${valuationFile.originalname}`,
//       folder: `assets/${userId}/valuation`,
//     });

//     data.financialDetails.valuationReport = {
//       fileUrl: valuationUpload,
//       fileType: valuationFile.originalname.split(".").pop(),
//       fileSize: valuationFile.size,
//     };

//     // -----------------------------
//     // Documentation > Rega Certificate
//     // -----------------------------
//     if (!files.regaCertificate?.[0])
//       throw new Error("Rega certificate is required");

//     const regaFile = files.regaCertificate[0];

//     const regaUpload = await uploadFileToS3({
//       fileBuffer: regaFile.buffer,
//       fileName: `rega_${regaFile.originalname}`,
//       folder: `assets/${userId}/documents`,
//     });

//     data.documentation.regaCertificate = {
//       fileUrl: regaUpload,
//       fileType: regaFile.originalname.split(".").pop(),
//       fileSize: regaFile.size,
//     };

//     // -----------------------------
//     // Legal Documents
//     // -----------------------------
//     if (files.legalDocuments?.length) {
//       data.documentation.legalDocuments = await Promise.all(
//         files.legalDocuments.map(async (file, idx) => {
//           const upload = await uploadFileToS3({
//             fileBuffer: file.buffer,
//             fileName: `legal_${idx}_${file.originalname}`,
//             folder: `assets/${userId}/legal`,
//           });

//           return {
//             fileUrl: upload,
//             fileType: file.originalname.split(".").pop(),
//             fileSize: file.size,
//           };
//         })
//       );
//     }

//     // -----------------------------
//     // CREATE ASSET IN DB
//     // -----------------------------
//     const asset = await Asset.create(data);
//     return asset;
//   } catch (err) {
//     throw new Error(err.message);
//   }
// };
const create_Asset = async (reqOrData, filesParam, userIdParam, req) => {
  try {
    // Support both: create_Asset(req) or create_Asset(data, files, userId)
    let data, files, userId;
    if (reqOrData && reqOrData.body && reqOrData.user) {
      const req = reqOrData;
      if (!req.body.data) throw new Error("Missing 'data' field in form-data");
      try {
        data = JSON.parse(req.body.data);
      } catch (e) {
        throw new Error("Invalid JSON format in 'data'");
      }
      userId = req.user.id;
      files = req.files;
    } else {
      data = reqOrData;
      files = filesParam;
      userId = userIdParam;
      if (!data || !userId) throw new Error("Invalid arguments for create_Asset");
    }
    const ownerEmail = req.user.email;
    const adminEmailAddress = await User.findOne({ role: ROLES.ADMIN }).select("_id, email").lean();
    const adminEmail = adminEmailAddress.email || process.env.ADMIN_EMAIL;
    const adminId = adminEmailAddress._id;

    const cacheKey = `${TOKEN_TYPES.RWA_USER_DETAILS}${userId}`;
    let user = await client.get(cacheKey);

    if (user && user !== "null") {
      user = JSON.parse(user);
    } else {
      user = await User.findById(userId).lean();

      if (!user) throw new Error("User not found");

      await client.set(cacheKey, JSON.stringify(user));
    }

    // Verification flags
    const checks = {
      nafath: user.verifiedByNafath,
      vara: user.verifiedByVARA === VERIFICATION_STATUS[1],
      // admin: user.verifiedByAdmin,
      kyc: user.kycStatus === KYC.VERIFIED,
    };

    // Validation messages
    const errors = {
      nafath: "Nafath verification is required",
      vara: "VARA verification is required",
      // admin: "Admin verification is required",
      kyc: "KYC verification is required",
    };

    // Single loop validation (clean + scalable)
    for (const key in checks) {
      if (!checks[key]) {
        throw new Error(errors[key]);
      }
    }

    data.createdBy = userId;
    const category = await AssetCategory.findById(data.assetCategory);
    if (!category) throw new Error("Invalid asset category");
    const categoryName = category.name;

    // ----------------------------------------------------
    // 2. Inject uploaded files into data BEFORE Joi schema
    // ----------------------------------------------------

    // -------------------------------
    // ASSET IMAGES
    // -------------------------------
    if (!files.mainImage?.[0]) {
      throw new Error("Main image is required");
    }

    data.assetImages = {
      mainImage: {
        fileUrl: "", // temp, updated after S3 upload
        fileType: files.mainImage[0].originalname.split(".").pop(),
        fileSize: files.mainImage[0].size,
      },
      galleryImages: [],
    };

    if (files.galleryImages?.length) {
      data.assetImages.galleryImages = files.galleryImages.map((file) => ({
        fileUrl: "",
        fileType: file.originalname.split(".").pop(),
        fileSize: file.size,
      }));
    }

    // -------------------------------
    // SPV DETAILS
    // -------------------------------
    if (categoryName === ASSET_CATEGORIES.REAL_ESTATE) {
      if (!files.spvDocuments?.length) {
        throw new Error("At least one SPV document is required");
      }

      data.spvDetails.spvDocuments = files.spvDocuments.map((file) => ({
        documentName: file.originalname,
        fileUrl: "",
        fileType: file.originalname.split(".").pop(),
        fileSize: file.size,
      }));

      if (!files.spvSignature?.length) {
        throw new Error("SPV authorized signature is required");
      }

      // data.spvDetails.spvSignature = files.spvSignature.map((file) => ({
      //   // documentName: file.originalname,
      //   fileUrl: "",
      //   fileType: file.originalname.split(".").pop(),
      //   fileSize: file.size,
      // }));

      data.spvDetails.spvSignature = {
        fileUrl: "", // temp, updated after S3 upload
        fileType: files.spvSignature[0].originalname.split(".").pop(),
        fileSize: files.spvSignature[0].size,
      };


    }

    // -------------------------------
    // FINANCIAL DETAILS → valuationReport
    // -------------------------------
    if (!files.valuationReport?.[0]) {
      throw new Error("Valuation report is required");
    }

    data.financialDetails.valuationReport = {
      fileUrl: "",
      fileType: files.valuationReport[0].originalname.split(".").pop(),
      fileSize: files.valuationReport[0].size,
    };

    // -------------------------------
    // DOCUMENTATION → rega + legal docs
    // -------------------------------
    data.documentation = data.documentation || {};
    if (categoryName === ASSET_CATEGORIES.REAL_ESTATE) {
      if (!files.regaCertificate?.[0]) {
        throw new Error("Rega certificate is required");
      }
      data.documentation.regaCertificate = {
        fileUrl: "",
        fileType: files.regaCertificate[0].originalname.split(".").pop(),
        fileSize: files.regaCertificate[0].size,
      };
    }

    if (!files.titleDeed?.[0]) {
      throw new Error("Title Deed is required");
    }
    // data.documentation.titleDeed = files.titleDeed.map((file) => ({
    //   fileUrl: "",
    //   fileType: file.originalname.split(".").pop(),
    //   fileSize: file.size,
    // }));
    data.documentation.titleDeed = {
      fileUrl: "", // temp, updated after S3 upload
      fileType: files.titleDeed[0].originalname.split(".").pop(),
      fileSize: files.titleDeed[0].size,
    };

    if (files.legalDocuments?.length) {
      data.documentation.legalDocuments = files.legalDocuments.map((file) => ({
        fileUrl: "",
        fileType: file.originalname.split(".").pop(),
        fileSize: file.size,
      }));
    }

    // ----------------------------------------------------
    // 3. RUN JOI VALIDATION NOW (after merging files)
    // ----------------------------------------------------

    const { error } = createAssetSchema.validate(data, {
      abortEarly: false,
    });

    if (error) {
      throw new Error(error.details.map((d) => d.message).join(", "));
    }

    // ----------------------------------------------------
    // 4. Upload files to S3 (after validation)
    // ----------------------------------------------------

    const uploadedMainImage = await uploadFileToS3({
      fileBuffer: files.mainImage[0].buffer,
      fileName: `mainImage_${Date.now()}.${files.mainImage[0].originalname.split(".").pop()}`,
      folder: `assets/${userId}`,
    });

    data.assetImages.mainImage.fileUrl = uploadedMainImage;

    if (files.galleryImages?.length) {
      for (let i = 0; i < files.galleryImages.length; i++) {
        const file = files.galleryImages[i];
        const url = await uploadFileToS3({
          fileBuffer: file.buffer,
          fileName: `gallery_${i}_${Date.now()}.${file.originalname.split(".").pop()}`,
          folder: `assets/${userId}`,
        });

        data.assetImages.galleryImages[i].fileUrl = url;
      }
    }

    // SPV DOCS
    if (categoryName === ASSET_CATEGORIES.REAL_ESTATE) {
      for (let i = 0; i < files.spvDocuments.length; i++) {
        const file = files.spvDocuments[i];
        const url = await uploadFileToS3({
          fileBuffer: file.buffer,
          fileName: `spv_${i}_${Date.now()}.${file.originalname.split(".").pop()}`,
          folder: `assets/${userId}`,
        });
        data.spvDetails.spvDocuments[i].fileUrl = url;
      }

      // for (let i = 0; i < files.spvSignature.length; i++) {
      //   const file = files.spvSignature[i];
      //   const url = await uploadFileToS3({
      //     fileBuffer: file.buffer,
      //     fileName: `spv_${i}_${Date.now()}`,
      //     folder: `assets/${userId}`,
      //   });
      //   data.spvDetails.spvSignature[i].fileUrl = url;
      // }
      const spvSignatureURL = await uploadFileToS3({
        fileBuffer: files.spvSignature[0].buffer,
        fileName: `rega_${Date.now()}.${files.spvSignature[0].originalname.split(".").pop()}`,
        folder: `assets/${userId}`,
      });
      data.spvDetails.spvSignature.fileUrl = spvSignatureURL;
    }

    // valuation report
    const valuationURL = await uploadFileToS3({
      fileBuffer: files.valuationReport[0].buffer,
      fileName: `valuation_${Date.now()}.${files.valuationReport[0].originalname.split(".").pop()}`,
      folder: `assets/${userId}`,
    });

    data.financialDetails.valuationReport.fileUrl = valuationURL;

    // rega certificate
    if (categoryName === ASSET_CATEGORIES.REAL_ESTATE) {
      const regaURL = await uploadFileToS3({
        fileBuffer: files.regaCertificate[0].buffer,
        fileName: `rega_${Date.now()}.${files.regaCertificate[0].originalname.split(".").pop()}`,
        folder: `assets/${userId}`,
      });
      data.documentation.regaCertificate.fileUrl = regaURL;
    }

    // legal documents
    if (files.legalDocuments?.length) {
      for (let i = 0; i < files.legalDocuments.length; i++) {
        const file = files.legalDocuments[i];
        const url = await uploadFileToS3({
          fileBuffer: file.buffer,
          fileName: `legal_${i}_${Date.now()}.${file.originalname.split(".").pop()}`,
          folder: `assets/${userId}`,
        });
        data.documentation.legalDocuments[i].fileUrl = url;
      }
    }

    // legal documents
    // if (files.titleDeed?.length) {
    // for (let i = 0; i < files.titleDeed.length; i++) {
    //   const file = files.titleDeed[i];
    //   const url = await uploadFileToS3({
    //     fileBuffer: file.buffer,
    //     fileName: `legal_${i}_${Date.now()}`,
    //     folder: `assets/${userId}`,
    //   });
    //   data.documentation.titleDeed[i].fileUrl = url;
    // }
    const titleDeedURL = await uploadFileToS3({
      fileBuffer: files.titleDeed[0].buffer,
      fileName: `title_deed_${Date.now()}.${files.titleDeed[0].originalname.split(".").pop()}`,
      folder: `assets/${userId}`,
    });
    data.documentation.titleDeed.fileUrl = titleDeedURL;
    // }
    // ----------------------------------------------------
    // 5. Create asset
    // ----------------------------------------------------

    const asset = await Asset.create(data);
    if (categoryName === ASSET_CATEGORIES.REAL_ESTATE) {
      await RegaVerification.create({
        userId,
        assetId: asset._id,
        ownerName: data.regaDetails.ownerName,
        crNumber: data.regaDetails.crNumber,
        deedNumber: data.regaDetails.deedNumber,
        location: data.basicInfo.completeAddress,
        regaCertificate: data.documentation.regaCertificate,
        propertyType: data.basicInfo.propertySpecifications.propertyType,
      });
    }

    await Promise.all([
      sendEmail({
        to: ownerEmail,
        subject: "Asset Created",
        text: `Your asset ${asset.basicInfo?.assetName} has been created successfully.`,
      }).catch((err) => {
        console.log("Error sending email to owner while creating asset", err);
      }),
      sendEmail({
        to: adminEmail,
        subject: "Asset Created",
        text: `Owner ${ownerEmail} has created a new asset ${asset.basicInfo?.assetName}.`,
      }).catch((err) => {
        console.log("Error sending email to admin while creating asset", err);
      }),
      sendNotificationToUser(
        userId,
        "Property",
        `Your asset ${asset.basicInfo?.assetName} has been created successfully.`,
        "Asset Created."
      ).catch((err) => {
        console.log(
          "Error sending notification to Owner while creating assert",
          err
        );
      }),
      sendNotificationToUser(
        adminId,
        "Property",
        `Owner ${ownerEmail} has created a new asset ${asset.basicInfo?.assetName}.`,
        "Asset Created"
      ).catch((err) => {
        console.log(
          "Error sending notification to admin while creating asset",
          err
        );
      }),
    ]);
    return asset;
  } catch (err) {
    throw new Error(err.message || "Asset creation failed");
  }
};

// -------------------------------------------------------
// Status filter: all | active | pending | funded
// -------------------------------------------------------
const getAssetStatusFilter = (filter) => {
  if (!filter || filter === "all") return {};
  const f = String(filter).toLowerCase();
  if (f === "active") return { status: "Active" };
  if (f === "pending") return { status: { $in: ["Pending", "Under Review"] } };
  if (f === "funded") return { status: "Funded" };
  if (f === "rejected") return { status: "Rejected" };
  return {};
};

// -------------------------------------------------------
// Get counts for each status (all, active, pending, funded)
// -------------------------------------------------------
const get_AssetCounts = async (baseFilter = {}) => {
  const [all, active, pending, funded] = await Promise.all([
    Asset.countDocuments(baseFilter),
    Asset.countDocuments({ ...baseFilter, status: "Active" }),
    Asset.countDocuments({ ...baseFilter, status: { $in: ["Pending", "Under Review"] } }),
    Asset.countDocuments({ ...baseFilter, status: "Funded" }),
  ]);
  return { all, active, pending, funded };
};

// -------------------------------------------------------
// Enrich assets with Nafath, VARA, REGA verification status
// -------------------------------------------------------
const enrichAssetsWithVerification = async (assets) => {
  if (!assets || !assets.length) return assets;

  const assetIds = assets.map((a) => a._id?.toString()).filter(Boolean);
  const assetObjectIds = assets.map((a) => a._id).filter(Boolean);
  const creatorIds = [...new Set(assets.map((a) => a.createdBy?.toString()).filter(Boolean))];

  const [varaRecords, regaRecords, investorCountRows] = await Promise.all([
    VaraVerification.find({ userId: { $in: creatorIds } }).lean(),
    RegaVerification.find({ assetId: { $in: assetIds } }).lean(),
    assetObjectIds.length
      ? Investment.aggregate([
        { $match: { assetId: { $in: assetObjectIds } } },
        {
          $group: {
            _id: "$assetId",
            userIds: { $addToSet: "$userId" },
          },
        },
        {
          $project: {
            _id: 1,
            investorCount: { $size: "$userIds" },
          },
        },
      ])
      : Promise.resolve([]),
  ]);

  const varaMap = Object.fromEntries(varaRecords.map((v) => [v.userId, v]));
  const regaMap = Object.fromEntries(regaRecords.map((r) => [r.assetId, r]));
  const investorCountMap = Object.fromEntries(
    investorCountRows.map((row) => [String(row._id), row.investorCount])
  );

  return Promise.all(
    assets.map(async (asset) => {
      const assetObj = asset.toObject ? asset.toObject() : asset;

      const assetId = asset._id?.toString();
      const rega = regaMap[assetId];

      const taqeemVerified =
        asset.financialDetails?.isValuationReportVerified === VERIFICATION_STATUS[1];

      const hasRega = !!rega;
      const regaVerified = hasRega ? rega?.status === "Approved" : true;

      // ✅ SIGN ALL FILES

      // assetImages
      assetObj.assetImages.mainImage = await signFile(assetObj.assetImages.mainImage);
      assetObj.assetImages.galleryImages = await signFileArray(assetObj.assetImages.galleryImages);

      // spvDetails
      if (Array.isArray(assetObj.spvDetails.spvSignature)) {
        assetObj.spvDetails.spvSignature = await signFileArray(assetObj.spvDetails.spvSignature);
      } else {
        assetObj.spvDetails.spvSignature = await signFile(assetObj.spvDetails.spvSignature);
      }
      assetObj.spvDetails.spvDocuments = await signFileArray(assetObj.spvDetails.spvDocuments);

      // financial
      assetObj.financialDetails.valuationReport = await signFile(assetObj.financialDetails.valuationReport);

      // documentation
      assetObj.documentation.regaCertificate = await signFile(assetObj.documentation.regaCertificate);
      assetObj.documentation.titleDeed = await signFile(assetObj.documentation.titleDeed);
      assetObj.documentation.legalDocuments = await signFileArray(assetObj.documentation.legalDocuments);

      // ✅ verification logic (same as yours)
      const taqeemVerification = {
        verified: taqeemVerified,
        status:
          asset.financialDetails?.isValuationReportVerified ||
          VERIFICATION_STATUS[0],
        text: VERIFICATION_TEXT.TAQEEM_VALUATION,
      };

      const regaVerification = hasRega
        ? {
          verified: regaVerified,
          status: rega?.status || VERIFICATION_STATUS[0],
          text: VERIFICATION_TEXT.REGA_VERIFICATION,
        }
        : null;

      const allVerified = taqeemVerified && regaVerified;

      const assetStatus = assetObj.status;
      const regaStatus = rega?.status;
      const taqeemStatus = asset.financialDetails?.isValuationReportVerified;
      const assetRejected = {};
      const regaRejected = {};
      const taqeemRejected = {};
      if (assetStatus === ASSET_VERIFICATION_STATUS[3]) {
        assetRejected.status = ASSET_VERIFICATION_STATUS[3];
        assetRejected.reason = assetObj.rejectionReason;
        assetRejected.filesNeedToBeUpdated = assetObj.filesNeedToBeUpdated;
      }
      if (regaStatus === VERIFICATION_STATUS[3]) {
        regaRejected.status = VERIFICATION_STATUS[3];
        regaRejected.reason = rega?.rejectionReason;
        regaRejected.filesNeedToBeUpdated = rega?.filesNeedToBeUpdated;
      }
      if (taqeemStatus === VERIFICATION_STATUS[3]) {
        taqeemRejected.status = VERIFICATION_STATUS[3];
        taqeemRejected.reason = asset.financialDetails?.rejectionReason;
        taqeemRejected.filesNeedToBeUpdated = asset.financialDetails?.valuationFilesNeedToBeUpdated;
      }

      return {
        ...assetObj,
        investorCount: investorCountMap[assetId] ?? 0,
        verificationStatus: {
          [VERIFICATION_TYPES.TAQEEM_VALUATION]: taqeemVerification,
          ...(hasRega && {
            [VERIFICATION_TYPES.REGA_VERIFICATION]: regaVerification,
          }),
          allVerified,
          canPublishToMarket: allVerified,
          message: allVerified
            ? null
            : "Not published to market due to pending verification",
        },
        assetRejected: assetRejected,
        regaRejected: regaRejected,
        taqeemRejected: taqeemRejected,
      };
    })
  );
};
// const enrichAssetsWithVerification = async (assets) => {
//   if (!assets || !assets.length) return assets;

//   const assetIds = assets.map((a) => a._id?.toString()).filter(Boolean);
//   const creatorIds = [...new Set(assets.map((a) => a.createdBy?.toString()).filter(Boolean))];

//   const [ varaRecords, regaRecords] = await Promise.all([
//     // User.find({ _id: { $in: creatorIds } })
//     //   .select("_id verifiedByNafath nafathStatus")
//     //   .lean(),
//     VaraVerification.find({ userId: { $in: creatorIds } }).lean(),
//     RegaVerification.find({ assetId: { $in: assetIds } }).lean(),
//   ]);

//   // const userMap = Object.fromEntries(users.map((u) => [u._id.toString(), u]));
//   const varaMap = Object.fromEntries(varaRecords.map((v) => [v.userId, v]));
//   const regaMap = Object.fromEntries(regaRecords.map((r) => [r.assetId, r]));

//   return assets.map((asset) => {
//     const creatorId = asset.createdBy?.toString();
//     const assetId = asset._id?.toString();
//     // const user = userMap[creatorId];
//     // const vara = varaMap[creatorId];
//     const rega = regaMap[assetId];

//     // const nafathVerified = user?.verifiedByNafath === true;
//     // const varaVerified = vara?.status === "Approved";
//     const taqeemVerified = asset.financialDetails?.isValuationReportVerified === VERIFICATION_STATUS[1] ? true : false;
//     const hasRega = !!rega;
//     const regaVerified = hasRega ? rega?.status === "Approved" : true;

//     // const nafathVerification = {
//     //   verified: nafathVerified,
//     //   status: nafathVerified ? "Verified" : "Pending",
//     //   actionRequired: nafathVerified ? null : "Start Verification",
//     // };
//     // const varaVerification = {
//     //   verified: varaVerified,
//     //   status: varaVerified ? "Compliant" : "Pending",
//     //   actionRequired: varaVerified ? null : vara ? "Under Review" : "Start Verification",
//     // };

//     const taqeemVerification = {
//       verified: taqeemVerified,
//       status: asset.financialDetails?.isValuationReportVerified || VERIFICATION_STATUS[0],
//       text: VERIFICATION_TEXT.TAQEEM_VALUATION,
//       // status: tafeeqVerified ? "Verified" : "Pending",
//     };
//     const regaVerification = hasRega
//     ? {
//         verified: regaVerified,
//         status: rega?.status || VERIFICATION_STATUS[0],
//         text: VERIFICATION_TEXT.REGA_VERIFICATION,
//         // status: regaVerified ? "Verified" : "Pending",
//       }
//     : null;

//     // const allVerified = nafathVerified && varaVerified && regaVerified;
//     const allVerified = taqeemVerified && regaVerified;

//     return {
//       ...asset.toObject ? asset.toObject() : asset,
//       verificationStatus: {
//         // nafath: nafathVerification,
//         // vara: varaVerification,
//         [VERIFICATION_TYPES.TAQEEM_VALUATION]: taqeemVerification,
//         ...(hasRega && { [VERIFICATION_TYPES.REGA_VERIFICATION]: regaVerification }),
//         allVerified,
//         canPublishToMarket: allVerified,
//         message: allVerified ? null : "Not published to market due to pending verification",
//       },
//     };
//   });
// };

// -------------------------------------------------------
// GET ALL ASSETS
// -------------------------------------------------------
const get_Assets = async (filter = {}, options = {}) => {
  const { limit = 10, skip = 0, sort = { createdAt: -1 }, includeVerification = true } = options;

  const [assets, total] = await Promise.all([
    Asset.find(filter)
      .populate("assetCategory")
      .populate("basicInfo.completeAddress.country")
      .populate("basicInfo.completeAddress.state")
      .populate("basicInfo.completeAddress.city")
      .sort(sort)
      .skip(skip)
      .limit(limit),

    Asset.countDocuments(filter),
  ]);

  const enrichedAssets =
    includeVerification && assets?.length
      ? await enrichAssetsWithVerification(assets)
      : assets.map((a) => (a.toObject ? a.toObject() : a));

  return { assets: enrichedAssets, total };
};

// -------------------------------------------------------
// Owner portfolio totals (all assets by createdBy, not per-page)
// -------------------------------------------------------
const getOwnerPortfolioSummary = async (userId) => {
  // Step 1: Normalize owner id for queries that expect ObjectId
  const uid = new mongoose.Types.ObjectId(userId);
  // Step 2: All assets this user created (investments are keyed by assetId)
  const assetIds = await Asset.find({ createdBy: uid }).distinct("_id");

  // Step 3: Fixed time windows for rollups (calendar month vs rolling 7 days)
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  // Step 4: Empty aggregate placeholder when owner has no assets (skip Investment pipelines)
  const emptyInv = Promise.resolve([]);

  // Step 5: Run independent counts/aggregates in parallel
  const [
    activeListings,
    pendingReviewCount,
    viewsAgg,
    invAgg,
    newInvestorsWeekAgg,
    momAgg,
  ] = await Promise.all([
    // Step 5a: Published/live listings count for this owner
    Asset.countDocuments({ createdBy: uid, status: ASSET_VERIFICATION_STATUS[2] }),
    // Step 5b: Assets still in moderation-style states
    Asset.countDocuments({
      createdBy: uid,
      status: { $in: ["Pending", "Under Review"] },
    }),
    // Step 5c: Sum of view-list lengths across all owner assets (proxy for total views)
    Asset.aggregate([
      { $match: { createdBy: uid } },
      { $project: { vc: { $size: { $ifNull: ["$viewedBy", []] } } } },
      { $group: { _id: null, totalViews: { $sum: "$vc" } } },
    ]),
    // Step 5d: Lifetime amount paid on owner assets + distinct investor count
    assetIds.length
      ? Investment.aggregate([
        { $match: { assetId: { $in: assetIds } } },
        {
          $group: {
            _id: null,
            totalRaised: { $sum: "$amountPaid" },
            investorIds: { $addToSet: "$userId" },
          },
        },
        {
          $project: {
            _id: 0,
            totalRaised: 1,
            totalInvestors: { $size: "$investorIds" },
          },
        },
      ])
      : emptyInv,
    // Step 5e: Distinct users who invested at least once in the last 7 days
    assetIds.length
      ? Investment.aggregate([
        {
          $match: {
            assetId: { $in: assetIds },
            createdAt: { $gte: weekAgo },
          },
        },
        { $group: { _id: "$userId" } },
        { $count: "count" },
      ])
      : emptyInv,
    // Step 5f: Same pipeline, two windows — this calendar month vs previous calendar month
    assetIds.length
      ? Investment.aggregate([
        { $match: { assetId: { $in: assetIds } } },
        {
          $facet: {
            thisMonth: [
              { $match: { createdAt: { $gte: startOfThisMonth } } },
              { $group: { _id: null, s: { $sum: "$amountPaid" } } },
            ],
            lastMonth: [
              {
                $match: {
                  createdAt: {
                    $gte: startOfLastMonth,
                    $lt: startOfThisMonth,
                  },
                },
              },
              { $group: { _id: null, s: { $sum: "$amountPaid" } } },
            ],
          },
        },
      ])
      : emptyInv,
  ]);

  // Step 6: Flatten investment summary row (empty array → no row)
  const inv = invAgg[0] || {};
  const totalRaised = inv.totalRaised || 0;
  const totalViews = viewsAgg[0]?.totalViews || 0;
  const newInvestorsThisWeek = newInvestorsWeekAgg[0]?.count ?? 0;

  // Step 7: Read month buckets from $facet (missing group → 0)
  const thisMonthRaised = momAgg[0]?.thisMonth?.[0]?.s ?? 0;
  const lastMonthRaised = momAgg[0]?.lastMonth?.[0]?.s ?? 0;

  // Step 8: This month’s raised as % of all-time raised on owner assets (null if nothing raised ever)
  let thisMonthRaisedAsPercentOfTotal = null;
  if (totalRaised > 0) {
    const shareOfTotal = (thisMonthRaised / totalRaised) * 100;
    thisMonthRaisedAsPercentOfTotal = Math.round(shareOfTotal * 100) / 100;
  }

  // Step 9: Shape API payload (amounts rounded to 2 decimals)
  return {
    // All-time sum of amountPaid across investments on owner’s assets
    totalRaisedFund: Math.round(totalRaised * 100) / 100,
    // Count of distinct userIds who have invested on those assets
    totalInvestors: inv.totalInvestors || 0,
    // From Step 5a
    activeListings,
    // From Step 5c
    totalViews,
    // From Step 5b
    pendingReviewCount,
    // From Step 5e (distinct investors with activity in last 7 days)
    newInvestorsThisWeek,
    // From Step 8: thisMonthRaised / totalRaised × 100
    thisMonthRaisedAsPercentOfTotal,
    // From Step 7: sum amountPaid with createdAt in current calendar month
    thisMonthRaisedFund: Math.round(thisMonthRaised * 100) / 100,
    // From Step 7: sum amountPaid in previous calendar month
    lastMonthRaisedFund: Math.round(lastMonthRaised * 100) / 100,
    /** No historical per-period view analytics; client may omit or show placeholder */
    totalViewsChangePercentWeek: null,
  };
};

// -------------------------------------------------------
// GET MY ASSETS (owner's assets only - by createdBy)
// -------------------------------------------------------
const get_MyAssets = async (userId, options = {}, statusFilter) => {
  const baseFilter = { createdBy: userId };
  Object.assign(baseFilter, getAssetStatusFilter(statusFilter));
  const [{ assets, total }, summary] = await Promise.all([
    get_Assets(baseFilter, options),
    getOwnerPortfolioSummary(userId),
  ]);
  return { assets, total, summary };
};

// -------------------------------------------------------
// GET ASSET BY ID
// -------------------------------------------------------
const get_AssetById = async (id, userId) => {
  const asset = await Asset.findById(id)
    .populate("assetCategory")
    .populate("basicInfo.completeAddress.country")
    .populate("basicInfo.completeAddress.state")
    .populate("basicInfo.completeAddress.city");
  if (!asset) return null;
  if (userId && asset.createdBy?.toString() !== userId?.toString()) {
    return null; // Owner can only view their own assets
  }
  const [enriched] = await enrichAssetsWithVerification([asset]);
  return enriched || (asset.toObject ? asset.toObject() : asset);
};

// -------------------------------------------------------
// GET ASSETS BY CATEGORY NAME
// -------------------------------------------------------
const get_AssetsByCategoryName = async (categoryName, userId) => {
  const category = await AssetCategory.findOne({ name: categoryName });
  if (!category) return [];

  const filter = { assetCategory: category._id };
  if (userId) filter.createdBy = userId;

  return Asset.find(filter)
    .populate("assetCategory")
    .populate("basicInfo.completeAddress.country")
    .populate("basicInfo.completeAddress.state")
    .populate("basicInfo.completeAddress.city");
};

/**
 * Deep-merge patch into existing for partial updates (avoids wiping sibling fields).
 * Arrays in patch replace the entire array.
 */
const mergeNestedUpdate = (existing, patch) => {
  if (patch === undefined || patch === null) return existing;
  if (Array.isArray(patch)) return [...patch];
  if (typeof patch !== "object" || patch instanceof Date) return patch;
  const base =
    existing && typeof existing === "object" && !Array.isArray(existing) && !(existing instanceof Date)
      ? { ...existing }
      : {};
  for (const key of Object.keys(patch)) {
    const pVal = patch[key];
    if (
      pVal !== undefined &&
      pVal !== null &&
      typeof pVal === "object" &&
      !Array.isArray(pVal) &&
      !(pVal instanceof Date)
    ) {
      base[key] = mergeNestedUpdate(base[key], pVal);
    } else {
      base[key] = pVal;
    }
  }
  return base;
};

const NESTED_MERGE_KEYS = [
  "basicInfo",
  "assetImages",
  "spvDetails",
  "financialDetails",
  "documentation",
  "tokenEconomics",
  "tokenConfiguration",
  "deployment",
  "regaDetails",
];

/** RegaVerification fields that map 1:1 from asset.regaDetails */
const REGA_DETAILS_FIELDS_ON_VERIFICATION = ["ownerName", "crNumber", "deedNumber"];

// -------------------------------------------------------
// UPDATE ASSET
// -------------------------------------------------------
const update_Asset = async (id, update, userId, req = null) => {
  const asset = await Asset.findById(id).populate("createdBy", "email _id").lean();
  if (!asset) return null;
  if (userId && asset.createdBy._id.toString() !== userId?.toString()) {
    throw new Error("You do not have permission to update this asset");
  }
  if (asset.status === ASSET_VERIFICATION_STATUS[1]) {
    throw new Error("You cannot update this asset as it is approved");
  }
  if (asset.status === ASSET_VERIFICATION_STATUS[2]) {
    throw new Error("You cannot update this asset as it is active on the market");
  }
  if (asset.status === ASSET_VERIFICATION_STATUS[4]) {
    throw new Error("You cannot update this asset as it is funded");
  }

  const files = req?.files;
  const mergedUpdate = { ...update };

  // Merge uploaded files into mergedUpdate (only fields that have new files)
  if (files) {
    const folder = `assets/${userId}`;

    if (files.mainImage?.[0]) {
      const url = await uploadFileToS3({
        fileBuffer: files.mainImage[0].buffer,
        fileName: `mainImage_${Date.now()}`,
        folder,
      });
      mergedUpdate.assetImages = mergedUpdate.assetImages || { ...(asset.assetImages || {}) };
      mergedUpdate.assetImages.mainImage = {
        fileUrl: url,
        fileType: files.mainImage[0].originalname.split(".").pop(),
        fileSize: files.mainImage[0].size,
      };
    }

    if (files.galleryImages?.length) {
      const galleryImages = [];
      for (let i = 0; i < files.galleryImages.length; i++) {
        const file = files.galleryImages[i];
        const url = await uploadFileToS3({
          fileBuffer: file.buffer,
          fileName: `gallery_${i}_${Date.now()}`,
          folder,
        });
        galleryImages.push({
          fileUrl: url,
          fileType: file.originalname.split(".").pop(),
          fileSize: file.size,
        });
      }
      mergedUpdate.assetImages = mergedUpdate.assetImages || { ...(asset.assetImages || {}) };
      mergedUpdate.assetImages.galleryImages = galleryImages;
    }

    if (files.regaCertificate?.[0]) {
      const url = await uploadFileToS3({
        fileBuffer: files.regaCertificate[0].buffer,
        fileName: `rega_${Date.now()}`,
        folder,
      });
      mergedUpdate.documentation = mergedUpdate.documentation || { ...(asset.documentation || {}) };
      mergedUpdate.documentation.regaCertificate = {
        fileUrl: url,
        fileType: files.regaCertificate[0].originalname.split(".").pop(),
        fileSize: files.regaCertificate[0].size,
      };
    }

    if (files.legalDocuments?.length) {
      const legalDocuments = [];
      for (let i = 0; i < files.legalDocuments.length; i++) {
        const file = files.legalDocuments[i];
        const url = await uploadFileToS3({
          fileBuffer: file.buffer,
          fileName: `legal_${i}_${Date.now()}`,
          folder,
        });
        legalDocuments.push({
          fileUrl: url,
          fileType: file.originalname.split(".").pop(),
          fileSize: file.size,
        });
      }
      mergedUpdate.documentation = mergedUpdate.documentation || { ...(asset.documentation || {}) };
      mergedUpdate.documentation.legalDocuments = legalDocuments;

      if (asset.status === ASSET_VERIFICATION_STATUS[3]) {
        mergedUpdate.status = ASSET_VERIFICATION_STATUS[0];
        mergedUpdate.verifiedAt = null;
      }
    }

    if (files.titleDeed?.[0]) {
      const url = await uploadFileToS3({
        fileBuffer: files.titleDeed[0].buffer,
        fileName: `title_deed_${Date.now()}`,
        folder,
      });
      mergedUpdate.documentation = mergedUpdate.documentation || { ...(asset.documentation || {}) };
      mergedUpdate.documentation.titleDeed = {
        fileUrl: url,
        fileType: files.titleDeed[0].originalname.split(".").pop(),
        fileSize: files.titleDeed[0].size,
      };
      if (asset.status === ASSET_VERIFICATION_STATUS[3]) {
        mergedUpdate.status = ASSET_VERIFICATION_STATUS[0];
        mergedUpdate.verifiedAt = null;
      }
    }

    if (files.spvDocuments?.length) {
      const spvDocuments = [];
      for (let i = 0; i < files.spvDocuments.length; i++) {
        const file = files.spvDocuments[i];
        const url = await uploadFileToS3({
          fileBuffer: file.buffer,
          fileName: `spv_${i}_${Date.now()}`,
          folder,
        });
        spvDocuments.push({
          documentName: file.originalname,
          fileUrl: url,
          fileType: file.originalname.split(".").pop(),
          fileSize: file.size,
        });
      }
      mergedUpdate.spvDetails = mergedUpdate.spvDetails || { ...(asset.spvDetails || {}) };
      mergedUpdate.spvDetails.spvDocuments = spvDocuments;
      if (asset.status === ASSET_VERIFICATION_STATUS[3]) {
        mergedUpdate.status = ASSET_VERIFICATION_STATUS[0];
        mergedUpdate.verifiedAt = null;
      }
    }

    if (files.spvSignature?.[0]) {
      const url = await uploadFileToS3({
        fileBuffer: files.spvSignature[0].buffer,
        fileName: `spv_signature_${Date.now()}`,
        folder,
      });
      mergedUpdate.spvDetails = mergedUpdate.spvDetails || { ...(asset.spvDetails || {}) };
      mergedUpdate.spvDetails.spvSignature = {
        fileUrl: url,
        fileType: files.spvSignature[0].originalname.split(".").pop(),
        fileSize: files.spvSignature[0].size,
      };
      if (asset.status === ASSET_VERIFICATION_STATUS[3]) {
        mergedUpdate.status = ASSET_VERIFICATION_STATUS[0];
        mergedUpdate.verifiedAt = null;
      }
    }

    if (files.valuationReport?.[0]) {
      const url = await uploadFileToS3({
        fileBuffer: files.valuationReport[0].buffer,
        fileName: `valuation_${Date.now()}`,
        folder,
      });
      mergedUpdate.financialDetails = mergedUpdate.financialDetails || { ...(asset.financialDetails || {}) };
      mergedUpdate.financialDetails.valuationReport = {
        fileUrl: url,
        fileType: files.valuationReport[0].originalname.split(".").pop(),
        fileSize: files.valuationReport[0].size,
      };
      if (asset.financialDetails.isValuationReportVerified === VERIFICATION_STATUS[3]) {
        mergedUpdate.financialDetails.isValuationReportVerified = VERIFICATION_STATUS[0];
        mergedUpdate.financialDetails.valuationReportVerifiedAt = null;
      }
    }
  }

  for (const key of NESTED_MERGE_KEYS) {
    if (
      mergedUpdate[key] != null &&
      typeof mergedUpdate[key] === "object" &&
      !Array.isArray(mergedUpdate[key])
    ) {
      mergedUpdate[key] = mergeNestedUpdate(asset[key], mergedUpdate[key]);
    }
  }

  // Validate address if updated
  if (mergedUpdate.basicInfo?.completeAddress) {
    const addr = mergedUpdate.basicInfo.completeAddress;

    if (addr.country) {
      const country = await Country.findById(addr.country);
      if (!country) throw new Error("Invalid country ID");
    }

    if (addr.state) {
      const state = await State.findOne({
        _id: addr.state,
        country: addr.country,
      });
      if (!state)
        throw new Error("Invalid state ID OR state does not belong to country");
    }

    if (addr.city) {
      const city = await City.findOne({ _id: addr.city, state: addr.state });
      if (!city)
        throw new Error("Invalid city ID OR city does not belong to state");
    }
  }

  const category = await AssetCategory.findById(asset.assetCategory);

  if (category?.name !== "Real Estate") {
    if (mergedUpdate.basicInfo?.propertySpecifications)
      delete mergedUpdate.basicInfo.propertySpecifications;
    if (mergedUpdate.basicInfo?.featuresAndAmenities)
      delete mergedUpdate.basicInfo.featuresAndAmenities;
  }

  const updatedAsset = await Asset.findByIdAndUpdate(id, mergedUpdate, { new: true })
    .populate("assetCategory")
    .populate("basicInfo.completeAddress.country")
    .populate("basicInfo.completeAddress.state")
    .populate("basicInfo.completeAddress.city");

  const incomingRega = mergedUpdate.regaDetails;
  if (
    incomingRega &&
    typeof incomingRega === "object" &&
    !Array.isArray(incomingRega)
  ) {

    const regaVerificationPartial = {};
    for (const field of REGA_DETAILS_FIELDS_ON_VERIFICATION) {
      if (Object.prototype.hasOwnProperty.call(incomingRega, field)) {
        const val = incomingRega?.[field];
        if (val !== undefined) {
          regaVerificationPartial[field] = val;
        }
      }
    }
    if (files.regaCertificate?.[0]) {
      regaVerificationPartial.regaCertificate = mergedUpdate.documentation.regaCertificate;
    }
    if (mergedUpdate.basicInfo?.propertySpecifications?.propertyType) {
      regaVerificationPartial.propertyType = mergedUpdate.basicInfo?.propertySpecifications?.propertyType;
    }
    if (Object.keys(regaVerificationPartial).length > 0) {
      const existingRega = await RegaVerification.findOne({ assetId: id.toString() }, { status: 1, _id: 1 });
      if (existingRega.status === VERIFICATION_STATUS[3]) {
        regaVerificationPartial.status = VERIFICATION_STATUS[0];
        regaVerificationPartial.verifiedAt = null;
      }
      await RegaVerification.updateOne(
        { _id: existingRega._id },
        { $set: regaVerificationPartial }
      );
    }
  }
  const adminEmailAddress = await User.findOne({ role: ROLES.ADMIN }).select("_id, email").lean();
  const adminEmail = adminEmailAddress.email || process.env.ADMIN_EMAIL;
  const adminId = adminEmailAddress._id;
  await Promise.all([
    sendEmail({
      to: asset.createdBy.email,
      subject: "Asset Updated",
      text: `You have updated your asset ${asset.basicInfo?.assetName}. Please wait for the admin to review the changes.`,
    }).catch((err) => {
      console.log("Error sending email to owner while updating asset:", err);
    }),
    sendEmail({
      to: adminEmail,
      subject: "Asset Updated",
      text: `An asset ${asset.basicInfo?.assetName} has been updated by the owner ${asset.createdBy.email}. Please review the changes.`,
    }).catch((err) => {
      console.log("Error sending email to admin while updating asset:", err);
    }),
    sendNotificationToUser(
      asset.createdBy._id,
      "Property",
      `You have updated your asset ${asset.basicInfo?.assetName}. Please wait for the admin to review the changes.`,
      "Asset Updated."
    ).catch((err) => {
      console.log(
        "Error sending notification to Owner while updating asset",
        err
      );
    }),
    sendNotificationToUser(
      adminId,
      "Property",
      `An asset ${asset.basicInfo?.assetName} has been updated by the owner ${asset.createdBy.email}. Please review the changes.`,
      "Asset Updated"
    ).catch((err) => {
      console.log(
        "Error sending notification to admin while updating asset",
        err
      );
    }),
  ]);

  return updatedAsset;
};

// -------------------------------------------------------
// DELETE ASSET
// -------------------------------------------------------
const delete_Asset = async (id, userId) => {
  const asset = await Asset.findById(id);
  if (!asset) return null;
  if (userId && asset.createdBy?.toString() !== userId?.toString()) {
    throw new Error("You do not have permission to delete this asset");
  }
  return Asset.findByIdAndDelete(id);
};

// GET ASSET CATEGORY
const getAssetCategoryData = async () => {
  // return await AssetCategory.find({
  //   name: { $in: ["Real Estate", "Luxury Goods", "Commodities"] }
  // });
  return await AssetCategory.aggregate([
    {
      $match: {
        name: { $in: ["Real Estate", "Commodities", "Luxury Goods"] }
      }
    },
    {
      $addFields: {
        sortOrder: {
          $switch: {
            branches: [
              { case: { $eq: ["$name", "Real Estate"] }, then: 1 },
              { case: { $eq: ["$name", "Commodities"] }, then: 2 },
              { case: { $eq: ["$name", "Luxury Goods"] }, then: 3 }
            ],
            default: 99
          }
        }
      }
    },
    { $sort: { sortOrder: 1 } }
  ]);
};

const getMyAssetByIdService = async (req) => {
  try {
    const { assetId } = req.params;
    const userId = req.user.id;

    if (!assetId) throw new Error("Asset ID is required");

    const asset = await Asset.findOne({
      _id: assetId,
      // status: ASSET_VERIFICATION_STATUS[1],
      createdBy: userId,
    })
      .populate("assetCategory", "name description")
      .populate("basicInfo.completeAddress.country", "name")
      .populate("basicInfo.completeAddress.state", "name")
      .populate("basicInfo.completeAddress.city", "name")
      .populate("createdBy", "nafathStatus verifiedByVARA")
      .lean();

    if (!asset) throw new Error("Asset not found");

    const regaDetails = await RegaVerification.findOne({ assetId: assetId });



    // 📍 Location
    const streelAddress = asset.basicInfo?.completeAddress?.streetAddress;
    const country = asset.basicInfo?.completeAddress?.country;
    const state = asset.basicInfo?.completeAddress?.state;
    const city = asset.basicInfo?.completeAddress?.city;

    const location = [streelAddress, city?.name, state?.name, country?.name]
      .filter(Boolean)
      .join(", ") || "-";

    // 👁️ Viewed logic
    // const viewedIds = (asset.viewedBy || []).map((id) =>
    //   id && id.toString ? id.toString() : String(id)
    // );

    // if (!viewedIds.includes(userId)) {
    //   await Asset.updateOne(
    //     { _id: assetId },
    //     { $addToSet: { viewedBy: new mongoose.Types.ObjectId(userId) } }
    //   );
    // }

    // =========================
    // 🔥 DOCUMENTS (FILES ARRAY)
    // =========================
    const files = [];

    // SPV
    const spvDocument = asset.spvDetails?.spvDocuments[0];

    if (spvDocument?.fileUrl) {
      const signed = await getSignObjectS3(spvDocument.fileUrl);
      if (signed?.signedUrl) {
        files.push({
          type: "spvDocument",
          ...spvDocument,
          fileUrl: signed.signedUrl,
        });
      }
    }

    // Title Deed
    const titleDeed = asset.documentation?.titleDeed;

    if (titleDeed?.fileUrl) {
      const signed = await getSignObjectS3(titleDeed.fileUrl);
      if (signed?.signedUrl) {
        files.push({
          type: "titleDeed",
          ...titleDeed,
          fileUrl: signed.signedUrl,
        });
      }
    }

    // Legal Documents
    const legalDocuments = asset.documentation?.legalDocuments || [];

    const signedLegalDocs = await Promise.all(
      legalDocuments.map(async (doc) => {
        if (!doc?.fileUrl) return null;

        const signed = await getSignObjectS3(doc.fileUrl);
        if (!signed?.signedUrl) return null;

        return {
          type: "legalDocument",
          ...doc,
          fileUrl: signed.signedUrl,
        };
      })
    );

    files.push(...signedLegalDocs.filter(Boolean));

    const regaCertificate = asset.documentation?.regaCertificate;
    if (regaCertificate?.fileUrl) {
      const signed = await getSignObjectS3(regaCertificate.fileUrl);
      if (signed?.signedUrl) {
        files.push({
          type: "regaCertificate",
          ...regaCertificate,
          fileUrl: signed.signedUrl,
        });
      }
    }

    const valuationReport = asset.financialDetails?.valuationReport;
    if (valuationReport?.fileUrl) {
      const signed = await getSignObjectS3(valuationReport.fileUrl);
      if (signed?.signedUrl) {
        files.push({
          type: "valuationReport",
          ...valuationReport,
          fileUrl: signed.signedUrl,
        });
      }
    }

    // =========================
    // 🔍 VERIFICATIONS
    // =========================
    const nafathVerification = asset.createdBy.nafathStatus;
    const varaVerification = asset.createdBy.verifiedByVARA;
    const regaVerification = await RegaVerification.findOne({ assetId: assetId }, { status: 1 });
    const regaStatus = regaVerification?.status;
    const taufeeqVerification = asset.financialDetails?.isValuationReportVerified;

    const verification = {
      nafath: nafathVerification || null,
      vara: varaVerification || null,
      rega: regaStatus || null,
      taufeeq: taufeeqVerification || null,
    };

    // =========================
    // 🖼️ MAIN IMAGE SIGNED
    // =========================

    if (asset.assetImages?.mainImage?.fileUrl) {
      const signed = await getSignObjectS3(
        asset.assetImages.mainImage.fileUrl
      );

      asset.assetImages.mainImage.fileUrl =
        signed?.signedUrl || asset.assetImages.mainImage.fileUrl;
    }
    if (Array.isArray(asset.assetImages?.galleryImages)) {
      asset.assetImages.galleryImages = await Promise.all(
        asset.assetImages.galleryImages.map(async (img) => {
          if (!img?.fileUrl) return img;

          const signed = await getSignObjectS3(img.fileUrl);

          return {
            ...img,
            fileUrl: signed?.signedUrl || img.fileUrl,
          };
        })
      );
    }

    const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
    // const tokensSold = asset.tokenEconomics?.tokensSold ?? 0;


    const oidAsset = new mongoose.Types.ObjectId(assetId);
    const [invStats] = await Investment.aggregate([
      { $match: { assetId: oidAsset } },
      {
        $group: {
          _id: null,
          tokensSold: { $sum: "$tokensPurchased" },
          investorIds: { $addToSet: "$userId" },
        },
      },
      {
        $project: {
          _id: 0,
          tokensSold: 1,
          currentInvestors: { $size: "$investorIds" },
        },
      },
    ]);

    let tokensSold = invStats?.tokensSold ?? 0;
    if (totalSupply > 0 && tokensSold > totalSupply) {
      tokensSold = totalSupply;
    }
    const tokensAvailable = Math.max(0, totalSupply - tokensSold);
    const investmentProgressPercent =
      totalSupply > 0
        ? Math.round((tokensSold / totalSupply) * 1000) / 10
        : 0;

    const investmentProgress = {
      totalSupply,
      tokensSold: Math.round(tokensSold * 10000) / 10000,
      tokensAvailable: Math.round(tokensAvailable * 10000) / 10000,
      investmentProgressPercent,
      currentInvestors: invStats?.currentInvestors ?? 0,
    };

    return {
      message: "Asset fetched successfully",
      data: {
        ...asset,
        regaDetails,
        location,       // ✅ signed
        documents: files, // ✅ all docs
        verification,     // ✅ all verifications
        investmentProgress,
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch asset");
  }
};

// -------------------------------------------------------
// LIST INVESTORS FOR AN ASSET (owner only, paginated)
// -------------------------------------------------------
const getAssetInvestorsService = async (req) => {
  try {
    const userId = req.user.id;
    const { assetId } = req.params;
    if (!assetId) throw new Error("Asset ID is required");

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const asset = await Asset.findOne({
      _id: assetId,
      createdBy: userId,
    })
      .select("tokenEconomics.totalSupply basicInfo.assetName")
      .lean();

    if (!asset) throw new Error("Asset not found");

    const totalSupply = asset.tokenEconomics?.totalSupply ?? 0;
    const oidAsset = new mongoose.Types.ObjectId(assetId);

    const [total, investments] = await Promise.all([
      Investment.countDocuments({ assetId: oidAsset }),
      Investment.find({ assetId: oidAsset })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("userId", "firstName lastName companyName email status nationality")
        .lean(),
    ]);

    const items = investments.map((inv) => {
      const u = inv.userId;
      const investorName =
        u?.companyName ||
        [u?.firstName, u?.lastName].filter(Boolean).join(" ") ||
        u?.email ||
        "Investor";
      const tokens = inv.tokensPurchased;
      let ownershipPercentOfAsset = 0;
      if (totalSupply > 0) {
        ownershipPercentOfAsset =
          Math.round((tokens / totalSupply) * 10000) / 100;
      }
      return {
        investmentId: inv._id,
        investorId: u?._id ?? inv.userId,
        investorStatus: u?.status || null,
        investorNationality: u?.nationality || null,
        investorName,
        investorEmail: u?.email || null,
        amountSar: Math.round(inv.amountPaid * 100) / 100,
        tokensPurchased: tokens,
        date: inv.createdAt,
        dateFormatted: inv.createdAt
          ? new Date(inv.createdAt).toISOString().slice(0, 10)
          : null,
        status: "Completed",
        ownershipPercentOfAsset,
        paymentMethod: inv.paymentMethod,
        transactionId: inv.paymentMethod === 'CRYPTO' ? inv.txHash : inv.stripePaymentIntentId,
      };
    });

    return {
      message: "Investors fetched successfully",
      data: {
        assetId,
        assetName: asset.basicInfo?.assetName || null,
        totalSupply,
        items,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit) || 1,
        },
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to fetch asset investors");
  }
};

// -------------------------------------------------------
// MINT ASSET TOKENS (Owner only)
// -------------------------------------------------------
const mintAssetTokensService = async (req) => {
  try {
    const { assetId } = req.params;
    const { signature, message: signedMessage } = req.body || {};
    const userId = req.user.id;

    if (!assetId) throw new Error("Asset ID is required");

    // Signature is required for wallet ownership verification
    if (!signature || !signedMessage) {
      throw new Error("Wallet signature is required. Please sign the minting request from your wallet.");
    }

    const asset = await Asset.findById(assetId);
    if (!asset) throw new Error("Asset not found");

    // Ensure the caller is the asset owner
    if (String(asset.createdBy) !== String(userId)) {
      throw new Error("You are not the owner of this asset");
    }

    // Asset must be approved (Active)
    if (asset.status !== ASSET_VERIFICATION_STATUS[1]) {
      throw new Error("Asset must be approved before minting");
    }

    // Contract must be deployed
    if (asset.deployment?.deploymentStatus !== "deployed") {
      throw new Error("Asset token contract is not deployed yet");
    }

    // Tokens must not have been minted already
    if (asset.deployment?.mintingStatus === "minted") {
      throw new Error("Tokens have already been minted for this asset");
    }

    // Owner must have a wallet address
    const user = await User.findById(userId).select("walletAddress").lean();
    if (!user?.walletAddress) {
      throw new Error("You must have a wallet address to mint tokens");
    }

    // Verify the wallet signature matches the owner's wallet
    const { ethers } = require("ethers");
    const recoveredAddress = ethers.verifyMessage(signedMessage, signature);
    if (recoveredAddress.toLowerCase() !== user.walletAddress.toLowerCase()) {
      throw new Error("Signature does not match your registered wallet address");
    }

    // Perform on-chain minting if real API is enabled
    if (process.env.BLOCKCHAIN_USE_REAL_API === "true") {
      try {
        const { mintAssetTokenForOwner } = require("../blockchain/deployService");
        const result = await mintAssetTokenForOwner(asset, user.walletAddress);

        await Asset.findByIdAndUpdate(assetId, {
          "status": ASSET_VERIFICATION_STATUS[2],
          "deployment.mintTxHash": result.mintTxHash,
          "deployment.mintingStatus": "minted",
        });

        return {
          message: "Tokens minted successfully",
          data: {
            assetId,
            mintTxHash: result.mintTxHash,
            totalSupply: asset.tokenEconomics?.totalSupply,
            mintedTo: user.walletAddress,
          },
        };
      } catch (mintErr) {
        console.error("Token minting failed:", mintErr.message);
        await Asset.findByIdAndUpdate(assetId, {
          "deployment.mintingStatus": "failed",
          "deployment.deploymentError": mintErr.message,
        });
        throw new Error("Token minting failed: " + mintErr.message);
      }
    }

    // Dummy mode — just update status
    await Asset.findByIdAndUpdate(assetId, {
      "deployment.mintingStatus": "minted",
    });

    return {
      message: "Tokens minted successfully",
      data: {
        assetId,
        totalSupply: asset.tokenEconomics?.totalSupply,
        mintedTo: user.walletAddress,
      },
    };
  } catch (err) {
    throw new Error(err.message || "Failed to mint tokens");
  }
};

const connectStripeAccountService = async (req, res) => {
  try {
    const userId = req.user.id;

    // find owner
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }
    const stripe = getStripeClient();
    // already connected
    if (user.stripeAccountId) {
      // create fresh onboarding link
      const accountLink = await stripe.accountLinks.create({
        account: user.stripeAccountId,
        refresh_url:
          `${process.env.CLIENT_URL}/asset/stripe/reauth`,
        return_url:
          `${process.env.CLIENT_URL}/asset/settings`,
        type: "account_onboarding",
      });

      return {
        message: "Stripe account link generated",
        data: {
          success: true,
          alreadyConnected: true,
          onboardingUrl: accountLink.url,
        },
      };

    }

    // create stripe express account
    const account = await stripe.accounts.create({
      type: "express",
      email: user.email,
      capabilities: {
        card_payments: {
          requested: true,
        },
        transfers: {
          requested: true,
        },
      },
      business_type: "individual",
    });
    // save stripe account id
    user.stripeAccountId = account.id;
    await user.save();

    // create onboarding link
    const accountLink = await stripe.accountLinks.create({
      account: account.id,
      refresh_url:
        `${process.env.CLIENT_URL}/asset/stripe/reauth`,
      return_url:
        `${process.env.CLIENT_URL}/asset/settings`,
      type: "account_onboarding",
    });


    return {
      message: "Stripe account link generated",
      data: {
        success: true,
        stripeAccountId: account.id,
        onboardingUrl: accountLink.url,
      },
    };
  } catch (error) {
    console.log(error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const getStripeStatusService = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user?.stripeAccountId) {
      return {
        message: "Stripe status fetched",
        data: {
          connected: false,
        },
      };
    }

    const stripe = getStripeClient();

    const account = await stripe.accounts.retrieve(
      user.stripeAccountId
    );
    return {
      message: "Stripe status fetched",
      data: {
        connected: true,
        chargesEnabled: account.charges_enabled,
        payoutsEnabled: account.payouts_enabled,
        detailsSubmitted: account.details_submitted,
      },
    };

  } catch (error) {

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports = {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  varaVerificationDetails,
  updateVaraVerificationDocument,
  create_Asset,
  get_Assets,
  get_MyAssets,
  get_AssetCounts,
  get_AssetById,
  get_AssetsByCategoryName,
  update_Asset,
  delete_Asset,
  getAssetCategoryData,
  getMyAssetByIdService,
  getAssetInvestorsService,
  mintAssetTokensService,
  connectStripeAccountService,
  getStripeStatusService,
};

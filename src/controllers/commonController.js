const { success, error } = require("../utils/response");
const {
  myProfile,
  changeMyPassword,
  updateMyProfileSettings,
  faq,
  platformSettings,
  startNafath,
  checkStatus,
  updateNafathProofDocuments,
} = require("../services/commonService");

const {
  startNafathValidation,
  statusNafathValidation,
} = require("../validations/commonValidator");

const getProfile = async (req, res, next) => {
  try {
    const { message, data } = await myProfile(req);
    success(res, data, message);
  } catch (err) {
    next(err);
  }
};
const changePassword = async (req, res, next) => {
  try {
    const { message, data } = await changeMyPassword(req);
    success(res, null, message);
  } catch (err) {
    next(err);
  }
};

const updateProfileSettings = async (req, res, next) => {
  try {
    const { message, data } = await updateMyProfileSettings(req);
    success(res, null, message);
  } catch (err) {
    next(err);
  }
};

const getFaq = async (req, res, next) => {
  try {
    const { message, FAQ } = await faq(req);
    success(res, FAQ, message);
  } catch (err) {
    next(err);
  }
};

const getPlatformSettings = async (req, res, next) => {
  try {
    const { message, data } = await platformSettings(req);
    return success(res, data, message);
  } catch (err) {
    next(err);
  }
};

const startNafathVerification = async (req, res, next) => {
  try {
    // Step 1: Call Nafath API
    const data = await startNafath(req);

    return success(res, data, "Nafath verification started");
  } catch (err) {
    console.log(err);
    next(err);
  }
};

const checkNafathVerificationStatus = async (req, res, next) => {
  try {
    // Step 1: Check status from Nafath API
    const data = await checkStatus(req);

    return success(res, data, "Nafath status updated successfully");
  } catch (err) {
    console.log(err);
    next(err);
  }
};

const updateNafathProofDocumentsController = async (req, res, next) => {
  try {
    const { message, data } = await updateNafathProofDocuments(req);
    return success(res, data, message);
  } catch (err) {
    error(res, err.message, 400);
    //next(err);
  }
};

module.exports = {
  getProfile,
  changePassword,
  updateProfileSettings,
  getFaq,
  getPlatformSettings,
  startNafathVerification,
  checkNafathVerificationStatus,
  updateNafathProofDocumentsController,
};

const router = require("express").Router();
const auth = require("../middlewares/authMiddleware");
const upload = require("../config/multerConfig");
const {
  startNafathVerification,
  checkNafathVerificationStatus,
  updateNafathProofDocumentsController,
} = require("../controllers/commonController");
const validate = require("../validations/commonValidator");
const validator = (schema) => async (req, res, next) => {
  try {
    req.body = await schema.validateAsync(req.body);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

router.post(
  "/start",
  auth,
  validator(validate.startNafathValidation),
  startNafathVerification
);
router.post(
  "/status",
  auth,
  validator(validate.statusNafathValidation),
  checkNafathVerificationStatus
);

// Upload / replace ID proof and/or address proof (multipart, same field names as register)
router.post(
  "/documents",
  auth,
  upload([
    { name: "idProofDocument", maxCount: 1 },
    { name: "addressProofDocument", maxCount: 1 },
  ]),
  updateNafathProofDocumentsController
);

module.exports = router;

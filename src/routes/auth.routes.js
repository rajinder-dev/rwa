const router = require("express").Router();
const {
  register,
  login,
  forgotPassword,
  resetPassword,
  logout,
  checkEmailAlreadyExists,
} = require("../controllers/authController");
const auth = require("../middlewares/authMiddleware");
const validate = require("../validations/authValidation");
const upload = require("../config/multerConfig");
const validator = (schema) => async (req, res, next) => {
  try {
    req.body = await schema.validateAsync(req.body);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const getValidator = (schema) => async (req, res, next) => {
  try {
    req.query = await schema.validateAsync(req.query);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

router.post(
  "/register",
  upload([
    { name: "idProofDocument", maxCount: 1 },
    { name: "addressProofDocument", maxCount: 1 },
  ]),
  validator(validate.register),
  register
);
router.post("/login", validator(validate.login), login);
router.post(
  "/forgot-password",
  validator(validate.forgotPassword),
  forgotPassword
);
router.post(
  "/reset-password",
  validator(validate.resetPassword),
  resetPassword
);

router.post("/logout", auth, logout);

router.get("/check-email-already-exists", getValidator(validate.checkEmailAlreadyExists), checkEmailAlreadyExists);

module.exports = router;

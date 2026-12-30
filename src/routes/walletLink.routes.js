// routes/walletLink.routes.js
const router = require("express").Router();
const auth = require("../middlewares/authMiddleware");
const {
  requestNonce,
  linkWallet,
  disconnectWallet,
} = require("../controllers/walletController");
const validate = require("../validations/commonValidator");
const validator = (schema) => async (req, res, next) => {
  try {
    req.body = await schema.validateAsync(req.body);
    next();
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

router.get("/link/nonce", auth, requestNonce); // returns message + nonce
router.post(
  "/verify-and-link",
  auth,
  validator(validate.verifyWalletValidation),
  linkWallet
); // verify and link
router.post("/disconnect", auth, disconnectWallet); // disconnect wallet

module.exports = router;

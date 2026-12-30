const authService = require("../services/authService");
const { success, error } = require("../utils/response");
const { ROLES, MESSAGES } = require("../applicationConstants");

const register = async (req, res, next) => {
  try {
    const result  = await authService.register(req);
    success(res, { userId: result.userId }, result.message);
  } catch (err) {
    error(res, err.message);
  }
};

const login = async (req, res, next) => {
  try {
    const { data, token } = await authService.login(req);

    success(
      res,
      {
        user: { id: data.id, email: data.email, role: data.role, firstName: data.firstName, lastName: data.lastName },
        token,
      },
      MESSAGES.LOGIN_SUCCESS
    );
  } catch (err) {
    error(res, err.message);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    const result = await authService.forgotPassword(req);
    success(res, result, MESSAGES.RESET_LINK_SENT);
  } catch (err) {
    error(res, err.message);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;
    const result = await authService.resetPassword(req, token, password);
    success(res, result, MESSAGES.PASSWORD_RESET_SUCCESS);
  } catch (err) {
    error(res, err.message);
  }
};

const logout = async (req, res, next) => {
  try {
    const result = await authService.logout(req);
    success(res, null, MESSAGES.LOGOUT_SUCCESS);
  } catch (err) {
    error(res, err.message);
  }
};

const checkEmailAlreadyExists = async (req, res, next) => {
  try {
    const result = await authService.checkEmailAlreadyExists(req);
    success(res, result, result.message);
  } catch (err) {
    error(res, err.message);
  }
};
module.exports = {
  register,
  login,
  forgotPassword,
  resetPassword,
  logout,
  checkEmailAlreadyExists,
};

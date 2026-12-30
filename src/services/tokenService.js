const jwt = require("jsonwebtoken");

// =============================
// 🔐 Generate JWT Token
// =============================

const generateToken = async (user) => {
  try {
    const payload = {
      id: user._id,
      email: user.email,
      role: user.role,
      name: `${user.firstName} ${user.lastName}`,
    };

    const token = await new Promise((resolve, reject) => {
      jwt.sign(
        payload,
        process.env.JWT_SECRET,
        { expiresIn: "1d" },
        (err, token) => {
          if (err) reject(err);
          else resolve(token);
        }
      );
    });

    return token;
  } catch (error) {
    console.error("Error generating token:", error.message);
    throw new Error("Failed to generate token");
  }
};

// =============================
// 🔍 Verify JWT Token
// =============================
const verifyToken = async (token) => {
  try {
    const decoded = await new Promise((resolve, reject) => {
      jwt.verify(token, process.env.JWT_SECRET, (err, decodedData) => {
        if (err) reject(err);
        else resolve(decodedData);
      });
    });
    return decoded;
  } catch (error) {
    console.error("Invalid or expired token:", error.message);
    return null;
  }
};

// =============================
// 🚪 Decode JWT Without Verifying (Optional)
// =============================
const decodeToken = (token) => {
  try {
    return jwt.decode(token);
  } catch {
    return null;
  }
};

module.exports = {
  generateToken,
  verifyToken,
  decodeToken,
};

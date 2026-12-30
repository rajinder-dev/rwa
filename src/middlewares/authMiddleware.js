const { verifyToken } = require("../services/tokenService");
const { client } = require("../config/redis");
const { TOKEN_TYPES } = require("../applicationConstants");

module.exports = async function (req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer "))
    return res.status(401).json({ message: "Missing token" });
  const token = auth.split(" ")[1];
  const isBlacklisted = await client.get(
    `${TOKEN_TYPES.RWA_BLACKLIST}${token}`
  );
  if (isBlacklisted)
    return res.status(401).json({ message: "Token has been revoked" });
  try {
    const payload = await verifyToken(token);
    req.user = { id: payload.id, role: payload.role, email: payload.email };
    req.token = token;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

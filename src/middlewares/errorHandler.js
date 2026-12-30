module.exports = (err, req, res, next) => {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  const status = err.status || err.statusCode || 500;
  const isDev = process.env.NODE_ENV === "development";
  const message =
    status < 500 || isDev
      ? (err.message || "Internal Server Error")
      : "Internal Server Error";
  res
    .status(status)
    .json({ success: false, message: message });
};

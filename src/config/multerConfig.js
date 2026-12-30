const multer = require("multer");

// Memory storage only
const memoryStorage = multer.memoryStorage();

/**
 * Generate multer upload instance dynamically
 * @param {Array} fields - Array of objects: [{ name: "fieldName", maxCount: 1 }]
 */
const upload = (fields) => {
  return multer({ storage: memoryStorage }).fields(fields);
};

module.exports = upload;

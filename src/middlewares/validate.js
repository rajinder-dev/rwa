const Joi = require("joi");

const validate =
  (schema, property = "body") =>
  (req, res, next) => {
    const data = req[property];
    const { error } = schema.validate(data, {
      abortEarly: false,
      allowUnknown: false,
    });
    if (error) {
      return res
        .status(400)
        .json({ message: error.details.map((d) => d.message).join(", ") });
    }
    next();
  };

module.exports = validate;

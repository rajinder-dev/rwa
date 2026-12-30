const Joi = require("joi");
const { ORDER_TYPE } = require("../applicationConstants");

const objectIdHex = /^[0-9a-fA-F]{24}$/;

const assetIdSchema = Joi.string()
  .pattern(objectIdHex)
  .required()
  .messages({ "string.pattern.base": "Invalid assetId" });

const orderIdSchema = Joi.string()
  .pattern(objectIdHex)
  .required()
  .messages({ "string.pattern.base": "Invalid orderId" });

exports.validateAssetId = Joi.object({
  assetId: assetIdSchema,
});

exports.validateOrderId = Joi.object({
  orderId: orderIdSchema,
});

exports.placeOrder = Joi.object({
  assetId: assetIdSchema,
  tokenAmount: Joi.number().min(0.0001).required(),
  pricePerToken: Joi.number().min(0).when("orderType", {
    is: "limit",
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),
  orderType: Joi.string()
    .valid(...Object.values(ORDER_TYPE))
    .required()
    .lowercase(),
});

exports.cancelOrder = Joi.object({
  orderId: orderIdSchema,
});

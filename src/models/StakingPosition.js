const mongoose = require("mongoose");

const StakingPositionSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        poolId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "StakingPool",
            required: true,
        },
        assetId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Asset",
            required: true,
        },
        stakedAmount: {
            type: Number,
            required: true,
            min: 0.0001, // in tokens
        },
        amountPaid: {
            type: Number,
            required: true,
            min: 0, // value in SAR at stake time
        },
        startDate: {
            type: Date,
            required: true,
        },
        endDate: {
            type: Date,
            required: true,
        },
        rewardAmount: {
            type: Number,
            default: 0, // reward in SAR
        },
        paymentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PaymentTransaction",
        },
        status: {
            type: String,
            enum: ["active", "completed", "failed"],
            default: "active",
        },
    },
    { timestamps: true }
);

StakingPositionSchema.index({ userId: 1 });
StakingPositionSchema.index({ poolId: 1 });
StakingPositionSchema.index({ assetId: 1 });
StakingPositionSchema.index({ status: 1 });
StakingPositionSchema.index({ endDate: 1 });

module.exports = mongoose.model("StakingPosition", StakingPositionSchema);

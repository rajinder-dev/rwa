const mongoose = require("mongoose");

const StakingPoolSchema = new mongoose.Schema(
    {
        assetId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Asset",
            required: true,
        },
        assetCategory: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AssetCategory",
            required: true,
        },
        ownerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        poolName: {
            type: String,
            required: true,
            trim: true,
        },
        annualYield: {
            type: Number,
            required: true,
            min: 0,
        },
        lockPeriod: {
            type: Number,
            required: true,
            min: 1, // lock period in days
        },
        minStake: {
            type: Number,
            required: true,
            min: 0, // minimum stake in SAR
        },
        targetStakeAmount: {
            type: Number,
            required: true,
            min: 0, // target stake amount in SAR
        },
        totalStaked: {
            type: Number,
            default: 0, // total amount staked in SAR
        },
        participantsCount: {
            type: Number,
            default: 0,
        },
        benefits: {
            type: [String],
            default: [],
        },
        status: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            default: "pending",
        },
        rejectionReason: {
            type: String,
            default: null,
        },
    },
    { timestamps: true }
);

StakingPoolSchema.index({ assetId: 1 });
StakingPoolSchema.index({ ownerId: 1 });
StakingPoolSchema.index({ status: 1 });

module.exports = mongoose.model("StakingPool", StakingPoolSchema);

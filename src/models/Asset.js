const mongoose = require("mongoose");
const { ASSET_VERIFICATION_STATUS, VERIFICATION_STATUS } = require("../applicationConstants");
const { FEATURES_AND_AMENITIES } = require("../applicationConstants");
const { PROPERTY_TYPE } = require("../applicationConstants");
const { LICENSE_TYPE, ENERGY_TYPE, ENERGY_UNIT, COMMODITY_TYPE, ART_CONDITION, LUXURY_CONDITION, INVENTORY_TYPE, CREDIT_RATING, ISLAMIC_FINANCE_PRODUCT_TYPE, SIZE_UNIT, SPV_STRUCTURE_TYPE } = require("../applicationConstants");

const AssetSchema = new mongoose.Schema(
  {
    // -------------------------------
    // 1. SELECT ASSET CATEGORY
    // -------------------------------
    assetCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AssetCategory",
      required: true,
    },

    // -------------------------------
    // 2. BASIC INFORMATION
    // -------------------------------
    basicInfo: {
      assetName: { type: String, required: true, trim: true },
      description: { type: String, required: true, trim: true },

      completeAddress: {
        streetAddress: { type: String, trim: true },

        country: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Country",
        },

        state: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "State",
        },

        city: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "City",
        },

        zipCode: { type: String, trim: true },
      },

      // Property specs (Real Estate only)
      propertySpecifications: {
        propertyType: {
          type: String,
          enum: PROPERTY_TYPE,
        },
        sizeSqFt: { type: Number },
        sizeUnit: { type: String, enum: Object.values(SIZE_UNIT) },
        bedrooms: { type: Number },
        bathrooms: { type: Number },
        parkinSpaces: { type: Number },
        yearBuilt: { type: Number },
      },
      featuresAndAmenities: {
        type: [
          {
            type: String,
            enum: FEATURES_AND_AMENITIES, // Validate only allowed features
          },
        ],
        default: [],
        validate: {
          validator: function (value) {
            // ensure array items exist in allowed constants
            return value.every((item) => FEATURES_AND_AMENITIES.includes(item));
          },
          message: "Invalid feature selected.",
        },
      },

      energyAssetDetails:{
        energyType: {
          type: String,
          enum: ENERGY_TYPE,
        },
        installedCapacity: { type: Number },
        unit: { type: String, enum: ENERGY_UNIT },
        annualEnergyProduction: { type: Number },
        projectLocation: { type: String },
      },

      commodityAssetDetails:{
        commodityType: {
          type: String,
          enum: COMMODITY_TYPE,
        },
        commodityQuantity: { type: Number },
        grade: { type: String },
        location: { type: String },
      },

      artsAndCollectiblesAssetDetails:{
        artist: {
          type: String,
        },
        yearCreated: {
          type: String,
        },
        condition: {
          type: String,
          enum: ART_CONDITION,
        },
        authenticityCertificate: { type: String },
        provenance: { type: String },
      },

      luxuryAssetDetails:{
        brand: {
          type: String,
        },
        model: {
          type: String,
        },
        serialNumber: { type: String },
        manufacturedYear: { type: String },
        condition: {
          type: String,
          enum: LUXURY_CONDITION,
        },
      },
      supplyChainAndInventoryAssetDetails:{
        inventoryType: {
          type: String,
          enum: INVENTORY_TYPE,
        },
        inventoryQuantity: { type: String },
        inventoryLocation: { type: String },
      },
      equipmentAndMachineryAssetDetails:{
        manufacturer: { type: String },
        modelNumber: { type: String },
        yearManufactured: { type: String },
        operatingHours: { type: String },
        maintenanceHistory: { type: String },
        currentLocation: { type: String },
      },
      debtInstrumentsAssetDetails:{
        issuer: { type: String },
        faceValue: { type: Number },
        interestRate: { type: Number },
        creditRating: { type: String, enum: CREDIT_RATING },
        maturityDate: { type: Date },
      },
      islamicFinanceAssetDetails:{
        islamicProductType: {
          type: String,
          enum: ISLAMIC_FINANCE_PRODUCT_TYPE,
        },
        expectedProfitRate: { type: String },
        term: { type: String },
        shariaAdvisor: { type: String },
        underlyingAsset: { type: String },
      },
    },

    assetImages: {
      mainImage: {
        fileUrl: { type: String, required: true },
        fileType: {
          type: String,
          enum: ["jpg", "jpeg", "png"],
          required: true,
        },
        fileSize: {
          type: Number,
          max: 10 * 1024 * 1024, // 10MB
          required: true,
        },
      },

      galleryImages: {
        type: [
          {
            fileUrl: { type: String, required: true },
            fileType: {
              type: String,
              enum: ["jpg", "jpeg", "png"],
              required: true,
            },
            fileSize: {
              type: Number,
              max: 10 * 1024 * 1024, // 10MB
              required: true,
            },
          },
        ],
        validate: {
          validator: function (arr) {
            return arr.length <= 8;
          },
          message: "You can upload up to 8 gallery images.",
        },
      },
    },

    // ------------------------------------
    // SPV Documents (Uploads)
    // ------------------------------------
    spvDetails: {
      spvName: {
        type: String,
       // required: true,
        trim: true,
      },

      registrationNumber: {
        type: String,
        // required: true,
        trim: true,
      },

      jurisdiction: {
        type: String,
        // required: true,
        trim: true,
      },

      structureType: {
        type: String,
        trim: true,
      },

      registeredAddress: {
        type: String,
        trim: true,
      },

      taxRegistrationNumber: {
        type: String,
        trim: true,
      },

      formationDate: {
        type: Date,
      },

      licenseType: {
        type: String,
        trim: true,
        enum: LICENSE_TYPE,
      },

      licenseExpiryDate: {
        type: Date,
      },

      authorizedSignatory: {
        type: String,
        trim: true,
      },

      purpose: {
        type: String,
        // required: true,
        trim: true,
      },

      // ------------------------------------
      // UPDATED: SPV Certificate / Documents
      // ------------------------------------
      spvDocuments: {
        type: [
          {
            documentName: {
              type: String,
              // required: true,
              trim: true,
            },

            fileUrl: {
              type: String,
              // required: true,
            },

            fileType: {
              type: String,
              enum: ["pdf", "jpg", "jpeg", "png"], // allowed files
              // required: true,
            },

            fileSize: {
              type: Number,
              // required: true,
              max: 10 * 1024 * 1024, // 10MB
            },
          },
        ],

        // LIMIT TO 5 FILES
        validate: {
          validator: function (arr) {
            return arr.length <= 5;
          },
          message: "You can upload a maximum of 5 SPV documents.",
        },
      },

      // ------------------------------------
      // UPDATED: SPV Signature
      // ------------------------------------
      spvSignature: {
        fileUrl: { 
          type: String,
          // required: true
        },
        fileType: {
          type: String,
          enum: ["png", "jpg", "jpeg"],
          // required: true,
        },
        fileSize: {
          type: Number,
          max: 20 * 1024 * 1024,
          // required: true,
        },
      },
      // spvSignature: {
      //   type: [
      //     {
      //       fileUrl: {
      //         type: String,
      //         // required: true,
      //       },

      //       fileType: {
      //         type: String,
      //         enum: ["jpg", "jpeg", "png"], // allowed files
      //         // required: true,
      //       },

      //       fileSize: {
      //         type: Number,
      //         // required: true,
      //         max: 10 * 1024 * 1024, // 10MB
      //       },
      //     },
      //   ],

      //   // LIMIT TO 1 FILES
      //   validate: {
      //     validator: function (arr) {
      //       return arr.length <= 1;
      //     },
      //     message: "You can upload a maximum of 1 SPV signature.",
      //   },
      // },
    },

    // -------------------------------
    // 3. FINANCIAL DETAILS
    // -------------------------------
    financialDetails: {
      valuationReport: {
        fileUrl: { type: String, required: true },
        fileType: {
          type: String,
          enum: ["pdf"],
          required: true,
        },
        fileSize: {
          type: Number,
          max: 10 * 1024 * 1024, // 10MB
          required: true,
        },
      },
      isValuationReportVerified: { type: String, enum: Object.values(VERIFICATION_STATUS), default: VERIFICATION_STATUS[0] },
      valuationReportVerifiedAt: { type: Date, default: null },
      rejectionReason: { type: String, default: null },
      valuationFilesNeedToBeUpdated: { type: [String], default: [] },
      
      totalAssetValue: { type: Number, required: true },
      rentalYield: { type: Number, default: 0 }, // UI shows Rental Yield (%)
      expectedROI: { type: Number, required: true },
      minimumInvestment: { type: Number, required: true },
      dividendFrequency: { type: String, required: true },
    },

    // -------------------------------
    // 4. DOCUMENTATION
    // -------------------------------
    documentation: {
      // PROPERTY CERTIFICATE (REGA)
      regaCertificate: {
        fileUrl: { type: String, 
          // required: true 
        },
        fileType: {
          type: String,
          enum: ["pdf", "jpg", "jpeg", "png"],
          // required: true,
        },
        fileSize: {
          type: Number,
          max: 10 * 1024 * 1024, // 10MB
          // required: true,
        },
      },

      // TITLE DEED (MULTIPLE)
      titleDeed: {
        fileUrl: { 
          type: String,
          // required: true
        },
        fileType: {
          type: String,
          enum: ["pdf", "zip"],
          required: true,
        },
        fileSize: {
          type: Number,
          max: 20 * 1024 * 1024,
          required: true,
        },
      },
      // titleDeed: {
      //     type: [
      //       {
      //         fileUrl: { type: String, 
      //         //required: true 
      //         },
      //         fileType: {
      //           type: String,
      //           enum: ["pdf", "zip"], // matches UI: PDF or ZIP
      //           required: true,
      //         },
      //         fileSize: {
      //           type: Number,
      //           max: 20 * 1024 * 1024, // 20MB limit as per UI
      //           required: true,
      //         },
      //       },
      //     ],
      //     validate: {
      //       validator: function (arr) {
      //         return arr.length <= 1; // You can adjust limit as needed
      //       },
      //       message: "You can upload up to 1 title deeds.",
      //     },
      //   },

      // LEGAL DOCUMENTS (MULTIPLE)
      legalDocuments: {
        type: [
          {
            fileUrl: { type: String, required: true },
            fileType: {
              type: String,
              enum: ["pdf", "zip"], // matches UI: PDF or ZIP
              required: true,
            },
            fileSize: {
              type: Number,
              max: 20 * 1024 * 1024, // 20MB limit as per UI
              required: true,
            },
          },
        ],
        validate: {
          validator: function (arr) {
            return arr.length <= 10; // You can adjust limit as needed
          },
          message: "You can upload up to 10 legal documents.",
        },
      },
    },

    // -------------------------------
    // 5. TOKEN ECONOMICS
    // -------------------------------
    tokenEconomics: {
      tokenPriceUSD: { type: Number, required: true },
      totalSupply: { type: Number, required: true },
      tokensSold: { type: Number, default: 0 },
      lastTradePrice: { type: Number, default: null },
      ticker: { type: String, default: null },
      // totalMarketCapUSD: { type: Number, required: true },
      // equityPerTokenPercent: { type: Number, required: true },
    },

    // --- Deployment Details (UI Controlled + Blockchain) ---
    deployment: {
      blockchainNetwork: { type: String, default: "Ethereum" }, // e.g. "XRPL (Ripple Ledger)"
      tokenType: { type: String, default: "ERC-20" }, // e.g. "Asset-Backed Security Token"
      custody: { type: String }, // e.g. "Regulated Digital Custodian"
      smartContract: { type: String }, // On-chain token contract address
      complianceAddress: { type: String }, // On-chain ModularCompliance address
      deployTxHash: { type: String }, // Property registration tx hash
      mintTxHash: { type: String }, // Initial mint tx hash
      deploymentStatus: {
        type: String,
        enum: ["pending", "deployed", "failed"],
        default: null,
      },
      deploymentError: { type: String, default: null },
      mintingStatus: {
        type: String,
        enum: ["not_minted", "minted", "failed"],
        default: "not_minted",
      },
      smartContract: {type: String }, // e.g. "Auto-Generated"
      blockchainResponse: {
        type: Object,
        default: () => ({})
      }
    },

    status: {
      type: String,
      enum: ASSET_VERIFICATION_STATUS,
      default: ASSET_VERIFICATION_STATUS[0],
    },

    rejectionReason: { type: String, default: null },
    filesNeedToBeUpdated: { type: [String], default: [] },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    viewedBy: { type: [mongoose.Schema.Types.ObjectId], ref: "User", default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Asset", AssetSchema);

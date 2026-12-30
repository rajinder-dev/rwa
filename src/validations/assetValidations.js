const Joi = require("joi");
const mongoose = require("mongoose");
const {
  FEATURES_AND_AMENITIES,
  PROPERTY_TYPE,
  LICENSE_TYPE,
  VERIFICATION_STATUS,
  SPV_STRUCTURE_TYPE,
  ENERGY_TYPE,
  ENERGY_UNIT,
  ASSET_CATEGORIES,
  COMMODITY_TYPE,
  ART_CONDITION,
  LUXURY_CONDITION,
  INVENTORY_TYPE,
  CREDIT_RATING,
  ISLAMIC_FINANCE_PRODUCT_TYPE,
  SIZE_UNIT,
} = require("../applicationConstants");
const AssetCategory = require("../models/Category");

const objectId = (value, helpers) => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    return helpers.error("any.invalid");
  }
  return value;
};

const fileValidator = (allowed, sizeMB, fieldName) =>
  Joi.object({
    fileUrl: Joi.string().allow("").required(),
    fileType: Joi.string()
      .valid(...allowed)
      .required(),
    fileSize: Joi.number()
      .max(sizeMB * 1024 * 1024)
      .required()
      .messages({
        "number.base": `${fieldName} size must be a number`,
        "number.min": `${fieldName} size must be greater than 0`,
        "number.max": `${fieldName} size must not exceed ${sizeMB} MB`,
        "any.required": `${fieldName} size is required`,
      }),
  });

  const spvDocumentValidator = (allowed, sizeMB, fieldName) =>
    Joi.object({
      documentName: Joi.string().required(),
      fileUrl: Joi.string().allow("").required(),
      fileType: Joi.string().valid(...allowed).required(),
      fileSize: Joi.number().max(sizeMB * 1024 * 1024).required().messages({
        "number.base": `${fieldName} size must be a number`,
        "number.min": `${fieldName} size must be greater than 0`,
        "number.max": `${fieldName} size must not exceed ${sizeMB} MB`,
        "any.required": `${fieldName} size is required`,
      }),

    });

exports.createAssetSchema = Joi.object({
  assetCategory: Joi.string().custom(objectId).required(),

  basicInfo: Joi.object({
    assetName: Joi.string().required(),
    description: Joi.string().required(),

    completeAddress: Joi.object({
      streetAddress: Joi.string().required(),
      country: Joi.string().custom(objectId).required(),
      state: Joi.string().custom(objectId).required(),
      city: Joi.string().custom(objectId).required(),
      zipCode: Joi.string().required(),
    }),

    propertySpecifications: Joi.object({
      propertyType: Joi.string().valid(...PROPERTY_TYPE),
      sizeSqFt: Joi.number(),
      sizeUnit: Joi.string().valid(...Object.values(SIZE_UNIT)),
      bedrooms: Joi.number(),
      bathrooms: Joi.number(),
      parkingSpaces: Joi.number(),
      yearBuilt: Joi.number(),
    }),

    featuresAndAmenities: Joi.array().items(
      Joi.string().valid(...FEATURES_AND_AMENITIES)
    ),

    energyAssetDetails: Joi.object({
      energyType: Joi.string().valid(...Object.values(ENERGY_TYPE)).required(),
      installedCapacity: Joi.number().required(),
      unit: Joi.string().valid(...Object.values(ENERGY_UNIT)).required(),
      annualEnergyProduction: Joi.number().required(),
      projectLocation: Joi.string().required(),
    }),
    commodityAssetDetails: Joi.object({
      commodityType: Joi.string().valid(...Object.values(COMMODITY_TYPE)).required(),
      commodityQuantity: Joi.number().required(),
      grade: Joi.string().required(),
      location: Joi.string().required(),
    }),
    artsAndCollectiblesAssetDetails: Joi.object({
      artist: Joi.string().required(),
      yearCreated: Joi.string().required(),
      condition: Joi.string().valid(...Object.values(ART_CONDITION)).required(),
      authenticityCertificate: Joi.string().required(),
      provenance: Joi.string().required(),
    }),
    luxuryAssetDetails: Joi.object({
      brand: Joi.string().required(),
      model: Joi.string().required(),
      serialNumber: Joi.string().required(),
      manufacturedYear: Joi.string().required(),
      condition: Joi.string().valid(...Object.values(LUXURY_CONDITION)).required(),
    }),
    supplyChainAndInventoryAssetDetails: Joi.object({
      inventoryType: Joi.string().valid(...Object.values(INVENTORY_TYPE)).required(),
      inventoryQuantity: Joi.string().required(),
      inventoryLocation: Joi.string().required(),
    }),
    equipmentAndMachineryAssetDetails: Joi.object({
      manufacturer: Joi.string().required(),
      modelNumber: Joi.string().required(),
      yearManufactured: Joi.string().required(),
      operatingHours: Joi.string().required(),
      maintenanceHistory: Joi.string().required(),
      currentLocation: Joi.string().required(),
    }),
    debtInstrumentsAssetDetails: Joi.object({
      issuer: Joi.string().required(),
      faceValue: Joi.number().required(),
      interestRate: Joi.number().required(),
      creditRating: Joi.string().valid(...Object.values(CREDIT_RATING)).required(),
      maturityDate: Joi.date().required(),
    }),
    islamicFinanceAssetDetails: Joi.object({
      islamicProductType: Joi.string().valid(...Object.values(ISLAMIC_FINANCE_PRODUCT_TYPE)).required(),
      expectedProfitRate: Joi.string().required(),
      term: Joi.string().required(),
      shariaAdvisor: Joi.string().required(),
      underlyingAsset: Joi.string().required(),
    }),
  }).required(),

  assetImages: Joi.object({
    mainImage: fileValidator(["jpg", "jpeg", "png"], 10, "mainImage").required(),
    galleryImages: Joi.array()
      .max(8)
      .items(fileValidator(["jpg", "jpeg", "png"], 10, "galleryImages")),
  }).required(),

  spvDetails: Joi.object({
    spvName: Joi.string().required(),
    registrationNumber: Joi.string().required(),
    jurisdiction: Joi.string().required(),
    registeredAddress: Joi.string(),
    taxRegistrationNumber: Joi.string(),
    formationDate: Joi.date(),
    licenseType: Joi.string().valid(...LICENSE_TYPE),
    licenseExpiryDate: Joi.date(),
    authorizedSignatory: Joi.string(),
    purpose: Joi.string().required(),
    structureType: Joi.string().valid(...Object.values(SPV_STRUCTURE_TYPE)),

    spvDocuments: Joi.array()
      .min(1)
      .max(5)
      .items(spvDocumentValidator(["pdf", "jpg", "jpeg", "png"], 10, "spvDocuments"))
      .required(),
    
    spvSignature: fileValidator(["jpg", "jpeg", "png"], 10, "spvSignature").required(),
    
  
  }),

  financialDetails: Joi.object({
    valuationReport: fileValidator(["pdf"], 10, "valuationReport").required(),
    totalAssetValue: Joi.number().required(),
    rentalYield: Joi.number(),
    expectedROI: Joi.number().required(),
    minimumInvestment: Joi.number().required(),
    dividendFrequency: Joi.string().required(),
  }).required(),

  documentation: Joi.object({
    regaCertificate: fileValidator(
      ["pdf", "jpg", "jpeg", "png"],
      10,
      "regaCertificate"
    ).optional(),
    titleDeed: fileValidator(["pdf", "zip"], 10, "titleDeed").optional(),
    legalDocuments: Joi.array()
      .max(10)
      .items(fileValidator(["pdf", "zip"], 10, "legalDocuments")),
  }).optional(),

  tokenEconomics: Joi.object({
    tokenPriceUSD: Joi.number().required(),
    totalSupply: Joi.number().required(),
    // totalMarketCapUSD: Joi.number().required(),
    // equityPerTokenPercent: Joi.number().required(),
  }).required(),

  tokenConfiguration: Joi.object({
    blockchainNetwork: Joi.string().required(),
    minimumInvestment: Joi.number().required(),
    fractionalOwnership: Joi.boolean().required(),
  }).required(),

  regaDetails: Joi.object({
    ownerName: Joi.string().required(),
    crNumber: Joi.string().required(),
    deedNumber: Joi.string().required(),
    // location: Joi.string().required(),
    // regaCertificate: fileValidator(["pdf", "jpg", "jpeg", "png"], 10).required(),
    // propertyType: Joi.string().valid(...PROPERTY_TYPE).required(),
  }),

  deployment: Joi.object({
    blockchainNetwork: Joi.string(),
    tokenType: Joi.string(),
    custody: Joi.string(),
    smartContract: Joi.string(),
  }),

  createdBy: Joi.string().custom(objectId),
});
// .custom(async (value, helpers) => {
//   const category = await AssetCategory.findById(value.assetCategory);
//   if (!category) {
//     throw new Error("Invalid asset category");
//   }
//   const name = category.name;

//   if (name === ASSET_CATEGORIES.REAL_ESTATE) {
//     if (!value.basicInfo?.completeAddress) {
//       throw new Error("completeAddress is required for Real Estate");
//     }
//     if (!value.basicInfo?.propertySpecifications) {
//       throw new Error("propertySpecifications is required for Real Estate");
//     }
//     if (!Array.isArray(value.basicInfo?.featuresAndAmenities)) {
//       throw new Error("featuresAndAmenities is required for Real Estate");
//     }
//     if (!value.spvDetails) {
//       throw new Error("spvDetails is required for Real Estate");
//     }
//   }

//   if (name === ASSET_CATEGORIES.RENEWABLE_ENERGY) {
//     const ed = value.basicInfo?.energyAssetDetails;
//     if (!ed || typeof ed !== "object") {
//       throw new Error("energyAssetDetails is required for Renewable Energy");
//     }
//     if (!ed.energyType) {
//       throw new Error("energyAssetDetails.energyType is required");
//     }
//     if (ed.installedCapacity == null) {
//       throw new Error("energyAssetDetails.installedCapacity is required");
//     }
//     if (!ed.unit) {
//       throw new Error("energyAssetDetails.unit is required");
//     }
//     if (ed.annualEnergyProduction == null) {
//       throw new Error("energyAssetDetails.annualEnergyProduction is required");
//     }
//     if (!ed.projectLocation) {
//       throw new Error("energyAssetDetails.projectLocation is required");
//     }
//   }

//   return value;
// });

// Update schema - all fields optional for partial updates
const fileValidatorOptional = (allowed, sizeMB) =>
  Joi.object({
    fileUrl: Joi.string(),
    fileType: Joi.string().valid(...allowed),
    fileSize: Joi.number().max(sizeMB * 1024 * 1024),
  }).min(1);

exports.updateAssetSchema = Joi.object({
  assetCategory: Joi.string().custom(objectId),

  basicInfo: Joi.object({
    assetName: Joi.string(),
    description: Joi.string(),
    completeAddress: Joi.object({
      streetAddress: Joi.string(),
      country: Joi.string().custom(objectId),
      state: Joi.string().custom(objectId),
      city: Joi.string().custom(objectId),
      zipCode: Joi.string(),
    }),
    propertySpecifications: Joi.object({
      propertyType: Joi.string().valid(...PROPERTY_TYPE),
      sizeSqFt: Joi.number(),
      sizeUnit: Joi.string().valid(...Object.values(SIZE_UNIT)),
      bedrooms: Joi.number(),
      bathrooms: Joi.number(),
      parkinSpaces: Joi.number(),
      yearBuilt: Joi.number(),
    }),
    featuresAndAmenities: Joi.array().items(
      Joi.string().valid(...FEATURES_AND_AMENITIES)
    ),
    energyAssetDetails: Joi.object({
      energyType: Joi.string().valid(...Object.values(ENERGY_TYPE)),
      installedCapacity: Joi.number(),
      unit: Joi.string().valid(...Object.values(ENERGY_UNIT)),
      annualEnergyProduction: Joi.number(),
      projectLocation: Joi.string(),
    }),
    commodityAssetDetails: Joi.object({
      commodityType: Joi.string().valid(...Object.values(COMMODITY_TYPE)),
      commodityQuantity: Joi.string(),
      grade: Joi.string(),
      location: Joi.string(),
    }),
    artsAndCollectiblesAssetDetails: Joi.object({
      artist: Joi.string(),
      yearCreated: Joi.string(),
      condition: Joi.string().valid(...Object.values(ART_CONDITION)),
      authenticityCertificate: Joi.string(),
      provenance: Joi.string(),
    }),
    luxuryAssetDetails: Joi.object({
      brand: Joi.string(),
      model: Joi.string(),
      serialNumber: Joi.string(),
      manufacturedYear: Joi.string(),
      condition: Joi.string().valid(...Object.values(LUXURY_CONDITION)),
    }),
    supplyChainAndInventoryAssetDetails: Joi.object({
      inventoryType: Joi.string().valid(...Object.values(INVENTORY_TYPE)),
      inventoryQuantity: Joi.string(),
      inventoryLocation: Joi.string(),
    }),
    equipmentAndMachineryAssetDetails: Joi.object({
      manufacturer: Joi.string(),
      modelNumber: Joi.string(),
      yearManufactured: Joi.string(),
      operatingHours: Joi.string(),
      maintenanceHistory: Joi.string(),
      currentLocation: Joi.string(),
    }),
    debtInstrumentsAssetDetails: Joi.object({
      issuer: Joi.string(),
      faceValue: Joi.number(),
      interestRate: Joi.number(),
      creditRating: Joi.string().valid(...Object.values(CREDIT_RATING)),
      maturityDate: Joi.date(),
    }),
    islamicFinanceAssetDetails: Joi.object({
      islamicProductType: Joi.string().valid(...Object.values(ISLAMIC_FINANCE_PRODUCT_TYPE)),
      expectedProfitRate: Joi.string(),
      term: Joi.string(),
      shariaAdvisor: Joi.string(),
      underlyingAsset: Joi.string(),
    }),
  }),

  assetImages: Joi.object({
    mainImage: fileValidatorOptional(["jpg", "jpeg", "png"], 10),
    galleryImages: Joi.array()
      .max(8)
      .items(fileValidatorOptional(["jpg", "jpeg", "png"], 10)),
  }),

  spvDetails: Joi.object({
    spvName: Joi.string(),
    registrationNumber: Joi.string(),
    jurisdiction: Joi.string(),
    structureType: Joi.string().valid(...Object.values(SPV_STRUCTURE_TYPE)).allow("").optional(),
    registeredAddress: Joi.string(),
    taxRegistrationNumber: Joi.string(),
    formationDate: Joi.date(),
    licenseType: Joi.string().valid(...LICENSE_TYPE),
    licenseExpiryDate: Joi.date(),
    authorizedSignatory: Joi.string(),
    purpose: Joi.string(),
    structureType: Joi.string().valid(...Object.values(SPV_STRUCTURE_TYPE)),
    spvDocuments: Joi.array()
      .max(5)
      .items(fileValidatorOptional(["pdf", "jpg", "jpeg", "png"], 10)),
    spvSignature: fileValidatorOptional(["jpg", "jpeg", "png"], 10),
  }),

  financialDetails: Joi.object({
    valuationReport: fileValidatorOptional(["pdf"], 10),
    totalAssetValue: Joi.number(),
    rentalYield: Joi.number(),
    expectedROI: Joi.number(),
    minimumInvestment: Joi.number(),
    dividendFrequency: Joi.string(),
  }),

  documentation: Joi.object({
    regaCertificate: fileValidatorOptional(
      ["pdf", "jpg", "jpeg", "png"],
      10
    ),
    titleDeed: fileValidatorOptional(["pdf", "zip"], 10),
    legalDocuments: Joi.array()
      .max(10)
      .items(fileValidatorOptional(["pdf", "zip"], 10)),
  }),

  tokenEconomics: Joi.object({
    tokenPriceUSD: Joi.number(),
    totalSupply: Joi.number(),

  }),

  tokenConfiguration: Joi.object({
    blockchainNetwork: Joi.string().optional(),
    minimumInvestment: Joi.number().optional(),
    fractionalOwnership: Joi.boolean().optional(),
  }).optional(),

  regaDetails: Joi.object({
    ownerName: Joi.string().optional(),
    crNumber: Joi.string().optional(),
    deedNumber: Joi.string().optional(),
    // location: Joi.string().required(),
    // regaCertificate: fileValidator(["pdf", "jpg", "jpeg", "png"], 10).required(),
    // propertyType: Joi.string().valid(...PROPERTY_TYPE).required(),
  }).optional(),


  deployment: Joi.object({
    blockchainNetwork: Joi.string(),
    tokenType: Joi.string(),
    custody: Joi.string(),
    smartContract: Joi.string(),
  }),

  status: Joi.string().valid(...VERIFICATION_STATUS),
}).min(1);

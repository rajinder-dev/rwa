const Country = require("../models/Country");
const State = require("../models/State");
const City = require("../models/City");
const {
  RISK_TOLERANCE,
  ASSET_OWNED,
  INVESTMENT_EXPERIENCE,
  INVESTOR_TYPE,
  OWNER_TYPE,
  ID_TYPE,
  ANNUAL_INCOME,
  NET_WORTH,
  PRIMARY_ASSET_TYPE,
  BUSINESS_TYPE,
  NUMBER_OF_EMPLOYEES,
  PROPERTY_TYPE,
  ENERGY_TYPE,
  COMMODITY_TYPE,
  ARTIST,
  SPV_STRUCTURE_TYPE,
  ENERGY_UNIT,
  ART_CONDITION,
  LUXURY_CONDITION,
  INVENTORY_TYPE,
  CREDIT_RATING,
  ISLAMIC_FINANCE_PRODUCT_TYPE,
  SIZE_UNIT,
  FEATURES_AND_AMENITIES,
} = require("../applicationConstants");

// -------- COUNTRY --------s
const getCountries = async () => {
  return await Country.find({code: {$in: ["AE", "SA"]}}).sort({ name: 1 });
};

const getCountryById = async (id) => {
  return await Country.findById(id);
};

// -------- STATE --------
const getStatesByCountry = async (countryId) => {
  return await State.find({ country: countryId }).sort({ name: 1 });
};

// -------- CITY --------
const getCitiesByState = async (stateId) => {
  return await City.find({ state: stateId }).sort({ name: 1 });
};

const getRegistrationData = async () => {
  const data = {
    riskToleranceOptions: Object.values(RISK_TOLERANCE).map((item) => ({
      key: item.key,
      label: item.label,
    })),
    assetsOwnedOptions: Object.values(ASSET_OWNED).map((item) => ({
      key: item.key,
      label: item.label,
    })),
    investmentExperienceOptions: Object.values(INVESTMENT_EXPERIENCE).map(
      (item) => ({
        key: item.key,
        label: item.label,
      })
    ),
    investorTypeOptions: INVESTOR_TYPE,
    ownerTypeOptions: OWNER_TYPE,
    idTypeOptions: ID_TYPE,
    annualIncomeOptions: ANNUAL_INCOME,
    netWorthOptions: NET_WORTH,
    primaryAssetTypeOptions: PRIMARY_ASSET_TYPE,
    businessTypeOptions: BUSINESS_TYPE,
    numberOfEmployeesOptions: NUMBER_OF_EMPLOYEES,
  };
  return data;
};

const getAssetCreationData = async () => {
  const data = {
    propertyTypeOptions: PROPERTY_TYPE,
    energyTypeOptions: ENERGY_TYPE,
    commodityTypeOptions: COMMODITY_TYPE,
    artistOptions: ARTIST,
    spvStructureTypeOptions: SPV_STRUCTURE_TYPE,
    energyUnitOptions: ENERGY_UNIT,
    artConditionOptions: ART_CONDITION,
    luxuryConditionOptions: LUXURY_CONDITION,
    inventoryTypeOptions: INVENTORY_TYPE,
    creditRatingOptions: CREDIT_RATING,
    islamicFinanceProductTypeOptions: ISLAMIC_FINANCE_PRODUCT_TYPE,
    sizeUnitOptions: SIZE_UNIT,
    featuresAndAmenitiesOptions: FEATURES_AND_AMENITIES,
  };
  return data;
};
module.exports = {
  getCountries,
  getCountryById,
  getStatesByCountry,
  getCitiesByState,
  getRegistrationData,
  getAssetCreationData,
};

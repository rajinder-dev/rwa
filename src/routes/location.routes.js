const express = require("express");
const router = express.Router();

const {
  fetchCountries,
  fetchStatesByCountry,
  fetchCitiesByState,
  fetchRegistrationData,
  fetchAssetCreationData,
} = require("../controllers/locationController");

// GET COUNTRY LIST
router.get("/countries", fetchCountries);

// GET STATE LIST BY COUNTRY
router.get("/states/:countryId", fetchStatesByCountry);

// GET CITY LIST BY STATE
router.get("/cities/:stateId", fetchCitiesByState);

// GET REGISTRATION DATA
router.get("/registrationData", fetchRegistrationData);

// GET ASSET CREATION DATA
router.get("/assetCreationData", fetchAssetCreationData);

module.exports = router;

const {
  getCountries,
  getStatesByCountry,
  getCitiesByState,
  getRegistrationData,
  getAssetCreationData,
} = require("../services/locationService");

// GET ALL COUNTRIES
exports.fetchCountries = async (req, res) => {
  try {
    const data = await getCountries();
    res.status(200).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET STATES BY COUNTRY
exports.fetchStatesByCountry = async (req, res) => {
  try {
    const countryId = req.params.countryId;
    const data = await getStatesByCountry(countryId);

    res.status(200).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET CITIES BY STATE
exports.fetchCitiesByState = async (req, res) => {
  try {
    const stateId = req.params.stateId;
    const data = await getCitiesByState(stateId);

    res.status(200).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET ALL REGISTRATION DATA
exports.fetchRegistrationData = async (req, res) => {
  try {
    const data = await getRegistrationData();
    res.status(200).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET ASSET CREATION DATA
exports.fetchAssetCreationData = async (req, res) => {
  try {
    const data = await getAssetCreationData();
    res.status(200).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
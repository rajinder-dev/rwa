const axios = require("axios");

const api = axios.create({
  baseURL: process.env.NAFATH_BASE_URL,
  timeout: 10000,
  headers: { "Content-Type": "application/json" },
});

module.exports = api;

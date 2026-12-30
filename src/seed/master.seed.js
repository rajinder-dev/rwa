// const Country = require("../models/Country");
// const State = require("../models/State");
// const City = require("../models/City");

// const countryList = [
//   { name: "India", code: "IN", flag: "🇮🇳" },
//   { name: "United States", code: "US", flag: "🇺🇸" },
//   { name: "United Kingdom", code: "UK", flag: "🇬🇧" },
//   { name: "Canada", code: "CA", flag: "🇨🇦" },
//   { name: "Australia", code: "AU", flag: "🇦🇺" },
//   { name: "Germany", code: "DE", flag: "🇩🇪" },
//   { name: "France", code: "FR", flag: "🇫🇷" },
//   { name: "Japan", code: "JP", flag: "🇯🇵" },
//   { name: "China", code: "CN", flag: "🇨🇳" },
//   { name: "Brazil", code: "BR", flag: "🇧🇷" },
//   { name: "South Africa", code: "ZA", flag: "🇿🇦" },
//   { name: "Italy", code: "IT", flag: "🇮🇹" },
//   { name: "Spain", code: "ES", flag: "🇪🇸" },
//   { name: "Mexico", code: "MX", flag: "🇲🇽" },
//   { name: "Russia", code: "RU", flag: "🇷🇺" },
//   { name: "Netherlands", code: "NL", flag: "🇳🇱" },
//   { name: "UAE", code: "AE", flag: "🇦🇪" },
//   { name: "Singapore", code: "SG", flag: "🇸🇬" },
//   { name: "Switzerland", code: "CH", flag: "🇨🇭" },
//   { name: "New Zealand", code: "NZ", flag: "🇳🇿" },
// ];

// // ---------- GENERATORS ----------
// const generateStates = (countryName) =>
//   Array.from({ length: 10 }, (_, i) => ({
//     name: `${countryName} State ${i + 1}`,
//   }));

// const generateCities = (stateName) =>
//   Array.from({ length: 5 }, (_, i) => ({
//     name: `${stateName} City ${i + 1}`,
//   }));

// // ---------- OPTIMIZED SEEDER ----------
// async function seedMaster() {
//   try {
//     console.log("🌍 Starting optimized master seeding...");

//     // ----------------- SEED COUNTRIES -----------------
//     let countries = await Country.find({});
//     if (countries.length === 0) {
//       countries = await Country.insertMany(countryList);
//       console.log(`✓ Inserted ${countries.length} countries`);
//     } else {
//       console.log(`✓ Countries already exist (${countries.length})`);
//     }

//     // Map country[code] → country._id for fast lookup
//     const countryMap = {};
//     countries.forEach((c) => (countryMap[c.code] = c._id));

//     // ----------------- SEED STATES (BULK INSERT) -----------------
//     let existingStates = await State.countDocuments();
//     if (existingStates === 0) {
//       const stateBulk = [];

//       for (const c of countryList) {
//         const generated = generateStates(c.name);

//         generated.forEach((s) =>
//           stateBulk.push({
//             name: s.name,
//             country: countryMap[c.code],
//           })
//         );
//       }

//       const statesInserted = await State.insertMany(stateBulk);
//       console.log(`✓ Inserted ${statesInserted.length} states`);
//     } else {
//       console.log(`✓ States already exist (${existingStates})`);
//     }

//     // Fetch all states for city generation
//     const allStates = await State.find({});

//     // ----------------- SEED CITIES (BULK INSERT) -----------------
//     let existingCities = await City.countDocuments();
//     if (existingCities === 0) {
//       const cityBulk = [];

//       for (const state of allStates) {
//         const generated = generateCities(state.name);

//         generated.forEach((c) =>
//           cityBulk.push({
//             name: c.name,
//             state: state._id,
//           })
//         );
//       }

//       const citiesInserted = await City.insertMany(cityBulk);
//       console.log(`✓ Inserted ${citiesInserted.length} cities`);
//     } else {
//       console.log(`✓ Cities already exist (${existingCities})`);
//     }

//     console.log("🌱 Master seeding completed successfully (Optimized)");
//   } catch (err) {
//     console.error("❌ Seed error:", err);
//   }
// }

// module.exports = { seedMaster };



// const Country = require("../models/Country");
// const State = require("../models/State");
// const City = require("../models/City");

// const countryList = [
//   { name: "India", code: "IN", flag: "🇮🇳" },
//   { name: "United States", code: "US", flag: "🇺🇸" },
//   { name: "United Kingdom", code: "UK", flag: "🇬🇧" },
//   { name: "Canada", code: "CA", flag: "🇨🇦" },
//   { name: "Australia", code: "AU", flag: "🇦🇺" },
//   { name: "Germany", code: "DE", flag: "🇩🇪" },
//   { name: "France", code: "FR", flag: "🇫🇷" },
//   { name: "Japan", code: "JP", flag: "🇯🇵" },
//   { name: "China", code: "CN", flag: "🇨🇳" },
//   { name: "Brazil", code: "BR", flag: "🇧🇷" },
//   { name: "South Africa", code: "ZA", flag: "🇿🇦" },
//   { name: "Italy", code: "IT", flag: "🇮🇹" },
//   { name: "Spain", code: "ES", flag: "🇪🇸" },
//   { name: "Mexico", code: "MX", flag: "🇲🇽" },
//   { name: "Russia", code: "RU", flag: "🇷🇺" },
//   { name: "Netherlands", code: "NL", flag: "🇳🇱" },
//   { name: "UAE", code: "AE", flag: "🇦🇪" },
//   { name: "Singapore", code: "SG", flag: "🇸🇬" },
//   { name: "Switzerland", code: "CH", flag: "🇨🇭" },
//   { name: "New Zealand", code: "NZ", flag: "🇳🇿" },
// ];

// // Real States Data (mapped by country code)
// const statesData = {
//   IN: [
//     "Andhra Pradesh",
//     "Arunachal Pradesh",
//     "Assam",
//     "Bihar",
//     "Chhattisgarh",
//     "Goa",
//     "Gujarat",
//     "Haryana",
//     "Himachal Pradesh",
//     "Jharkhand",
//     "Karnataka",
//     "Kerala",
//     "Madhya Pradesh",
//     "Maharashtra",
//     "Manipur",
//     "Meghalaya",
//     "Mizoram",
//     "Nagaland",
//     "Odisha",
//     "Punjab",
//     "Rajasthan",
//     "Sikkim",
//     "Tamil Nadu",
//     "Telangana",
//     "Tripura",
//     "Uttar Pradesh",
//     "Uttarakhand",
//     "West Bengal",
//     "Delhi",
//     "Jammu and Kashmir",
//   ],
//   US: [
//     "California",
//     "Texas",
//     "Florida",
//     "New York",
//     "Pennsylvania",
//     "Illinois",
//     "Ohio",
//     "Georgia",
//     "North Carolina",
//     "Michigan",
//     "New Jersey",
//     "Virginia",
//     "Washington",
//     "Arizona",
//     "Massachusetts",
//     "Tennessee",
//     "Indiana",
//     "Missouri",
//     "Maryland",
//     "Wisconsin",
//   ],
//   UK: ["England", "Scotland", "Wales", "Northern Ireland"],
//   CA: [
//     "Ontario",
//     "Quebec",
//     "British Columbia",
//     "Alberta",
//     "Manitoba",
//     "Saskatchewan",
//     "Nova Scotia",
//     "New Brunswick",
//     "Newfoundland and Labrador",
//     "Prince Edward Island",
//     "Northwest Territories",
//     "Yukon",
//     "Nunavut",
//   ],
//   AU: [
//     "New South Wales",
//     "Victoria",
//     "Queensland",
//     "Western Australia",
//     "South Australia",
//     "Tasmania",
//     "Australian Capital Territory",
//     "Northern Territory",
//   ],
//   DE: [
//     "Bavaria",
//     "Baden-Württemberg",
//     "North Rhine-Westphalia",
//     "Hesse",
//     "Saxony",
//     "Lower Saxony",
//     "Rhineland-Palatinate",
//     "Berlin",
//     "Schleswig-Holstein",
//     "Brandenburg",
//     "Saxony-Anhalt",
//     "Thuringia",
//     "Hamburg",
//     "Mecklenburg-Vorpommern",
//     "Saarland",
//     "Bremen",
//   ],
//   FR: [
//     "Île-de-France",
//     "Auvergne-Rhône-Alpes",
//     "Nouvelle-Aquitaine",
//     "Occitanie",
//     "Hauts-de-France",
//     "Provence-Alpes-Côte d'Azur",
//     "Grand Est",
//     "Pays de la Loire",
//     "Brittany",
//     "Normandy",
//     "Burgundy-Franche-Comté",
//     "Centre-Val de Loire",
//     "Corsica",
//   ],
//   JP: [
//     "Tokyo",
//     "Osaka",
//     "Kanagawa",
//     "Aichi",
//     "Saitama",
//     "Chiba",
//     "Hyogo",
//     "Hokkaido",
//     "Fukuoka",
//     "Kyoto",
//     "Shizuoka",
//     "Hiroshima",
//     "Ibaraki",
//     "Miyagi",
//     "Niigata",
//   ],
//   CN: [
//     "Beijing",
//     "Shanghai",
//     "Guangdong",
//     "Zhejiang",
//     "Jiangsu",
//     "Shandong",
//     "Henan",
//     "Sichuan",
//     "Hubei",
//     "Hunan",
//     "Anhui",
//     "Fujian",
//     "Shaanxi",
//     "Liaoning",
//     "Yunnan",
//   ],
//   BR: [
//     "São Paulo",
//     "Rio de Janeiro",
//     "Minas Gerais",
//     "Bahia",
//     "Paraná",
//     "Rio Grande do Sul",
//     "Pernambuco",
//     "Ceará",
//     "Pará",
//     "Santa Catarina",
//     "Goiás",
//     "Maranhão",
//     "Amazonas",
//     "Espírito Santo",
//     "Paraíba",
//   ],
//   ZA: [
//     "Gauteng",
//     "KwaZulu-Natal",
//     "Western Cape",
//     "Eastern Cape",
//     "Limpopo",
//     "Mpumalanga",
//     "North West",
//     "Free State",
//     "Northern Cape",
//   ],
//   IT: [
//     "Lazio",
//     "Lombardy",
//     "Campania",
//     "Sicily",
//     "Veneto",
//     "Piedmont",
//     "Emilia-Romagna",
//     "Apulia",
//     "Tuscany",
//     "Calabria",
//     "Sardinia",
//     "Liguria",
//     "Marche",
//     "Abruzzo",
//     "Friuli-Venezia Giulia",
//   ],
//   ES: [
//     "Madrid",
//     "Catalonia",
//     "Andalusia",
//     "Valencia",
//     "Galicia",
//     "Castile and León",
//     "Basque Country",
//     "Canary Islands",
//     "Castilla-La Mancha",
//     "Murcia",
//     "Aragon",
//     "Extremadura",
//     "Balearic Islands",
//     "Asturias",
//     "Navarre",
//   ],
//   MX: [
//     "Mexico City",
//     "Jalisco",
//     "Nuevo León",
//     "Puebla",
//     "Guanajuato",
//     "Chiapas",
//     "Veracruz",
//     "State of Mexico",
//     "Michoacán",
//     "Oaxaca",
//     "Chihuahua",
//     "Guerrero",
//     "Tamaulipas",
//     "Baja California",
//     "Sinaloa",
//   ],
//   RU: [
//     "Moscow",
//     "Saint Petersburg",
//     "Moscow Oblast",
//     "Krasnodar Krai",
//     "Sverdlovsk Oblast",
//     "Rostov Oblast",
//     "Bashkortostan",
//     "Tatarstan",
//     "Chelyabinsk Oblast",
//     "Nizhny Novgorod Oblast",
//   ],
//   NL: [
//     "North Holland",
//     "South Holland",
//     "North Brabant",
//     "Gelderland",
//     "Utrecht",
//     "Overijssel",
//     "Limburg",
//     "Groningen",
//     "Friesland",
//     "Drenthe",
//     "Zeeland",
//     "Flevoland",
//   ],
//   AE: [
//     "Abu Dhabi",
//     "Dubai",
//     "Sharjah",
//     "Ajman",
//     "Ras Al Khaimah",
//     "Fujairah",
//     "Umm Al Quwain",
//   ],
//   SG: [
//     "Central Region",
//     "East Region",
//     "North Region",
//     "North-East Region",
//     "West Region",
//   ],
//   CH: [
//     "Zurich",
//     "Bern",
//     "Vaud",
//     "Geneva",
//     "Aargau",
//     "St. Gallen",
//     "Ticino",
//     "Lucerne",
//     "Valais",
//     "Fribourg",
//   ],
//   NZ: [
//     "Auckland",
//     "Wellington",
//     "Canterbury",
//     "Waikato",
//     "Bay of Plenty",
//     "Otago",
//     "Manawatū-Whanganui",
//     "Northland",
//     "Hawke's Bay",
//     "Taranaki",
//   ],
// };

// // Real Cities Data (mapped by state name)
// const citiesData = {
//   // India
//   Maharashtra: [
//     "Mumbai",
//     "Pune",
//     "Nagpur",
//     "Nashik",
//     "Aurangabad",
//     "Thane",
//     "Solapur",
//   ],
//   Karnataka: [
//     "Bangalore",
//     "Mysore",
//     "Mangalore",
//     "Hubli",
//     "Belgaum",
//     "Gulbarga",
//   ],
//   "Tamil Nadu": [
//     "Chennai",
//     "Coimbatore",
//     "Madurai",
//     "Tiruchirappalli",
//     "Salem",
//     "Tirunelveli",
//   ],
//   Delhi: ["New Delhi", "Old Delhi", "Dwarka", "Rohini", "Najafgarh"],
//   "Uttar Pradesh": [
//     "Lucknow",
//     "Kanpur",
//     "Agra",
//     "Varanasi",
//     "Meerut",
//     "Allahabad",
//     "Ghaziabad",
//   ],
//   Gujarat: [
//     "Ahmedabad",
//     "Surat",
//     "Vadodara",
//     "Rajkot",
//     "Bhavnagar",
//     "Jamnagar",
//   ],
//   "West Bengal": ["Kolkata", "Howrah", "Durgapur", "Asansol", "Siliguri"],
//   Rajasthan: ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Bikaner", "Ajmer"],

//   // United States
//   California: [
//     "Los Angeles",
//     "San Francisco",
//     "San Diego",
//     "Sacramento",
//     "San Jose",
//     "Fresno",
//   ],
//   Texas: [
//     "Houston",
//     "Dallas",
//     "Austin",
//     "San Antonio",
//     "Fort Worth",
//     "El Paso",
//   ],
//   Florida: ["Miami", "Orlando", "Tampa", "Jacksonville", "Fort Lauderdale"],
//   "New York": ["New York City", "Buffalo", "Rochester", "Albany", "Syracuse"],
//   Illinois: ["Chicago", "Aurora", "Naperville", "Joliet", "Rockford"],

//   // United Kingdom
//   England: [
//     "London",
//     "Manchester",
//     "Birmingham",
//     "Liverpool",
//     "Leeds",
//     "Newcastle",
//   ],
//   Scotland: ["Edinburgh", "Glasgow", "Aberdeen", "Dundee", "Inverness"],
//   Wales: ["Cardiff", "Swansea", "Newport", "Wrexham", "Barry"],
//   "Northern Ireland": ["Belfast", "Derry", "Lisburn", "Newry", "Armagh"],

//   // Canada
//   Ontario: [
//     "Toronto",
//     "Ottawa",
//     "Mississauga",
//     "Hamilton",
//     "Brampton",
//     "London",
//   ],
//   Quebec: ["Montreal", "Quebec City", "Laval", "Gatineau", "Longueuil"],
//   "British Columbia": [
//     "Vancouver",
//     "Victoria",
//     "Surrey",
//     "Burnaby",
//     "Richmond",
//   ],
//   Alberta: ["Calgary", "Edmonton", "Red Deer", "Lethbridge", "Medicine Hat"],

//   // Australia
//   "New South Wales": [
//     "Sydney",
//     "Newcastle",
//     "Wollongong",
//     "Central Coast",
//     "Maitland",
//   ],
//   Victoria: ["Melbourne", "Geelong", "Ballarat", "Bendigo", "Frankston"],
//   Queensland: ["Brisbane", "Gold Coast", "Townsville", "Cairns", "Toowoomba"],

//   // UAE
//   Dubai: ["Dubai City", "Deira", "Bur Dubai", "Jumeirah", "Al Barsha"],
//   "Abu Dhabi": ["Abu Dhabi City", "Al Ain", "Ruwais", "Khalifa City"],
//   Sharjah: ["Sharjah City", "Kalba", "Khorfakkan", "Dibba Al-Hisn"],

//   // Singapore
//   "Central Region": ["Singapore City", "Bishan", "Toa Payoh", "Queenstown"],
//   "East Region": ["Bedok", "Tampines", "Pasir Ris", "Changi"],
//   "North Region": ["Woodlands", "Yishun", "Sembawang", "Admiralty"],

//   // Default fallback for other states
//   default: ["Capital City", "Second City", "Third City"],
// };

// // ---------- OPTIMIZED SEEDER ----------
// async function seedMaster() {
//   try {
//     console.log("🌍 Starting optimized master seeding...");

//     // ----------------- SEED COUNTRIES -----------------
//     let countries = await Country.find({});
//     if (countries.length === 0) {
//       countries = await Country.insertMany(countryList);
//       console.log(`✓ Inserted ${countries.length} countries`);
//     } else {
//       console.log(`✓ Countries already exist (${countries.length})`);
//     }

//     // Map country code → country._id for fast lookup
//     const countryMap = {};
//     countries.forEach((c) => (countryMap[c.code] = c._id));

//     // ----------------- SEED STATES (BULK INSERT) -----------------
//     let existingStates = await State.countDocuments();
//     if (existingStates === 0) {
//       const stateBulk = [];

//       for (const country of countryList) {
//         const states = statesData[country.code] || [];

//         states.forEach((stateName) =>
//           stateBulk.push({
//             name: stateName,
//             country: countryMap[country.code],
//           })
//         );
//       }

//       const statesInserted = await State.insertMany(stateBulk);
//       console.log(`✓ Inserted ${statesInserted.length} states`);
//     } else {
//       console.log(`✓ States already exist (${existingStates})`);
//     }

//     // Fetch all states for city generation
//     const allStates = await State.find({});

//     // ----------------- SEED CITIES (BULK INSERT) -----------------
//     let existingCities = await City.countDocuments();
//     if (existingCities === 0) {
//       const cityBulk = [];

//       for (const state of allStates) {
//         // Get cities for this state, or use default
//         const cities = citiesData[state.name] || citiesData["default"];

//         cities.forEach((cityName) =>
//           cityBulk.push({
//             name: cityName,
//             state: state._id,
//           })
//         );
//       }

//       const citiesInserted = await City.insertMany(cityBulk);
//       console.log(`✓ Inserted ${citiesInserted.length} cities`);
//     } else {
//       console.log(`✓ Cities already exist (${existingCities})`);
//     }

//     console.log("🌱 Master seeding completed successfully with real data");
//   } catch (err) {
//     console.error("❌ Seed error:", err);
//   }
// }

// module.exports = { seedMaster };

const Country = require("../models/Country");
const State = require("../models/State");
const City = require("../models/City");

// Import JSON files
const countryList = require("./data/countries.json");
const statesData = require("./data/states.json");
const citiesData = require("./data/cities.json");

// ---------- OPTIMIZED SEEDER ----------
async function seedMaster() {
  try {
    console.log("🌍 Starting optimized master seeding...");

    // ----------------- SEED COUNTRIES -----------------
    let countries = await Country.find({});
    if (countries.length === 0) {
      countries = await Country.insertMany(countryList);
      console.log(`✓ Inserted ${countries.length} countries`);
    } else {
      console.log(`✓ Countries already exist (${countries.length})`);
    }

    // Map country code → country._id for fast lookup
    const countryMap = {};
    countries.forEach((c) => (countryMap[c.code] = c._id));

    // ----------------- SEED STATES (BULK INSERT) -----------------
    let existingStates = await State.countDocuments();
    if (existingStates === 0) {
      const stateBulk = [];

      for (const country of countryList) {
        const states = statesData[country.code] || [];

        states.forEach((stateName) =>
          stateBulk.push({
            name: stateName,
            country: countryMap[country.code],
          })
        );
      }

      const statesInserted = await State.insertMany(stateBulk);
      console.log(`✓ Inserted ${statesInserted.length} states`);
    } else {
      console.log(`✓ States already exist (${existingStates})`);
    }

    // Fetch all states for city generation
    const allStates = await State.find({});

    // ----------------- SEED CITIES (BULK INSERT) -----------------
    let existingCities = await City.countDocuments();
    if (existingCities === 0) {
      const cityBulk = [];

      for (const state of allStates) {
        // Get cities for this state, or use default
        const cities = citiesData[state.name] || citiesData["default"];

        cities.forEach((cityName) =>
          cityBulk.push({
            name: cityName,
            state: state._id,
          })
        );
      }

      const citiesInserted = await City.insertMany(cityBulk);
      console.log(`✓ Inserted ${citiesInserted.length} cities`);
    } else {
      console.log(`✓ Cities already exist (${existingCities})`);
    }

    console.log(
      "🌱 Master seeding completed successfully with real data from JSON"
    );
  } catch (err) {
    console.error("❌ Seed error:", err);
  }
}

module.exports = { seedMaster };
const AssetCategory = require("../models/Category");

const seedAssetCategories = async () => {
  const categories = [
    {
      name: "Real Estate",
      description: "Residential, Commercial, or Industrial Property",
      examples: ["Apartments", "Offices", "Warehouses"],
      icon: "real-estate.svg",
    },
    {
      name: "Renewable Energy",
      description: "Solar, Wind, or Hydro Energy Projects",
      examples: ["Solar Farms", "Wind Turbines"],
      icon: "renewable-energy.svg",
    },
    {
      name: "Commodities",
      description: "Precious Metals and Resources",
      examples: ["Gold", "Silver", "Rare Earth Metals"],
      icon: "commodities.svg",
    },
    {
      name: "Arts and Collectibles",
      description: "Fine Art, Antiques, and Collectibles",
      examples: ["Painting", "Sculpture", "Rare Items"],
      icon: "arts-and-collectibles.svg",
    },
    {
      name: "Luxury Goods",
      description: "High-Value Collectibles and Items",
      examples: ["Art", "Watches", "Jewelry"],
      icon: "luxury-goods.svg",
    },
    {
      name: "Supply Chain And Inventory",
      description: "Inventory and Supply Chain Assets",
      examples: ["Warehouse Stock", "Trading Goods"],
      icon: "supply-chain-and-inventory.svg",
    },
    {
      name: "Equipment & Machinery",
      description: "Industrial and Commercial Equipment",
      examples: ["Manufacturing Equipment", "Vehicles"],
      icon: "equipment-machinery.svg",
    },
    {
      name: "Debt Instruments",
      description: "Corporate and Government Bonds",
      examples: ["Corporate Bonds", "Treasury Bills"],
      icon: "equipment-machinery.svg",
    },
    {
      name: "Islamic Finance",
      description: "Shariah-Compliant Financial Products",
      examples: ["Sukuk", "Murabaha", "Ijara"],
      icon: "islamic-finance.svg",
    },
  ];

  for (const category of categories) {
    const exists = await AssetCategory.findOne({ name: category.name });
    if (!exists) {
      await AssetCategory.create(category);
    }
  }

  console.log("✅ Asset categories seeded successfully");
};

module.exports = { seedAssetCategories };

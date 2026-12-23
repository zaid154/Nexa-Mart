import Product from "../models/product.js";

const CATEGORY_ATTRIBUTES = {
  Smartphones: ["Storage", "RAM", "Color"],
  Laptops: ["Storage", "RAM", "Color"],
  Headphones: ["Color", "Connectivity"],
  Cameras: ["Color", "Sensor"],
  Accessories: ["Color", "Material"],
  default: ["Color", "Size"],
};

export const getCategoryAttributes = (category) =>
  CATEGORY_ATTRIBUTES[category] || CATEGORY_ATTRIBUTES.default;

const buildPrefix = (text) => {
  const cleaned = (text || "GEN").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
  return cleaned || "GEN";
};

// Generates SKU in format: CAT-BRD-00001-XYZ
export const generateSku = async ({ category, brand }) => {
  const categoryCode = buildPrefix(category);
  const brandCode = buildPrefix(brand);
  const count = await Product.countDocuments();
  const sequence = String(count + 1).padStart(5, "0");
  const randomSuffix = Math.random().toString(36).slice(2, 5).toUpperCase();

  return `${categoryCode}-${brandCode}-${sequence}-${randomSuffix}`;
};

const attributeCode = (value) => {
  const words = String(value).toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 4);

  const lead = words
    .slice(0, -1)
    .map((word) => (/^\d+$/.test(word) ? word : word[0]))
    .join("");

  return `${lead}${words[words.length - 1].slice(0, 3)}`;
};

export const generateVariantSku = (baseSku, attributes = {}) => {
  const parts = Object.values(attributes).filter(Boolean).map(attributeCode).filter(Boolean).join("-");
  return parts ? `${baseSku}-${parts}` : `${baseSku}-V`;
};

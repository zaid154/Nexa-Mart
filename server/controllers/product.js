import asyncHandler from "express-async-handler";
import Product from "../models/product.js";
import Review from "../models/review.js";
import { productToView } from "../utils/productView.js";
import { generateSku, getCategoryAttributes } from "../utils/sku.js";
import { logActivity } from "../utils/logger.js";
import { isCloudinaryEnabled, uploadImageBuffer } from "../config/cloudinary.js";

const ACTIVE_PRODUCTS_FILTER = { isDeleted: { $ne: true }, status: { $ne: "draft" } };

const SORT_OPTIONS = {
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  rating: { rating: -1 },
  newest: { createdAt: -1 },
  recommended: { rating: -1, createdAt: -1 },
};

const throwHttpError = (res, statusCode, message) => {
  res.status(statusCode);
  throw new Error(message);
};

// Uploads images to Cloudinary when configured, or stores small (<2MB) buffers in MongoDB.
const processUploadedFiles = async (files = []) => {
  const images = [];
  const useCloud = isCloudinaryEnabled();

  for (const file of files) {
    if (useCloud) {
      const uploaded = await uploadImageBuffer(file.buffer);
      images.push({ url: uploaded.secure_url, publicId: uploaded.public_id });
    } else {
      if (file.buffer.length > 2 * 1024 * 1024) {
        throw new Error("Image exceeds 2MB limit for database storage. Configure Cloudinary.");
      }
      images.push({ data: file.buffer, contentType: file.mimetype });
    }
  }
  return images;
};

const parseJsonField = (value, fallback) => {
  if (!value) return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

// Runs a paginated Product query (excluding heavy binary image buffers) and formats results for the frontend.
const listPaged = async (req, filter, sort, maxLimit, page, limit) => {
  const pageNumber = Math.max(1, Number(page));
  const perPage = Math.min(maxLimit, Number(limit));
  const skip = (pageNumber - 1) * perPage;

  const [products, total] = await Promise.all([
    Product.find(filter).select("-images.data").sort(sort).skip(skip).limit(perPage).lean(),
    Product.countDocuments(filter),
  ]);

  return {
    products: products.map((product) => productToView(req, product)),
    page: pageNumber,
    pages: Math.ceil(total / perPage),
    total,
  };
};

// Builds a MongoDB filter object from storefront search/filter query params.
const buildProductFilter = (query) => {
  const { keyword, search, category, brand, featured, minPrice, maxPrice, rating } = query;
  const filter = { ...ACTIVE_PRODUCTS_FILTER };

  const searchText = (keyword || search || "").trim();
  if (searchText) {
    filter.$or = [
      { name: { $regex: searchText, $options: "i" } },
      { description: { $regex: searchText, $options: "i" } },
      { brand: { $regex: searchText, $options: "i" } },
    ];
  }
  if (category && category !== "All") filter.category = category;
  if (brand && brand !== "All") filter.brand = brand;
  if (featured === "true") filter.isFeatured = true;
  if (minPrice || maxPrice) {
    filter.price = {};
    if (minPrice) filter.price.$gte = Number(minPrice);
    if (maxPrice) filter.price.$lte = Number(maxPrice);
  }
  if (rating) filter.rating = { $gte: Number(rating) };

  return filter;
};

// Lists storefront products with search, category/brand/price/rating filters, sorting, and pagination.
export const getProducts = asyncHandler(async (req, res) => {
  const { sort, page = 1, limit = 12 } = req.query;
  const filter = buildProductFilter(req.query);
  const sortOrder = SORT_OPTIONS[sort] || { createdAt: -1 };
  const result = await listPaged(req, filter, sortOrder, 50, page, limit);
  res.json(result);
});

// Returns curated homepage collections (featured, top-rated, and discounted deals).
export const getCollections = asyncHandler(async (req, res) => {
  const [featured, topRated, deals] = await Promise.all([
    Product.find({ ...ACTIVE_PRODUCTS_FILTER, isFeatured: true }).select("-images.data").limit(8).lean(),
    Product.find(ACTIVE_PRODUCTS_FILTER).select("-images.data").sort({ rating: -1 }).limit(8).lean(),
    Product.find({ ...ACTIVE_PRODUCTS_FILTER, mrp: { $gt: 0 } }).select("-images.data").limit(8).lean(),
  ]);

  res.json({
    featured: featured.map((product) => productToView(req, product)),
    topRated: topRated.map((product) => productToView(req, product)),
    deals: deals.map((product) => productToView(req, product)),
  });
});

// Lists all non-deleted products for the admin dashboard (including drafts).
export const getAdminProducts = asyncHandler(async (req, res) => {
  const { status, search, page = 1, limit = 50 } = req.query;
  const filter = { isDeleted: { $ne: true } };
  if (status) filter.status = status;
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { sku: { $regex: search, $options: "i" } },
      { brand: { $regex: search, $options: "i" } },
    ];
  }
  const result = await listPaged(req, filter, { createdAt: -1 }, 100, page, limit);
  res.json(result);
});

export const getCategoryAttributeTemplates = (req, res) =>
  res.json({ attributes: getCategoryAttributes(req.query.category || "default") });

// Returns distinct active categories and brands for sidebar filter dropdowns.
export const getFilters = asyncHandler(async (req, res) => {
  const [categories, brands] = await Promise.all([
    Product.distinct("category", ACTIVE_PRODUCTS_FILTER),
    Product.distinct("brand", ACTIVE_PRODUCTS_FILTER),
  ]);
  res.json({ categories: categories.filter(Boolean), brands: brands.filter(Boolean) });
});

// Returns a single product's details and its reviews (hides draft products from non-admins).
export const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
    .select("-images.data")
    .lean();

  if (!product || (req.user?.role !== "admin" && product.status === "draft")) {
    throwHttpError(res, 404, "Product not found");
  }

  const reviews = await Review.find({ product: product._id }).sort({ createdAt: -1 }).lean();
  res.json({ product: productToView(req, product), reviews });
});

// Serves a product image (redirects to Cloudinary URL or streams binary data from MongoDB).
export const getProductImage = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id).select("images");
  const image = product?.images.id(req.params.imageId);
  if (!image) throwHttpError(res, 404, "Image not found");

  if (image.url) return res.redirect(image.url);
  if (!image.data) throwHttpError(res, 404, "Image not found");

  res.set("Content-Type", image.contentType).set("Cache-Control", "public, max-age=86400").send(image.data);
});

// Creates a new product with auto-generated SKU and uploaded images.
export const createProduct = asyncHandler(async (req, res) => {
  const { name, brand, category, description, price, mrp, countInStock, isFeatured, status } = req.body;
  if (!name || !category || price == null) throwHttpError(res, 400, "Name, category and price are required");

  const stockCount = Number(countInStock) || 0;
  const product = await Product.create({
    name,
    brand,
    category,
    description,
    price: Number(price),
    mrp: mrp ? Number(mrp) : undefined,
    countInStock: stockCount,
    isFeatured: isFeatured === "true" || isFeatured === true,
    status: status || (stockCount > 0 ? "active" : "out_of_stock"),
    sku: await generateSku({ category, brand, name }),
    images: await processUploadedFiles(req.files),
    specs: parseJsonField(req.body.specs, {}),
    attributes: parseJsonField(req.body.attributes, {}),
  });

  logActivity(req, "product_created", { productId: product._id, name: product.name });
  res.status(201).json({ product: productToView(req, product) });
});

// Updates product fields and appends any newly uploaded images.
export const updateProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product || product.isDeleted) throwHttpError(res, 404, "Product not found");

  const { name, brand, category, description, price, mrp, countInStock, isFeatured, status } = req.body;
  if (name) product.name = name;
  if (brand !== undefined) product.brand = brand;
  if (category) product.category = category;
  if (description !== undefined) product.description = description;
  if (price != null) product.price = Number(price);
  if (mrp !== undefined) product.mrp = mrp ? Number(mrp) : undefined;
  if (countInStock != null) product.countInStock = Number(countInStock);
  if (isFeatured != null) product.isFeatured = isFeatured === "true" || isFeatured === true;
  if (status) product.status = status;
  if (req.body.specs) product.specs = parseJsonField(req.body.specs, product.specs);
  if (req.body.attributes) product.attributes = parseJsonField(req.body.attributes, product.attributes);
  if (req.files?.length) product.images = [...product.images, ...(await processUploadedFiles(req.files))];

  await product.save();
  logActivity(req, "product_updated", { productId: product._id });
  res.json({ product: productToView(req, product) });
});

// Soft-deletes a product so historical orders still keep their product references.
export const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product || product.isDeleted) throwHttpError(res, 404, "Product not found");

  product.isDeleted = true;
  product.status = "draft";
  product.isActive = false;
  await product.save();

  logActivity(req, "product_deleted", { productId: product._id });
  res.json({ message: "Product deleted successfully" });
});

import asyncHandler from "express-async-handler";
import Product from "../models/product.js";
import Review from "../models/review.js";
import { productToView } from "../utils/productView.js";
import { generateSku, getCategoryAttributes } from "../utils/sku.js";
import { logActivity } from "../utils/logger.js";
import { isCloudinaryEnabled, uploadImageBuffer } from "../config/cloudinary.js";

const processUploadedFiles = async (files = []) => {
  const images = [];
  const useCloud = isCloudinaryEnabled();
  for (const file of files) {
    if (useCloud) {
      const r = await uploadImageBuffer(file.buffer);
      images.push({ url: r.secure_url, publicId: r.public_id });
    } else {
      if (file.buffer.length > 2 * 1024 * 1024) throw new Error("Image exceeds 2MB limit for database storage. Configure Cloudinary.");
      images.push({ data: file.buffer, contentType: file.mimetype });
    }
  }
  return images;
};

const parseJson = (val, fallback) => {
  if (!val) return fallback;
  if (typeof val === "object") return val;
  try { return JSON.parse(val); } catch { return fallback; }
};

const ACTIVE = { isDeleted: { $ne: true }, status: { $ne: "draft" } };
const SORT_MAP = {
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  rating: { rating: -1 },
  newest: { createdAt: -1 },
  recommended: { rating: -1, createdAt: -1 },
};

const listPaged = async (req, filter, sort, maxLimit, page, limit) => {
  const pageNum = Math.max(1, Number(page));
  const perPage = Math.min(maxLimit, Number(limit));
  const [products, total] = await Promise.all([
    Product.find(filter).select("-images.data").sort(sort).skip((pageNum - 1) * perPage).limit(perPage).lean(),
    Product.countDocuments(filter),
  ]);
  return { products: products.map((p) => productToView(req, p)), page: pageNum, pages: Math.ceil(total / perPage), total };
};

export const getProducts = asyncHandler(async (req, res) => {
  const { keyword, search, category, brand, featured, minPrice, maxPrice, rating, sort, page = 1, limit = 12 } = req.query;
  const filter = { ...ACTIVE };
  const q = (keyword || search || "").trim();
  if (q) filter.$or = [{ name: { $regex: q, $options: "i" } }, { description: { $regex: q, $options: "i" } }, { brand: { $regex: q, $options: "i" } }];
  if (category && category !== "All") filter.category = category;
  if (brand && brand !== "All") filter.brand = brand;
  if (featured === "true") filter.isFeatured = true;
  if (minPrice || maxPrice) {
    filter.price = {};
    if (minPrice) filter.price.$gte = Number(minPrice);
    if (maxPrice) filter.price.$lte = Number(maxPrice);
  }
  if (rating) filter.rating = { $gte: Number(rating) };
  res.json(await listPaged(req, filter, SORT_MAP[sort] || { createdAt: -1 }, 50, page, limit));
});

export const getCollections = asyncHandler(async (req, res) => {
  const [featured, topRated, deals] = await Promise.all([
    Product.find({ ...ACTIVE, isFeatured: true }).select("-images.data").limit(8).lean(),
    Product.find(ACTIVE).select("-images.data").sort({ rating: -1 }).limit(8).lean(),
    Product.find({ ...ACTIVE, mrp: { $gt: 0 } }).select("-images.data").limit(8).lean(),
  ]);
  res.json({
    featured: featured.map((p) => productToView(req, p)),
    topRated: topRated.map((p) => productToView(req, p)),
    deals: deals.map((p) => productToView(req, p)),
  });
});

export const getAdminProducts = asyncHandler(async (req, res) => {
  const { status, search, page = 1, limit = 50 } = req.query;
  const filter = { isDeleted: { $ne: true } };
  if (status) filter.status = status;
  if (search) filter.$or = [{ name: { $regex: search, $options: "i" } }, { sku: { $regex: search, $options: "i" } }, { brand: { $regex: search, $options: "i" } }];
  res.json(await listPaged(req, filter, { createdAt: -1 }, 100, page, limit));
});

export const getCategoryAttributeTemplates = (req, res) =>
  res.json({ attributes: getCategoryAttributes(req.query.category || "default") });

export const getFilters = asyncHandler(async (req, res) => {
  const [categories, brands] = await Promise.all([
    Product.distinct("category", ACTIVE),
    Product.distinct("brand", ACTIVE),
  ]);
  res.json({ categories: categories.filter(Boolean), brands: brands.filter(Boolean) });
});

export const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).select("-images.data").lean();
  if (!product || (req.user?.role !== "admin" && product.status === "draft")) {
    res.status(404);
    throw new Error("Product not found");
  }
  const reviews = await Review.find({ product: product._id }).sort({ createdAt: -1 }).lean();
  res.json({ product: productToView(req, product), reviews });
});

export const getProductImage = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id).select("images");
  const image = product?.images.id(req.params.imageId);
  if (!image) { res.status(404); throw new Error("Image not found"); }
  if (image.url) return res.redirect(image.url);
  if (!image.data) { res.status(404); throw new Error("Image not found"); }
  res.set("Content-Type", image.contentType).set("Cache-Control", "public, max-age=86400").send(image.data);
});

export const createProduct = asyncHandler(async (req, res) => {
  const { name, brand, category, description, price, mrp, countInStock, isFeatured, status } = req.body;
  if (!name || !category || price == null) { res.status(400); throw new Error("Name, category and price are required"); }
  const product = await Product.create({
    name,
    brand,
    category,
    description,
    price: Number(price),
    mrp: mrp ? Number(mrp) : undefined,
    countInStock: Number(countInStock) || 0,
    isFeatured: isFeatured === "true" || isFeatured === true,
    status: status || (Number(countInStock) > 0 ? "active" : "out_of_stock"),
    sku: await generateSku({ category, brand, name }),
    images: await processUploadedFiles(req.files),
    specs: parseJson(req.body.specs, {}),
    attributes: parseJson(req.body.attributes, {}),
  });
  logActivity(req, "product_created", { productId: product._id, name: product.name });
  res.status(201).json({ product: productToView(req, product) });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product || product.isDeleted) { res.status(404); throw new Error("Product not found"); }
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
  if (req.body.specs) product.specs = parseJson(req.body.specs, product.specs);
  if (req.body.attributes) product.attributes = parseJson(req.body.attributes, product.attributes);
  if (req.files?.length) product.images = [...product.images, ...(await processUploadedFiles(req.files))];
  await product.save();
  logActivity(req, "product_updated", { productId: product._id });
  res.json({ product: productToView(req, product) });
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product || product.isDeleted) { res.status(404); throw new Error("Product not found"); }
  Object.assign(product, { isDeleted: true, status: "draft", isActive: false });
  await product.save();
  logActivity(req, "product_deleted", { productId: product._id });
  res.json({ message: "Product deleted successfully" });
});

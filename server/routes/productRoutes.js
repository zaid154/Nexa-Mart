import express from "express";
import {
  getProducts, getCollections, getAdminProducts, getCategoryAttributeTemplates,
  getFilters, getProductById, getProductImage, createProduct, updateProduct, deleteProduct
} from "../controllers/productController.js";
import { createReview, checkReviewEligibility } from "../controllers/reviewController.js";
import { protect, admin } from "../middleware/authMiddleware.js";
import { optionalAuth } from "../middleware/optionalAuthMiddleware.js";
import { upload } from "../middleware/uploadMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import {
  createProductSchema,
  updateProductSchema,
  productIdParamSchema,
  createReviewSchema,
} from "../validators/apiValidators.js";

const router = express.Router();

// Public catalog routes
router.get("/", getProducts);
router.get("/collections", getCollections);
router.get("/filters", getFilters);
router.get("/category-attributes", getCategoryAttributeTemplates);
router.get("/:id", optionalAuth, validate(productIdParamSchema), getProductById);
router.get("/:id/image/:imageId", validate(productIdParamSchema), getProductImage);
router.get("/:id/review-eligibility", protect, validate(productIdParamSchema), checkReviewEligibility);
router.post("/:id/reviews", protect, validate(productIdParamSchema), validate(createReviewSchema), createReview);

// Admin product management routes
router.get("/admin/list", protect, admin, getAdminProducts);
router.post("/", protect, admin, upload.array("images", 24), validate(createProductSchema), createProduct);
router.put("/:id", protect, admin, upload.array("images", 24), validate(updateProductSchema), updateProduct);
router.delete("/:id", protect, admin, validate(productIdParamSchema), deleteProduct);

export default router;

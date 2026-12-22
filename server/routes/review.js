import express from "express";
import { getProductReviews, createReview, deleteReview, checkReviewEligibility } from "../controllers/review.js";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { createReviewSchema, reviewIdParamSchema } from "../validators/api.js";

const router = express.Router();

router.get("/product/:productId", getProductReviews);
router.get("/product/:productId/eligibility", protect, checkReviewEligibility);
router.post("/product/:productId", protect, validate(createReviewSchema), createReview);
router.delete("/:id", protect, validate(reviewIdParamSchema), deleteReview);

export default router;

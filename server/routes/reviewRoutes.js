import express from "express";
import { getProductReviews, createReview, deleteReview, checkReviewEligibility } from "../controllers/reviewController.js";
import { protect } from "../middleware/authMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import { createReviewSchema, reviewIdParamSchema } from "../validators/apiValidators.js";

const router = express.Router();

router.get("/product/:productId", getProductReviews);
router.get("/product/:productId/eligibility", protect, checkReviewEligibility);
router.post("/product/:productId", protect, validate(createReviewSchema), createReview);
router.delete("/:id", protect, validate(reviewIdParamSchema), deleteReview);

export default router;

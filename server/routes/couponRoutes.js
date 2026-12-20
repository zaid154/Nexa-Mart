import express from "express";
import { previewCoupon, listCoupons, createCoupon, updateCoupon, deleteCoupon } from "../controllers/couponController.js";
import { protect, admin } from "../middleware/authMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import {
  validateCouponSchema,
  createCouponSchema,
  updateCouponSchema,
  couponIdParamSchema,
} from "../validators/apiValidators.js";

const router = express.Router();

router.post("/validate", protect, validate(validateCouponSchema), previewCoupon);
router.get("/", protect, admin, listCoupons);
router.post("/", protect, admin, validate(createCouponSchema), createCoupon);
router.put("/:id", protect, admin, validate(updateCouponSchema), updateCoupon);
router.delete("/:id", protect, admin, validate(couponIdParamSchema), deleteCoupon);

export default router;

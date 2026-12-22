import express from "express";
import { previewCoupon, listCoupons, createCoupon, updateCoupon, deleteCoupon } from "../controllers/coupon.js";
import { protect, admin } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  validateCouponSchema,
  createCouponSchema,
  updateCouponSchema,
  couponIdParamSchema,
} from "../validators/api.js";

const router = express.Router();

router.post("/validate", protect, validate(validateCouponSchema), previewCoupon);
router.get("/", protect, admin, listCoupons);
router.post("/", protect, admin, validate(createCouponSchema), createCoupon);
router.put("/:id", protect, admin, validate(updateCouponSchema), updateCoupon);
router.delete("/:id", protect, admin, validate(couponIdParamSchema), deleteCoupon);

export default router;

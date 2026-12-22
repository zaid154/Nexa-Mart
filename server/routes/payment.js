import express from "express";
import { createRazorpayOrder, verifyPayment } from "../controllers/payment.js";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  createRazorpayOrderSchema,
  verifyPaymentSchema,
} from "../validators/api.js";

const router = express.Router();

router.post("/razorpay/:orderId", protect, validate(createRazorpayOrderSchema), createRazorpayOrder);
router.post("/verify", protect, validate(verifyPaymentSchema), verifyPayment);

export default router;

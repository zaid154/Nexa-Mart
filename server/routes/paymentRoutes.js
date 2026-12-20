import express from "express";
import { createRazorpayOrder, verifyPayment, razorpayWebhook } from "../controllers/paymentController.js";
import { protect } from "../middleware/authMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import {
  createRazorpayOrderSchema,
  verifyPaymentSchema,
} from "../validators/apiValidators.js";

const router = express.Router();

router.post("/webhook", razorpayWebhook);
router.post("/razorpay/:orderId", protect, validate(createRazorpayOrderSchema), createRazorpayOrder);
router.post("/verify", protect, validate(verifyPaymentSchema), verifyPayment);

export default router;

import { z } from "zod";
import { ORDER_STATUSES, REFUND_STATUSES, isValidTrackingUrl } from "../services/order.js";
import { objectIdSchema } from "./order.js";

const idParam = (key = "id") => z.object({ params: z.object({ [key]: objectIdSchema }) });
const optNum = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().min(0).optional());
const optIntOrNull = z.preprocess(
  (v) => (v === undefined ? undefined : v === "" || v === null ? null : v),
  z.coerce.number().int().min(0).nullable().optional()
);
const optDate = z.preprocess(
  (v) => (v === "" || v == null ? undefined : v),
  z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Invalid date").optional()
);
const optBool = z.preprocess((v) => (v === "true" || v === true ? true : v === "false" || v === false ? false : undefined), z.boolean().optional());

// Cart
export const cartProductParamSchema = idParam("productId");
export const addToCartSchema = z.object({
  body: z.object({
    productId: objectIdSchema,
    quantity: z.coerce.number().int().min(1).max(50).default(1),
  }),
});
export const updateCartItemSchema = z.object({
  params: z.object({ productId: objectIdSchema }),
  body: z.object({ quantity: z.coerce.number().int().min(1).max(50) }),
});

// Coupons
export const couponIdParamSchema = idParam();
export const validateCouponSchema = z.object({
  body: z.object({ code: z.string().trim().min(1, "Coupon code is required").max(40) }),
});
const couponFields = {
  code: z.string().trim().min(2).max(40),
  description: z.string().trim().max(200).optional(),
  type: z.enum(["percent", "fixed"]).default("percent"),
  value: z.coerce.number().min(0),
  minOrderAmount: optNum,
  maxDiscount: optNum,
  usageLimit: optIntOrNull,
  perUserLimit: optIntOrNull,
  startsAt: optDate,
  expiresAt: optDate,
  isActive: z.boolean().optional(),
};
const validPercent = (d) => d.type !== "percent" || d.value === undefined || d.value <= 100;
export const createCouponSchema = z.object({
  body: z.object(couponFields).refine(validPercent, { message: "Percent discount cannot exceed 100", path: ["value"] }),
});
export const updateCouponSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({ ...couponFields, code: couponFields.code.optional(), type: z.enum(["percent", "fixed"]).optional(), value: optNum })
    .refine(validPercent, { message: "Percent discount cannot exceed 100", path: ["value"] }),
});

// Payments
export const createRazorpayOrderSchema = idParam("orderId");
export const verifyPaymentSchema = z.object({
  body: z.object({
    orderId: objectIdSchema,
    razorpayOrderId: z.string().trim().min(1).max(120),
    razorpayPaymentId: z.string().trim().min(1).max(120),
    razorpaySignature: z.string().trim().min(1).max(256),
  }),
});

// Reviews
export const reviewIdParamSchema = idParam();
export const createReviewSchema = z.object({
  body: z.object({
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional(),
  }),
});

// Products (multipart/form-data friendly)
export const productIdParamSchema = idParam();
const productFields = {
  name: z.string().trim().min(2).max(160),
  brand: z.string().trim().max(80).optional(),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().max(5000).optional(),
  price: z.coerce.number().min(0),
  mrp: optNum,
  countInStock: z.preprocess((v) => (v === "" || v == null ? 0 : v), z.coerce.number().int().min(0)),
  isFeatured: optBool,
  status: z.enum(["active", "draft", "out_of_stock"]).optional(),
  specs: z.union([z.string(), z.record(z.string(), z.any())]).optional(),
  attributes: z.union([z.string(), z.record(z.string(), z.any())]).optional(),
};
export const createProductSchema = z.object({ body: z.object(productFields) });
export const updateProductSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    ...productFields,
    name: productFields.name.optional(),
    category: productFields.category.optional(),
    price: optNum,
    countInStock: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().min(0).optional()),
  }),
});

// Admin
const shipment = z.object({
  courierName: z.string().trim().max(80).optional(),
  trackingNumber: z.string().trim().max(100).optional(),
  trackingUrl: z.string().trim().max(500).refine(isValidTrackingUrl, "Tracking URL must use http or https").optional(),
  estimatedDelivery: optDate,
});
export const updateOrderStatusSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({ status: z.enum(ORDER_STATUSES), note: z.string().trim().max(300).optional(), shipment: shipment.optional() }),
});
export const updateShipmentSchema = z.object({ params: z.object({ id: objectIdSchema }), body: shipment });
export const updatePaymentStatusSchema = z.object({ params: z.object({ id: objectIdSchema }), body: z.object({ isPaid: z.boolean() }) });
export const adminNoteBodySchema = z.object({ params: z.object({ id: objectIdSchema }), body: z.object({ adminNote: z.string().trim().max(500).optional() }) });
export const updateRefundSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    status: z.enum(REFUND_STATUSES).optional(),
    amount: optNum,
    reason: z.string().trim().max(300).optional(),
    transactionId: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(500).optional(),
  }),
});
export const razorpayRefundSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({
    amount: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().positive().optional()),
    reason: z.string().trim().max(300).optional(),
  }),
});
export const addOrderNoteSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object({ note: z.string().trim().min(1, "Note is required").max(500) }),
});
export const bulkUpdateOrdersSchema = z.object({
  body: z.object({ ids: z.array(objectIdSchema).min(1).max(100), action: z.object({ status: z.enum(ORDER_STATUSES) }) }),
});
export const updateUserRoleSchema = z.object({ params: z.object({ id: objectIdSchema }), body: z.object({ role: z.enum(["user", "admin"]) }) });
export const updateUserStatusSchema = z.object({ params: z.object({ id: objectIdSchema }), body: z.object({ status: z.enum(["active", "suspended"]) }) });

import { z } from "zod";
import { ORDER_STATUSES, REFUND_STATUSES, isValidTrackingUrl } from "../services/order.js";
import { objectIdSchema } from "./order.js";

const emptyToUndefined = (schema) =>
  z.preprocess((value) => (value === "" || value == null ? undefined : value), schema);

const requireIdParam = (paramName = "id") =>
  z.object({ params: z.object({ [paramName]: objectIdSchema }) });

const requireIdAndBody = (bodyShape) =>
  z.object({ params: z.object({ id: objectIdSchema }), body: z.object(bodyShape) });

const optionalString = (maxLength) => z.string().trim().max(maxLength).optional();
const requiredString = (minLength, maxLength) => z.string().trim().min(minLength).max(maxLength);
const optionalNumber = emptyToUndefined(z.coerce.number().min(0).optional());

const optionalLimitOrNull = z.preprocess(
  (value) => (value === "" || value === null ? null : value),
  z.coerce.number().int().min(0).nullable().optional()
);

const optionalDate = emptyToUndefined(
  z.string().refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date").optional()
);

const optionalBoolean = z.preprocess((value) => {
  if (value === "true" || value === true) return true;
  if (value === "false" || value === false) return false;
  return undefined;
}, z.boolean().optional());

// Cart
export const cartProductParamSchema = requireIdParam("productId");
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
export const couponIdParamSchema = requireIdParam();
export const validateCouponSchema = z.object({
  body: z.object({ code: z.string().trim().min(1, "Coupon code is required").max(40) }),
});

const couponFields = {
  code: requiredString(2, 40),
  description: optionalString(200),
  type: z.enum(["percent", "fixed"]).default("percent"),
  value: z.coerce.number().min(0),
  minOrderAmount: optionalNumber,
  maxDiscount: optionalNumber,
  usageLimit: optionalLimitOrNull,
  perUserLimit: optionalLimitOrNull,
  startsAt: optionalDate,
  expiresAt: optionalDate,
  isActive: z.boolean().optional(),
};

const isValidPercentDiscount = (data) =>
  data.type !== "percent" || data.value === undefined || data.value <= 100;

export const createCouponSchema = z.object({
  body: z
    .object(couponFields)
    .refine(isValidPercentDiscount, { message: "Percent discount cannot exceed 100", path: ["value"] }),
});

export const updateCouponSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      ...couponFields,
      code: couponFields.code.optional(),
      type: z.enum(["percent", "fixed"]).optional(),
      value: optionalNumber,
    })
    .refine(isValidPercentDiscount, { message: "Percent discount cannot exceed 100", path: ["value"] }),
});

// Payments
export const createRazorpayOrderSchema = requireIdParam("orderId");
export const verifyPaymentSchema = z.object({
  body: z.object({
    orderId: objectIdSchema,
    razorpayOrderId: requiredString(1, 120),
    razorpayPaymentId: requiredString(1, 120),
    razorpaySignature: requiredString(1, 256),
  }),
});

// Reviews
export const reviewIdParamSchema = requireIdParam();
export const createReviewSchema = z.object({
  body: z.object({
    rating: z.coerce.number().int().min(1).max(5),
    comment: optionalString(1000),
  }),
});

// Products
export const productIdParamSchema = requireIdParam();
const productFields = {
  name: requiredString(2, 160),
  brand: optionalString(80),
  category: requiredString(2, 80),
  description: optionalString(5000),
  price: z.coerce.number().min(0),
  mrp: optionalNumber,
  countInStock: z.preprocess((value) => (value === "" || value == null ? 0 : value), z.coerce.number().int().min(0)),
  isFeatured: optionalBoolean,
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
    price: optionalNumber,
    countInStock: emptyToUndefined(z.coerce.number().int().min(0).optional()),
  }),
});

// Admin
const shipmentFields = {
  courierName: optionalString(80),
  trackingNumber: optionalString(100),
  trackingUrl: z.string().trim().max(500).refine(isValidTrackingUrl, "Tracking URL must use http or https").optional(),
  estimatedDelivery: optionalDate,
};

export const updateOrderStatusSchema = requireIdAndBody({
  status: z.enum(ORDER_STATUSES),
  note: optionalString(300),
  shipment: z.object(shipmentFields).optional(),
});
export const updateShipmentSchema = requireIdAndBody(shipmentFields);
export const updatePaymentStatusSchema = requireIdAndBody({ isPaid: z.boolean() });
export const adminNoteBodySchema = requireIdAndBody({ adminNote: optionalString(500) });

export const updateRefundSchema = requireIdAndBody({
  status: z.enum(REFUND_STATUSES).optional(),
  amount: optionalNumber,
  reason: optionalString(300),
  transactionId: optionalString(120),
  notes: optionalString(500),
});

export const razorpayRefundSchema = requireIdAndBody({
  amount: emptyToUndefined(z.coerce.number().positive().optional()),
  reason: optionalString(300),
});

export const addOrderNoteSchema = requireIdAndBody({
  note: z.string().trim().min(1, "Note is required").max(500),
});

export const bulkUpdateOrdersSchema = z.object({
  body: z.object({
    ids: z.array(objectIdSchema).min(1).max(100),
    action: z.object({ status: z.enum(ORDER_STATUSES) }),
  }),
});

export const updateUserRoleSchema = requireIdAndBody({ role: z.enum(["user", "admin"]) });
export const updateUserStatusSchema = requireIdAndBody({ status: z.enum(["active", "suspended"]) });

import { z } from "zod";

const PHONE_PATTERN = /^[6-9]\d{9}$/; // 10-digit Indian mobile starting with 6-9
const PINCODE_PATTERN = /^[1-9]\d{5}$/; // 6-digit Indian PIN starting with 1-9

const requiredText = (min, max, label) =>
  z.string().trim().min(min, `${label} is required`).max(max, `${label} must be ${max} characters or less`);

const optionalText = (max, label) =>
  z.string().trim().max(max, `${label} must be ${max} characters or less`).optional();

export const addressSchema = z.object({
  _id: z.string().optional(),
  label: optionalText(30, "Label"),
  fullName: requiredText(2, 60, "Full name"),
  phone: z.string().trim().regex(PHONE_PATTERN, "Mobile number must be 10 digits and start with 6-9"),
  line1: requiredText(5, 120, "Address"),
  line2: optionalText(120, "Landmark"),
  city: requiredText(2, 60, "City"),
  state: requiredText(2, 60, "State"),
  postalCode: z.string().trim().regex(PINCODE_PATTERN, "Pincode must be 6 digits and cannot start with 0"),
  country: requiredText(2, 60, "Country").default("India"),
  isDefault: z.boolean().optional(),
});

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID format");

export const orderIdParamSchema = z.object({
  params: z.object({ id: objectIdSchema }),
});

export const createOrderSchema = z.object({
  body: z.object({
    shippingAddress: addressSchema,
    couponCode: optionalText(40, "Coupon code"),
    paymentMethod: z.enum(["razorpay", "cod"], { message: "Choose a valid payment method" }).default("razorpay"),
    idempotencyKey: optionalText(100, "Idempotency key"),
  }),
});

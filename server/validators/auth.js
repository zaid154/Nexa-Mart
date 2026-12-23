import { z } from "zod";
import { addressSchema } from "./order.js";

const bodySchema = (shape) => z.object({ body: z.object(shape) });
const email = z.string().email("Invalid email");
const password = z.string().min(6, "Password must be at least 6 characters");

export const registerSchema = bodySchema({
  name: z.string().min(2),
  email,
  password,
});

export const loginSchema = bodySchema({
  email,
  password: z.string().min(1),
});

export const verifyOtpSchema = bodySchema({
  email,
  code: z.string().length(6, "OTP must be 6 digits"),
});

export const resendOtpSchema = bodySchema({
  email,
  purpose: z.enum(["verify", "reset"]).default("verify"),
});

export const forgotPasswordSchema = bodySchema({ email });

export const resetPasswordSchema = bodySchema({
  email,
  code: z.string().min(4),
  password,
});

export const updateProfileSchema = bodySchema({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60).optional(),
  password: z.string().optional(),
  address: addressSchema.optional(),
  addresses: z.array(addressSchema).max(10, "You can save up to 10 addresses").optional(),
});

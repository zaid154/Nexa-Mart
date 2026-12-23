import Razorpay from "razorpay";
import Settings from "../models/settings.js";

export const isValidRazorpayKeyId = (value) => /^rzp_(test|live)_[A-Za-z0-9]+$/.test(String(value || "").trim());

// Uses Razorpay keys from Admin Settings if valid, otherwise falls back to .env.
export const getRazorpayKeys = async () => {
  const settings = await Settings.getSingleton();
  const savedId = String(settings.api?.razorpayKeyId || "").trim();
  const savedSecret = String(settings.api?.razorpayKeySecret || "").trim();

  if (isValidRazorpayKeyId(savedId) && savedSecret.length > 0) {
    return { keyId: savedId, keySecret: savedSecret };
  }

  if (savedId) {
    console.warn(`[razorpay] Ignoring invalid saved key "${savedId.slice(0, 6)}…". Using .env keys.`);
  }

  return {
    keyId: process.env.RAZORPAY_KEY_ID || "",
    keySecret: process.env.RAZORPAY_KEY_SECRET || "",
  };
};

export const getRazorpayWebhookSecret = async () => {
  const settings = await Settings.getSingleton();
  return settings.api?.razorpayWebhookSecret || process.env.RAZORPAY_WEBHOOK_SECRET || "";
};

export const getRazorpay = async () => {
  const { keyId, keySecret } = await getRazorpayKeys();
  if (!keyId || !keySecret) {
    throw new Error("Razorpay keys missing. Set them in Admin → Settings → API, or in .env");
  }
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
};

export const createRefund = async (paymentId, amountPaise, notes = {}) => {
  const razorpay = await getRazorpay();
  return razorpay.payments.refund(paymentId, { amount: amountPaise, speed: "normal", notes });
};

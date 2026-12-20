// Helper functions for validating and applying discount coupons.
// These are used both by the checkout preview endpoint and by order creation,
// so the rules live in one place and stay consistent.

import Coupon from "../models/couponModel.js";

// Make a typed coupon code consistent (trimmed + uppercase).
export const normalizeCode = (code) => (code || "").trim().toUpperCase();

// Throw a clear, user-friendly error. The controller that calls validateCoupon
// is responsible for setting res.status(400) before re-throwing.
const fail = (message) => {
  throw new Error(message);
};

// Validate a coupon for a given cart subtotal and user.
// Returns { coupon, discount } where discount is a whole-rupee amount.
// Throws an Error with a clear message if the coupon cannot be used.
export const validateCoupon = async ({ code, itemsPrice, userId }) => {
  const normalized = normalizeCode(code);
  if (!normalized) {
    fail("No coupon code provided");
  }

  const coupon = await Coupon.findOne({ code: normalized });
  if (!coupon || !coupon.isActive) {
    fail("Invalid or inactive coupon code");
  }

  const now = new Date();
  if (coupon.startsAt && coupon.startsAt > now) {
    fail("This coupon is not active yet");
  }
  if (coupon.expiresAt && coupon.expiresAt < now) {
    fail("This coupon has expired");
  }

  // The cart must meet the minimum order amount.
  if (itemsPrice < coupon.minOrderAmount) {
    fail(`Add ₹${coupon.minOrderAmount - itemsPrice} more to use this coupon`);
  }

  // The overall usage limit (across all users).
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
    fail("This coupon has reached its usage limit");
  }

  // The per-user usage limit.
  if (userId && coupon.perUserLimit != null) {
    const entry = coupon.usedBy.find((u) => u.user.toString() === userId.toString());
    if (entry && entry.count >= coupon.perUserLimit) {
      fail("You have already used this coupon");
    }
  }

  // Work out the discount amount.
  let discount;
  if (coupon.type === "percent") {
    discount = Math.round((itemsPrice * coupon.value) / 100);
    // Apply the maximum discount cap if one is set.
    if (coupon.maxDiscount && discount > coupon.maxDiscount) {
      discount = coupon.maxDiscount;
    }
  } else {
    // A fixed discount can never be more than the cart subtotal.
    discount = Math.min(coupon.value, itemsPrice);
  }

  return { coupon, discount };
};

// Atomic conditional increment so concurrent orders cannot exceed coupon limits.
export const recordCouponUse = async (coupon, userId) => {
  if (coupon.perUserLimit != null && coupon.perUserLimit < 1) {
    fail("You have already used this coupon");
  }

  const withinGlobal = coupon.usageLimit != null ? { $expr: { $lt: ["$usedCount", "$usageLimit"] } } : {};
  const userCap = coupon.perUserLimit != null ? { count: { $lt: coupon.perUserLimit } } : {};

  const updated =
    (await Coupon.findOneAndUpdate(
      { _id: coupon._id, isActive: true, ...withinGlobal, usedBy: { $elemMatch: { user: userId, ...userCap } } },
      { $inc: { usedCount: 1, "usedBy.$[u].count": 1 } },
      { new: true, arrayFilters: [{ "u.user": userId }] }
    )) ||
    (await Coupon.findOneAndUpdate(
      { _id: coupon._id, isActive: true, ...withinGlobal, "usedBy.user": { $ne: userId } },
      { $inc: { usedCount: 1 }, $push: { usedBy: { user: userId, count: 1 } } },
      { new: true }
    ));

  if (!updated) fail("Coupon usage limit reached");
  return updated;
};

export const releaseCouponUse = async (code, userId) => {
  const normalized = normalizeCode(code);
  if (!normalized) return;

  const updated = await Coupon.findOneAndUpdate(
    { code: normalized, usedCount: { $gt: 0 }, usedBy: { $elemMatch: { user: userId, count: { $gt: 0 } } } },
    { $inc: { usedCount: -1, "usedBy.$[u].count": -1 } },
    { new: true, arrayFilters: [{ "u.user": userId }] }
  );
  if (!updated) {
    await Coupon.updateOne({ code: normalized, usedCount: { $gt: 0 }, "usedBy.user": { $ne: userId } }, { $inc: { usedCount: -1 } });
  }
};

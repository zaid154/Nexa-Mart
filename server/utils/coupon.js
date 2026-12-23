import Coupon from "../models/coupon.js";

export const normalizeCode = (code) => (code || "").trim().toUpperCase();

export const validateCoupon = async ({ code, itemsPrice, userId }) => {
  const normalized = normalizeCode(code);
  if (!normalized) throw new Error("No coupon code provided");

  const coupon = await Coupon.findOne({ code: normalized });
  if (!coupon || !coupon.isActive) throw new Error("Invalid or inactive coupon code");

  const now = new Date();
  if (coupon.startsAt && coupon.startsAt > now) throw new Error("This coupon is not active yet");
  if (coupon.expiresAt && coupon.expiresAt < now) throw new Error("This coupon has expired");

  if (itemsPrice < coupon.minOrderAmount) {
    throw new Error(`Add ₹${coupon.minOrderAmount - itemsPrice} more to use this coupon`);
  }
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
    throw new Error("This coupon has reached its usage limit");
  }

  if (userId && coupon.perUserLimit != null) {
    const userEntry = coupon.usedBy.find((entry) => entry.user.toString() === userId.toString());
    if (userEntry && userEntry.count >= coupon.perUserLimit) {
      throw new Error("You have already used this coupon");
    }
  }

  let discount;
  if (coupon.type === "percent") {
    discount = Math.round((itemsPrice * coupon.value) / 100);
    if (coupon.maxDiscount && discount > coupon.maxDiscount) discount = coupon.maxDiscount;
  } else {
    discount = Math.min(coupon.value, itemsPrice);
  }

  return { coupon, discount };
};

// Atomically increments global and per-user coupon usage so concurrent orders cannot exceed limits.
export const recordCouponUse = async (coupon, userId) => {
  if (coupon.perUserLimit != null && coupon.perUserLimit < 1) {
    throw new Error("You have already used this coupon");
  }

  const withinGlobalLimit = coupon.usageLimit != null ? { $expr: { $lt: ["$usedCount", "$usageLimit"] } } : {};
  const withinUserLimit = coupon.perUserLimit != null ? { count: { $lt: coupon.perUserLimit } } : {};

  const updated =
    (await Coupon.findOneAndUpdate(
      { _id: coupon._id, isActive: true, ...withinGlobalLimit, usedBy: { $elemMatch: { user: userId, ...withinUserLimit } } },
      { $inc: { usedCount: 1, "usedBy.$[u].count": 1 } },
      { new: true, arrayFilters: [{ "u.user": userId }] }
    )) ||
    (await Coupon.findOneAndUpdate(
      { _id: coupon._id, isActive: true, ...withinGlobalLimit, "usedBy.user": { $ne: userId } },
      { $inc: { usedCount: 1 }, $push: { usedBy: { user: userId, count: 1 } } },
      { new: true }
    ));

  if (!updated) throw new Error("Coupon usage limit reached");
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

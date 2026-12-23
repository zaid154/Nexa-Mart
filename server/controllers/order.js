import asyncHandler from "express-async-handler";
import Order from "../models/order.js";
import User from "../models/user.js";
import Settings from "../models/settings.js";
import { validateCoupon, recordCouponUse, releaseCouponUse } from "../utils/coupon.js";
import { adjustStock, canCancel } from "../services/order.js";
import { throwHttpError, getDirectProductImage, orderToView } from "../utils/orderView.js";

const getPricing = async () => {
  const settings = await Settings.getSingleton();
  const commerce = settings.commerce || {};
  return {
    shippingFee: commerce.shippingFee ?? 99,
    freeShippingThreshold: commerce.freeShippingThreshold ?? 5000,
    codEnabled: commerce.codEnabled !== false,
    onlinePaymentEnabled: commerce.onlinePaymentEnabled !== false,
  };
};

const loadOwnedOrder = async (req, res, lean = false) => {
  const query = Order.findById(req.params.id);
  if (lean) query.populate("items.product", "name images price").lean();

  const order = await query;
  if (!order) throwHttpError(res, 404, "Order not found");

  const isOwner = String(order.user) === String(req.user._id);
  if (!isOwner && req.user.role !== "admin") throwHttpError(res, 403, "Access denied");
  return order;
};

const buildOrderItems = (cartItems, res) => {
  let subtotal = 0;
  const items = cartItems.map(({ product, quantity }) => {
    if ((product.countInStock || 0) < quantity) {
      throwHttpError(res, 400, `Insufficient stock for "${product.name}"`);
    }
    const price = product.price || 0;
    subtotal += price * quantity;
    return {
      product: product._id,
      image: getDirectProductImage(product),
      name: product.name,
      price,
      quantity,
    };
  });
  return { items, subtotal };
};

const applyOrderCoupon = async (couponCode, subtotal, userId, res) => {
  if (!couponCode) return { discount: 0, appliedCoupon: null };
  try {
    const { discount, coupon } = await validateCoupon({ code: couponCode, itemsPrice: subtotal, userId });
    return { discount, appliedCoupon: coupon };
  } catch (err) {
    res.status(400);
    throw err;
  }
};

const saveOrderWithRollback = async ({ order, appliedCoupon, userId, idempotencyKey, res }) => {
  let couponUsed = false;
  try {
    if (appliedCoupon) {
      await recordCouponUse(appliedCoupon, userId);
      couponUsed = true;
    }
    await order.save();
    return order;
  } catch (err) {
    await adjustStock(order, "restore");
    if (couponUsed && appliedCoupon) await releaseCouponUse(appliedCoupon.code, userId);

    if (err?.code === 11000 && idempotencyKey) {
      const existing = await Order.findOne({ user: userId, idempotencyKey });
      if (existing) return existing;
    }
    if (!err.statusCode && /coupon/i.test(err.message || "")) res.status(400);
    throw err;
  }
};

// Create order with server-side pricing, coupon check, idempotency, and atomic stock deduction
export const createOrder = asyncHandler(async (req, res) => {
  const { shippingAddress, couponCode, paymentMethod = "razorpay", idempotencyKey } = req.body;
  const pricing = await getPricing();

  const isPaymentAllowed =
    (paymentMethod === "razorpay" && pricing.onlinePaymentEnabled) ||
    (paymentMethod === "cod" && pricing.codEnabled);
  if (!isPaymentAllowed) throwHttpError(res, 400, "Selected payment method is currently disabled");

  if (idempotencyKey) {
    const existing = await Order.findOne({ user: req.user._id, idempotencyKey });
    if (existing) return res.status(200).json({ order: orderToView(req, existing) });
  }

  const user = await User.findById(req.user._id).populate("cart.product");
  const cartItems = (user.cart || []).filter((item) => item.product && !item.product.isDeleted);
  if (!cartItems.length) throwHttpError(res, 400, "Your cart is empty");

  const { items, subtotal } = buildOrderItems(cartItems, res);
  const { discount, appliedCoupon } = await applyOrderCoupon(couponCode, subtotal, req.user._id, res);

  const discountedTotal = Math.max(0, subtotal - discount);
  const shippingPrice = discountedTotal >= pricing.freeShippingThreshold ? 0 : pricing.shippingFee;
  const totalPrice = discountedTotal + shippingPrice;
  const initialStatus = paymentMethod === "cod" ? "confirmed" : "pending";

  const order = new Order({
    user: req.user._id,
    items,
    shippingAddress,
    paymentMethod,
    isPaid: false,
    status: initialStatus,
    itemsPrice: subtotal,
    discountPrice: discount,
    shippingPrice,
    taxPrice: 0,
    couponCode: appliedCoupon?.code || "",
    totalPrice,
    idempotencyKey: idempotencyKey || undefined,
    trackingHistory: [{ status: initialStatus, note: "Order placed" }],
  });

  try {
    await adjustStock(order, "reduce");
  } catch (err) {
    res.status(err.statusCode || 400);
    throw err;
  }

  const savedOrder = await saveOrderWithRollback({ order, appliedCoupon, userId: req.user._id, idempotencyKey, res });
  if (savedOrder._id.equals(order._id)) {
    user.cart = [];
    await user.save();
    return res.status(201).json({ order: orderToView(req, savedOrder) });
  }
  res.status(200).json({ order: orderToView(req, savedOrder) });
});

export const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.user._id })
    .populate("items.product", "name images price")
    .sort({ createdAt: -1 })
    .lean();
  res.json({ orders: orders.map((order) => orderToView(req, order)) });
});

export const getOrderById = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res, true);
  res.json({ order: orderToView(req, order) });
});

export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res);
  if (!canCancel(order.status)) throwHttpError(res, 400, `Cannot cancel order in "${order.status}" status`);

  await adjustStock(order, "restore");
  if (order.couponCode) await releaseCouponUse(order.couponCode, order.user);

  order.status = "cancelled";
  order.trackingHistory.push({ status: "cancelled", note: "Cancelled by user" });
  await order.save();
  res.json({ order: orderToView(req, order) });
});

let shiprocketTokenCache = { value: "", expiresAt: 0 };

const getShiprocketToken = async () => {
  if (shiprocketTokenCache.value && Date.now() < shiprocketTokenCache.expiresAt) {
    return shiprocketTokenCache.value;
  }
  const email = process.env.SHIPROCKET_EMAIL?.trim();
  const password = process.env.SHIPROCKET_PASSWORD?.trim();
  if (!email || !password) return null;

  const response = await fetch("https://apiv2.shiprocket.in/v1/external/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error("Shiprocket authentication failed");

  const { token } = await response.json();
  if (!token) throw new Error("Shiprocket token missing");

  shiprocketTokenCache = { value: token, expiresAt: Date.now() + 9 * 24 * 60 * 60 * 1000 };
  return token;
};

export const trackOrder = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res, true);
  const shipment = order.shipment || null;
  const awbNumber = shipment?.trackingNumber?.trim();
  if (!awbNumber) return res.json({ live: false, reason: "No AWB number assigned yet", shipment, events: [] });

  const token = await getShiprocketToken();
  if (!token) return res.json({ live: false, reason: "Live carrier API is not configured", shipment, events: [] });

  const response = await fetch(`https://apiv2.shiprocket.in/v1/external/courier/track/awb/${encodeURIComponent(awbNumber)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throwHttpError(res, 502, "Failed to fetch live courier tracking");

  const data = await response.json();
  const trackingData = data?.tracking_data || {};
  const events = (trackingData.shipment_track_activities || []).map((activity) => ({
    status: activity.activity || activity["sr-status-label"] || "Update",
    location: activity.location || "",
    date: activity.date || "",
  }));

  res.json({
    live: true,
    shipment,
    carrierStatus: trackingData.shipment_track?.[0]?.current_status || "",
    events,
  });
});

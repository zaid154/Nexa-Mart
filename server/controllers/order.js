import asyncHandler from "express-async-handler";
import Order from "../models/order.js";
import User from "../models/user.js";
import Settings from "../models/settings.js";
import { logActivity } from "../utils/logger.js";
import { validateCoupon, recordCouponUse, releaseCouponUse } from "../utils/coupon.js";
import { adjustStock, buildReturnImageUrls, canCancel, canReturn, RETURN_REASONS } from "../services/order.js";
import { buildImageUrls } from "../utils/productView.js";

const throwHttpError = (res, statusCode, message) => {
  res.status(statusCode);
  throw new Error(message);
};

const getDirectProductImage = (product) => {
  const firstImage = product?.images?.[0];
  if (!firstImage) return product?.image || "";
  if (typeof firstImage === "string") return firstImage;
  return firstImage.url || product?.image || "";
};

// Reads shipping fee and payment toggles from the singleton Settings document.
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

// Normalizes an Order document into the frontend API shape (item image URLs and price aliases).
const orderToView = (req, order) => {
  const rawOrder = order.toObject ? order.toObject() : order;
  const items = (rawOrder.items || []).map((item) => {
    const populatedProduct =
      item.product && typeof item.product === "object" && item.product._id ? item.product : null;
    const productId = populatedProduct ? populatedProduct._id : item.product;
    const resolvedImage =
      item.image ||
      (populatedProduct && buildImageUrls(req, populatedProduct)[0]) ||
      getDirectProductImage(populatedProduct) ||
      null;

    return { ...item, product: productId, productId, image: resolvedImage };
  });

  const totalPrice = rawOrder.totalPrice ?? rawOrder.totalAmount ?? 0;
  const itemsPrice = rawOrder.itemsPrice ?? rawOrder.subtotal ?? 0;
  const shippingPrice = rawOrder.shippingPrice ?? rawOrder.shippingFee ?? 0;
  const discountPrice = rawOrder.discountPrice ?? rawOrder.discount ?? 0;

  return {
    ...rawOrder,
    items,
    returnInfo: rawOrder.returnInfo
      ? { ...rawOrder.returnInfo, imageUrls: buildReturnImageUrls(req, order) }
      : rawOrder.returnInfo,
    totalPrice,
    totalAmount: totalPrice,
    itemsPrice,
    subtotal: itemsPrice,
    shippingPrice,
    shippingFee: shippingPrice,
    discountPrice,
    discount: discountPrice,
  };
};

// Loads an order by :id and verifies that the caller owns it (or is an admin).
const loadOwnedOrder = async (req, res, lean = false) => {
  const query = Order.findById(req.params.id);
  if (lean) query.populate("items.product", "name images price").lean();

  const order = await query;
  if (!order) throwHttpError(res, 404, "Order not found");

  const isOwner = String(order.user) === String(req.user._id);
  if (!isOwner && req.user.role !== "admin") {
    throwHttpError(res, 403, "Access denied");
  }

  return order;
};

// Validates cart item stock and builds normalized order line items + subtotal.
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

// Validates an optional coupon code against subtotal and user eligibility.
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

// Saves the order and records coupon usage; rolls back stock and coupon if saving fails.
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

// Creates a new order from the user's cart with idempotency, server-side pricing, and atomic stock deduction.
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

  const savedOrder = await saveOrderWithRollback({
    order,
    appliedCoupon,
    userId: req.user._id,
    idempotencyKey,
    res,
  });

  if (savedOrder._id.equals(order._id)) {
    user.cart = [];
    await user.save();
    logActivity(req, "order_created", { orderId: savedOrder._id, totalPrice, paymentMethod });
    return res.status(201).json({ order: orderToView(req, savedOrder) });
  }

  res.status(200).json({ order: orderToView(req, savedOrder) });
});

// Returns all orders belonging to the authenticated user, newest first.
export const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.user._id })
    .populate("items.product", "name images price")
    .sort({ createdAt: -1 })
    .lean();
  res.json({ orders: orders.map((order) => orderToView(req, order)) });
});

// Returns a single owned order by ID.
export const getOrderById = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res, true);
  res.json({ order: orderToView(req, order) });
});

// Cancels an eligible order, restores product stock, and releases any applied coupon.
export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res);
  if (!canCancel(order.status)) {
    throwHttpError(res, 400, `Cannot cancel order in "${order.status}" status`);
  }

  await adjustStock(order, "restore");
  if (order.couponCode) await releaseCouponUse(order.couponCode, order.user);

  order.status = "cancelled";
  order.trackingHistory.push({ status: "cancelled", note: "Cancelled by user" });
  await order.save();

  logActivity(req, "order_cancelled", { orderId: order._id });
  res.json({ order: orderToView(req, order) });
});

// Submits a return request with optional evidence images for a delivered order.
export const requestReturn = asyncHandler(async (req, res) => {
  const { reason, description } = req.body;
  if (!RETURN_REASONS.includes(reason)) throwHttpError(res, 400, "Valid return reason is required");

  const order = await loadOwnedOrder(req, res);
  if (!canReturn(order.status)) throwHttpError(res, 400, "Return can only be requested for delivered orders");

  order.status = "return_requested";
  order.returnInfo = {
    reason,
    description: description || "",
    images: (req.files || []).map((file) => ({ data: file.buffer, contentType: file.mimetype })),
    requestedAt: new Date(),
  };
  order.trackingHistory.push({ status: "return_requested", note: `Return requested: ${reason}` });
  await order.save();

  logActivity(req, "return_requested", { orderId: order._id });
  res.json({ order: orderToView(req, order) });
});

// Serves an uploaded return-evidence image for an owned order.
export const getReturnImage = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res);
  const image = order.returnInfo?.images?.id(req.params.imageId);
  if (!image) throwHttpError(res, 404, "Image not found");

  res.set("Content-Type", image.contentType).set("Cache-Control", "public, max-age=86400").send(image.data);
});

export const getReturnReasons = (req, res) => res.json({ reasons: RETURN_REASONS });

let shiprocketTokenCache = { value: "", expiresAt: 0 };

// Authenticates with Shiprocket and caches the bearer token for 9 days.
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

// Fetches live courier tracking events for an order's AWB tracking number.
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

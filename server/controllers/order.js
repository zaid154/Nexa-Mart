import asyncHandler from "express-async-handler";
import Order from "../models/order.js";
import User from "../models/user.js";
import Settings from "../models/settings.js";
import { logActivity } from "../utils/logger.js";
import { validateCoupon, recordCouponUse, releaseCouponUse } from "../utils/coupon.js";
import { adjustStock, buildReturnImageUrls, canCancel, canReturn, RETURN_REASONS } from "../services/order.js";
import { buildImageUrls } from "../utils/productView.js";

const getPricing = async () => {
  const c = (await Settings.getSingleton()).commerce || {};
  return {
    shippingFee: c.shippingFee ?? 99,
    freeShippingThreshold: c.freeShippingThreshold ?? 5000,
    codEnabled: c.codEnabled !== false,
    onlinePaymentEnabled: c.onlinePaymentEnabled !== false,
  };
};

const orderToView = (req, order) => {
  const obj = order.toObject ? order.toObject() : order;
  const items = (obj.items || []).map((item) => {
    const p = item.product && typeof item.product === "object" && item.product._id ? item.product : null;
    const prodId = p ? p._id : item.product;
    const direct = p && (p.images?.[0]?.url || (typeof p.images?.[0] === "string" ? p.images[0] : null));
    return { ...item, product: prodId, productId: prodId, image: item.image || (p && buildImageUrls(req, p)[0]) || direct || null };
  });
  const totalPrice = obj.totalPrice ?? obj.totalAmount ?? 0;
  const itemsPrice = obj.itemsPrice ?? obj.subtotal ?? 0;
  const shippingPrice = obj.shippingPrice ?? obj.shippingFee ?? 0;
  const discountPrice = obj.discountPrice ?? obj.discount ?? 0;
  return {
    ...obj,
    items,
    returnInfo: obj.returnInfo ? { ...obj.returnInfo, imageUrls: buildReturnImageUrls(req, order) } : obj.returnInfo,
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

const loadOwnedOrder = async (req, res, lean = false) => {
  const q = Order.findById(req.params.id);
  if (lean) q.populate("items.product", "name images price").lean();
  const order = await q;
  if (!order) { res.status(404); throw new Error("Order not found"); }
  if (String(order.user) !== String(req.user._id) && req.user.role !== "admin") { res.status(403); throw new Error("Access denied"); }
  return order;
};

export const createOrder = asyncHandler(async (req, res) => {
  const { shippingAddress, couponCode, paymentMethod = "razorpay", idempotencyKey } = req.body;
  const pricing = await getPricing();
  const allowed = [pricing.onlinePaymentEnabled && "razorpay", pricing.codEnabled && "cod"].filter(Boolean);
  if (!allowed.includes(paymentMethod)) { res.status(400); throw new Error("Selected payment method is currently disabled"); }

  if (idempotencyKey) {
    const existing = await Order.findOne({ user: req.user._id, idempotencyKey });
    if (existing) return res.status(200).json({ order: orderToView(req, existing) });
  }

  const user = await User.findById(req.user._id).populate("cart.product");
  const cartItems = (user.cart || []).filter((i) => i.product && !i.product.isDeleted);
  if (!cartItems.length) { res.status(400); throw new Error("Your cart is empty"); }

  let subtotal = 0;
  const items = cartItems.map(({ product: p, quantity }) => {
    if ((p.countInStock || 0) < quantity) { res.status(400); throw new Error(`Insufficient stock for "${p.name}"`); }
    const price = p.price || 0;
    subtotal += price * quantity;
    return {
      product: p._id,
      image: p.images?.[0]?.url || (typeof p.images?.[0] === "string" ? p.images[0] : "") || p.image || "",
      name: p.name,
      price,
      quantity,
    };
  });

  let discount = 0;
  let appliedCoupon = null;
  if (couponCode) {
    try {
      const r = await validateCoupon({ code: couponCode, itemsPrice: subtotal, userId: req.user._id });
      discount = r.discount;
      appliedCoupon = r.coupon;
    } catch (err) {
      res.status(400);
      throw err;
    }
  }

  const net = Math.max(0, subtotal - discount);
  const shippingPrice = net >= pricing.freeShippingThreshold ? 0 : pricing.shippingFee;
  const totalPrice = net + shippingPrice;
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

  let couponUsed = false;
  try {
    if (appliedCoupon) { await recordCouponUse(appliedCoupon, req.user._id); couponUsed = true; }
    await order.save();
  } catch (err) {
    await adjustStock(order, "restore");
    if (couponUsed && appliedCoupon) await releaseCouponUse(appliedCoupon.code, req.user._id);
    if (err?.code === 11000 && idempotencyKey) {
      const existing = await Order.findOne({ user: req.user._id, idempotencyKey });
      if (existing) return res.status(200).json({ order: orderToView(req, existing) });
    }
    if (!err.statusCode && /coupon/i.test(err.message || "")) res.status(400);
    throw err;
  }

  user.cart = [];
  await user.save();
  logActivity(req, "order_created", { orderId: order._id, totalPrice, paymentMethod });
  res.status(201).json({ order: orderToView(req, order) });
});

export const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.user._id }).populate("items.product", "name images price").sort({ createdAt: -1 }).lean();
  res.json({ orders: orders.map((o) => orderToView(req, o)) });
});

export const getOrderById = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res, true);
  res.json({ order: orderToView(req, order) });
});

export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res);
  if (!canCancel(order.status)) { res.status(400); throw new Error(`Cannot cancel order in "${order.status}" status`); }
  await adjustStock(order, "restore");
  if (order.couponCode) await releaseCouponUse(order.couponCode, order.user);
  order.status = "cancelled";
  order.trackingHistory.push({ status: "cancelled", note: "Cancelled by user" });
  await order.save();
  logActivity(req, "order_cancelled", { orderId: order._id });
  res.json({ order: orderToView(req, order) });
});

export const requestReturn = asyncHandler(async (req, res) => {
  const { reason, description } = req.body;
  if (!RETURN_REASONS.includes(reason)) { res.status(400); throw new Error("Valid return reason is required"); }
  const order = await loadOwnedOrder(req, res);
  if (!canReturn(order.status)) { res.status(400); throw new Error("Return can only be requested for delivered orders"); }

  order.status = "return_requested";
  order.returnInfo = {
    reason,
    description: description || "",
    images: (req.files || []).map((f) => ({ data: f.buffer, contentType: f.mimetype })),
    requestedAt: new Date(),
  };
  order.trackingHistory.push({ status: "return_requested", note: `Return requested: ${reason}` });
  await order.save();
  logActivity(req, "return_requested", { orderId: order._id });
  res.json({ order: orderToView(req, order) });
});

export const getReturnImage = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res);
  const image = order.returnInfo?.images?.id(req.params.imageId);
  if (!image) { res.status(404); throw new Error("Image not found"); }
  res.set("Content-Type", image.contentType).set("Cache-Control", "public, max-age=86400").send(image.data);
});

export const getReturnReasons = (req, res) => res.json({ reasons: RETURN_REASONS });

let srToken = { value: "", exp: 0 };

const getShiprocketToken = async () => {
  if (srToken.value && Date.now() < srToken.exp) return srToken.value;
  const email = process.env.SHIPROCKET_EMAIL?.trim();
  const password = process.env.SHIPROCKET_PASSWORD?.trim();
  if (!email || !password) return null;
  const res = await fetch("https://apiv2.shiprocket.in/v1/external/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error("Shiprocket authentication failed");
  const { token } = await res.json();
  if (!token) throw new Error("Shiprocket token missing");
  srToken = { value: token, exp: Date.now() + 9 * 24 * 60 * 60 * 1000 };
  return token;
};

export const trackOrder = asyncHandler(async (req, res) => {
  const order = await loadOwnedOrder(req, res, true);
  const shipment = order.shipment || null;
  const awb = shipment?.trackingNumber?.trim();
  if (!awb) return res.json({ live: false, reason: "No AWB number assigned yet", shipment, events: [] });

  const token = await getShiprocketToken();
  if (!token) return res.json({ live: false, reason: "Live carrier API is not configured", shipment, events: [] });

  const r = await fetch(`https://apiv2.shiprocket.in/v1/external/courier/track/awb/${encodeURIComponent(awb)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok) { res.status(502); throw new Error("Failed to fetch live courier tracking"); }
  const data = await r.json();
  const td = data?.tracking_data || {};
  const events = (td.shipment_track_activities || []).map((e) => ({
    status: e.activity || e["sr-status-label"] || "Update",
    location: e.location || "",
    date: e.date || "",
  }));
  res.json({
    live: true,
    shipment,
    carrierStatus: td.shipment_track?.[0]?.current_status || "",
    events,
  });
});

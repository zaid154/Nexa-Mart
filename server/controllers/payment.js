import asyncHandler from "express-async-handler";
import crypto from "crypto";
import Order from "../models/order.js";
import User from "../models/user.js";
import WebhookEvent from "../models/webhookEvent.js";
import { getRazorpay, getRazorpayKeys, getRazorpayWebhookSecret } from "../config/razorpay.js";
import { adjustStock } from "../services/order.js";

const throwHttpError = (res, statusCode, message) => {
  res.status(statusCode);
  throw new Error(message);
};

// Compares two hex strings in constant time to prevent timing attacks on HMAC signatures.
export const safeEqualHex = (expected, received) => {
  if (typeof expected !== "string" || typeof received !== "string") return false;
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(received, "utf8");
  return expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);
};

// Atomically marks an order as paid (isPaid: false -> true) so simultaneous /verify and /webhook calls fulfil only once.
export const fulfilPaidOrder = async (order, details) => {
  const nextStatus = order.status === "pending" ? "confirmed" : order.status;

  const fieldsToUpdate = {
    isPaid: true,
    paidAt: new Date(),
    status: nextStatus,
    "paymentResult.status": "paid",
  };
  if (details.razorpayOrderId) fieldsToUpdate["paymentResult.razorpayOrderId"] = details.razorpayOrderId;
  if (details.razorpayPaymentId) fieldsToUpdate["paymentResult.razorpayPaymentId"] = details.razorpayPaymentId;
  if (details.razorpaySignature) fieldsToUpdate["paymentResult.razorpaySignature"] = details.razorpaySignature;

  const claimedOrder = await Order.findOneAndUpdate(
    { _id: order._id, isPaid: false },
    {
      $set: fieldsToUpdate,
      $push: { trackingHistory: { status: nextStatus, note: "Payment received" } },
    },
    { new: true }
  );

  if (!claimedOrder) {
    const latestOrder = await Order.findById(order._id);
    return { updated: false, order: latestOrder || order };
  }

  if (!claimedOrder.stockReduced) {
    try {
      await adjustStock(claimedOrder, "reduce");
      await Order.updateOne({ _id: claimedOrder._id }, { $set: { stockReduced: true } });
    } catch (err) {
      console.error(`[PAYMENT] Stock sync failed for ${claimedOrder._id}:`, err.message);
    }
  }

  await User.findByIdAndUpdate(claimedOrder.user, { cart: [] });
  return { updated: true, order: claimedOrder };
};

// Creates a Razorpay order on the payment gateway and saves its razorpayOrderId on our Order document.
export const createRazorpayOrder = asyncHandler(async (req, res) => {
  const razorpay = await getRazorpay();
  const order = await Order.findById(req.params.orderId);

  if (!order) throwHttpError(res, 404, "Order not found");
  if (String(order.user) !== String(req.user._id)) throwHttpError(res, 403, "Not authorized");
  if (order.isPaid) throwHttpError(res, 400, "Order is already paid");
  if (order.paymentMethod !== "razorpay") throwHttpError(res, 400, "This order does not use online payment");

  const rzpOrder = await razorpay.orders.create({
    amount: Math.round(order.totalPrice * 100),
    currency: "INR",
    receipt: String(order._id),
    notes: { appOrderId: String(order._id) },
  });

  order.paymentResult = { ...order.paymentResult, razorpayOrderId: rzpOrder.id };
  await order.save();

  const { keyId } = await getRazorpayKeys();
  res.json({
    razorpayOrderId: rzpOrder.id,
    amount: rzpOrder.amount,
    currency: rzpOrder.currency,
    keyId,
  });
});

// Verifies the client-submitted Razorpay HMAC-SHA256 signature and fulfils the order.
export const verifyPayment = asyncHandler(async (req, res) => {
  const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
  const order = await Order.findById(orderId);

  if (!order) throwHttpError(res, 404, "Order not found");
  if (String(order.user) !== String(req.user._id)) throwHttpError(res, 403, "Not authorized");
  if (order.paymentMethod !== "razorpay") throwHttpError(res, 400, "This order does not use online payment");

  // Bind verification to the Razorpay order ID stored for this order.
  const storedOrderId = order.paymentResult?.razorpayOrderId;
  if (!storedOrderId || storedOrderId !== razorpayOrderId) {
    throwHttpError(res, 400, "Razorpay order ID mismatch");
  }

  const { keySecret } = await getRazorpayKeys();
  const expectedSignature = crypto
    .createHmac("sha256", keySecret)
    .update(`${storedOrderId}|${razorpayPaymentId}`)
    .digest("hex");

  if (!safeEqualHex(expectedSignature, razorpaySignature)) {
    await Order.updateOne({ _id: order._id, isPaid: false }, { $set: { "paymentResult.status": "failed" } });
    throwHttpError(res, 400, "Payment verification failed");
  }

  const { order: updatedOrder } = await fulfilPaidOrder(order, {
    razorpayOrderId: storedOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });

  res.json({ message: "Payment verified", order: updatedOrder });
});

// Records the webhook event ID to prevent duplicate processing (unique index throws 11000 on retries).
const recordWebhookEvent = async (eventId, event) => {
  if (typeof eventId !== "string" || !eventId.trim()) {
    return { recorded: null, duplicate: false };
  }

  try {
    const recorded = await WebhookEvent.create({ eventId: eventId.trim(), event });
    return { recorded, duplicate: false };
  } catch (err) {
    if (err?.code === 11000) return { recorded: null, duplicate: true };
    throw err;
  }
};

// Processes payment.captured and order.paid webhook events by locating and fulfilling the matching order.
const handlePaymentCapturedWebhook = async (payload, recorded) => {
  const payment = payload.payment?.entity;
  const rzpOrderId = payment?.order_id || payload.order?.entity?.id;
  const appOrderId = payment?.notes?.appOrderId;

  let order = null;
  if (appOrderId) {
    order = await Order.findById(appOrderId).catch(() => null);
  }
  if (!order && rzpOrderId) {
    order = await Order.findOne({ "paymentResult.razorpayOrderId": rzpOrderId });
  }
  if (!order) return;

  if (recorded) {
    await WebhookEvent.updateOne({ _id: recorded._id }, { $set: { orderId: order._id } });
  }
  await fulfilPaidOrder(order, { razorpayOrderId: rzpOrderId, razorpayPaymentId: payment?.id });
};

// Processes refund.processed and refund.failed webhook events and appends to order trackingHistory.
const handleRefundWebhook = async (event, payload, recorded) => {
  const refund = payload.refund?.entity;
  if (!refund?.id) return;

  const nextStatus = event === "refund.processed" ? "completed" : "failed";
  const order = await Order.findOne({ "refund.transactionId": refund.id }).select("_id status");
  if (!order) return;

  if (recorded) {
    await WebhookEvent.updateOne({ _id: recorded._id }, { $set: { orderId: order._id } });
  }

  const refundUpdate = { "refund.status": nextStatus };
  if (nextStatus === "completed") {
    refundUpdate["refund.completedAt"] = new Date();
  }

  await Order.findOneAndUpdate(
    { _id: order._id, "refund.transactionId": refund.id, "refund.status": { $ne: nextStatus } },
    {
      $set: refundUpdate,
      $push: { trackingHistory: { status: order.status, note: `Refund ${nextStatus} (Razorpay webhook)` } },
    }
  );
};

// Receives Razorpay webhooks, verifies rawBody HMAC signature, enforces idempotency, and updates order state.
export const razorpayWebhook = asyncHandler(async (req, res) => {
  const signature = req.headers["x-razorpay-signature"];
  const secret = await getRazorpayWebhookSecret();

  if (!secret) throwHttpError(res, 500, "Webhook secret is not configured");
  if (!req.rawBody || !signature) throwHttpError(res, 400, "Missing webhook body or signature");

  const expectedSignature = crypto.createHmac("sha256", secret).update(req.rawBody).digest("hex");
  if (!safeEqualHex(expectedSignature, signature)) {
    throwHttpError(res, 400, "Invalid webhook signature");
  }

  const event = req.body?.event || "";
  const payload = req.body?.payload || {};
  const { recorded, duplicate } = await recordWebhookEvent(req.headers["x-razorpay-event-id"], event);
  if (duplicate) return res.json({ received: true, duplicate: true });

  try {
    if (event === "payment.captured" || event === "order.paid") {
      await handlePaymentCapturedWebhook(payload, recorded);
    } else if (event === "refund.processed" || event === "refund.failed") {
      await handleRefundWebhook(event, payload, recorded);
    }
  } catch (err) {
    if (recorded) await WebhookEvent.deleteOne({ _id: recorded._id }).catch(() => {});
    throw err;
  }

  res.json({ received: true });
});

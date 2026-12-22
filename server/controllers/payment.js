import asyncHandler from "express-async-handler";
import crypto from "crypto";
import Order from "../models/order.js";
import User from "../models/user.js";
import { getRazorpay, getRazorpayKeys } from "../config/razorpay.js";
import { adjustStock } from "../services/order.js";

export const safeEqualHex = (expected, received) => {
  if (typeof expected !== "string" || typeof received !== "string") return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// Atomic isPaid claim so repeated /verify calls fulfil once.
export const fulfilPaidOrder = async (order, details) => {
  const nextStatus = order.status === "pending" ? "confirmed" : order.status;
  const set = { isPaid: true, paidAt: new Date(), status: nextStatus, "paymentResult.status": "paid" };
  if (details.razorpayOrderId) set["paymentResult.razorpayOrderId"] = details.razorpayOrderId;
  if (details.razorpayPaymentId) set["paymentResult.razorpayPaymentId"] = details.razorpayPaymentId;
  if (details.razorpaySignature) set["paymentResult.razorpaySignature"] = details.razorpaySignature;

  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, isPaid: false },
    { $set: set, $push: { trackingHistory: { status: nextStatus, note: "Payment received" } } },
    { new: true }
  );
  if (!claimed) return { updated: false, order: (await Order.findById(order._id)) || order };

  if (!claimed.stockReduced) {
    try {
      await adjustStock(claimed, "reduce");
      await Order.updateOne({ _id: claimed._id }, { $set: { stockReduced: true } });
    } catch (err) {
      console.error(`[PAYMENT] Stock sync failed for ${claimed._id}:`, err.message);
    }
  }

  await User.findByIdAndUpdate(claimed.user, { cart: [] });
  return { updated: true, order: claimed };
};

export const createRazorpayOrder = asyncHandler(async (req, res) => {
  const razorpay = await getRazorpay();
  const order = await Order.findById(req.params.orderId);
  if (!order) { res.status(404); throw new Error("Order not found"); }
  if (String(order.user) !== String(req.user._id)) { res.status(403); throw new Error("Not authorized"); }
  if (order.isPaid) { res.status(400); throw new Error("Order is already paid"); }
  if (order.paymentMethod !== "razorpay") { res.status(400); throw new Error("This order does not use online payment"); }

  const rzpOrder = await razorpay.orders.create({
    amount: Math.round(order.totalPrice * 100),
    currency: "INR",
    receipt: String(order._id),
    notes: { appOrderId: String(order._id) },
  });

  order.paymentResult = { ...order.paymentResult, razorpayOrderId: rzpOrder.id };
  await order.save();

  const { keyId } = await getRazorpayKeys();
  res.json({ razorpayOrderId: rzpOrder.id, amount: rzpOrder.amount, currency: rzpOrder.currency, keyId });
});

export const verifyPayment = asyncHandler(async (req, res) => {
  const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
  const order = await Order.findById(orderId);
  if (!order) { res.status(404); throw new Error("Order not found"); }
  if (String(order.user) !== String(req.user._id)) { res.status(403); throw new Error("Not authorized"); }
  if (order.paymentMethod !== "razorpay") { res.status(400); throw new Error("This order does not use online payment"); }

  // Bind verification to the Razorpay order ID stored for this order.
  const storedOrderId = order.paymentResult?.razorpayOrderId;
  if (!storedOrderId || storedOrderId !== razorpayOrderId) {
    res.status(400);
    throw new Error("Razorpay order ID mismatch");
  }

  const { keySecret } = await getRazorpayKeys();
  const expected = crypto.createHmac("sha256", keySecret).update(`${storedOrderId}|${razorpayPaymentId}`).digest("hex");

  if (!safeEqualHex(expected, razorpaySignature)) {
    await Order.updateOne({ _id: order._id, isPaid: false }, { $set: { "paymentResult.status": "failed" } });
    res.status(400);
    throw new Error("Payment verification failed");
  }

  const { order: updatedOrder } = await fulfilPaidOrder(order, {
    razorpayOrderId: storedOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });
  res.json({ message: "Payment verified", order: updatedOrder });
});

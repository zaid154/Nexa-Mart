import asyncHandler from "express-async-handler";
import Order from "../models/order.js";
import Product from "../models/product.js";
import User from "../models/user.js";
import ActivityLog from "../models/activityLog.js";
import {
  adjustStock,
  buildReturnImageUrls,
  canTransition,
  isValidTrackingUrl,
  ORDER_STATUSES,
  REFUND_STATUSES,
} from "../services/order.js";
import { logActivity } from "../utils/logger.js";
import { createRefund } from "../config/razorpay.js";

const FORWARD_STATUSES = ["confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered"];

const toPlain = (value) => (value?.toObject ? value.toObject() : value ? { ...value } : {});

const throwHttpError = (res, statusCode, message) => {
  res.status(statusCode);
  throw new Error(message);
};

const findOrderOrFail = async (res, orderId) => {
  const order = await Order.findById(orderId);
  if (!order) throwHttpError(res, 404, "Order not found");
  return order;
};

const findUserOrFail = async (res, userId) => {
  const user = await User.findById(userId);
  if (!user) throwHttpError(res, 404, "User not found");
  return user;
};

const orderToView = (req, order) => {
  const obj = toPlain(order);
  const totalPrice = obj.totalPrice ?? obj.totalAmount ?? 0;
  const itemsPrice = obj.itemsPrice ?? obj.subtotal ?? 0;
  const shippingPrice = obj.shippingPrice ?? obj.shippingFee ?? 0;
  const discountPrice = obj.discountPrice ?? obj.discount ?? 0;
  return {
    ...obj,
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

const markDelivered = (order) => {
  order.deliveredAt = new Date();
  if (order.paymentMethod === "cod" && !order.isPaid) {
    order.isPaid = true;
    order.paidAt = new Date();
  }
};

// Updates shipment courier, tracking number, URL, and ETA; returns true if anything changed.
const applyShipment = (order, input) => {
  if (!input || typeof input !== "object") return false;
  const shipment = toPlain(order.shipment);
  let changed = false;

  if (input.courierName !== undefined) {
    shipment.courierName = String(input.courierName).trim();
    changed = true;
  }
  if (input.trackingNumber !== undefined) {
    shipment.trackingNumber = String(input.trackingNumber).trim();
    changed = true;
  }
  if (input.trackingUrl !== undefined) {
    const url = String(input.trackingUrl).trim();
    if (url && !isValidTrackingUrl(url)) {
      const error = new Error("Tracking URL must start with http:// or https://");
      error.statusCode = 400;
      throw error;
    }
    shipment.trackingUrl = url;
    changed = true;
  }
  if (input.estimatedDelivery !== undefined) {
    const eta = input.estimatedDelivery ? new Date(input.estimatedDelivery) : undefined;
    if (eta && Number.isNaN(eta.getTime())) {
      const error = new Error("Invalid estimated delivery date");
      error.statusCode = 400;
      throw error;
    }
    shipment.estimatedDelivery = eta;
    changed = true;
  }

  if (changed) order.shipment = shipment;
  return changed;
};

// Shared factory for approveReturn and rejectReturn handlers.
const handleReturnDecision = (nextStatus, defaultNote) =>
  asyncHandler(async (req, res) => {
    const order = await findOrderOrFail(res, req.params.id);
    if (order.status !== "return_requested") throwHttpError(res, 400, "No pending return request");

    const adminNote = req.body.adminNote || "";
    order.status = nextStatus;
    order.returnInfo.processedAt = new Date();
    order.returnInfo.adminNote = adminNote;
    order.trackingHistory.push({ status: nextStatus, note: adminNote || defaultNote });
    await order.save();

    res.json({ order: orderToView(req, order) });
  });

export const getStats = asyncHandler(async (req, res) => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const notDeleted = { isDeleted: { $ne: true } };
  const [
    users,
    products,
    orders,
    revenueAgg,
    lowStock,
    recentOrders,
    pendingReturns,
    refundsDue,
    pendingOrders,
    salesChart,
    ordersByStatus,
    recentActivity,
  ] = await Promise.all([
    User.countDocuments(notDeleted),
    Product.countDocuments(notDeleted),
    Order.countDocuments(),
    Order.aggregate([{ $match: { isPaid: true } }, { $group: { _id: null, total: { $sum: "$totalPrice" } } }]),
    Product.countDocuments({ countInStock: { $lte: 5 }, ...notDeleted }),
    Order.find().sort({ createdAt: -1 }).limit(5).populate("user", "name email"),
    Order.countDocuments({ status: "return_requested" }),
    Order.countDocuments({ "refund.status": { $in: ["pending", "initiated", "processing"] } }),
    Order.countDocuments({ status: { $in: ["pending", "confirmed", "processing"] } }),
    Order.aggregate([
      { $match: { createdAt: { $gte: since }, isPaid: true } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, revenue: { $sum: "$totalPrice" }, orders: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ActivityLog.find().sort({ createdAt: -1 }).limit(10).populate("actor", "name email"),
  ]);

  res.json({
    users,
    products,
    orders,
    revenue: revenueAgg[0]?.total || 0,
    lowStock,
    pendingReturns,
    refundsDue,
    pendingOrders,
    recentOrders,
    salesChart,
    ordersByStatus,
    recentActivity,
  });
});

export const getLogs = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Number(req.query.limit) || 20);
  const filter = req.query.type ? { type: req.query.type } : {};
  const [logs, total] = await Promise.all([
    ActivityLog.find(filter).populate("actor", "name email").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    ActivityLog.countDocuments(filter),
  ]);
  res.json({ success: true, data: logs, meta: { page, pages: Math.ceil(total / limit) || 1, total, limit } });
});

export const exportOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find().populate("user", "name email").sort({ createdAt: -1 }).limit(5000);
  const rows = orders.map((o) =>
    [o._id, `"${o.user?.name || ""}"`, o.user?.email || "", o.totalPrice, o.status, o.isPaid, o.createdAt.toISOString()].join(",")
  );
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=orders.csv");
  res.send("OrderID,Customer,Email,Total,Status,Paid,Date\n" + rows.join("\n"));
});

export const exportProducts = asyncHandler(async (req, res) => {
  const products = await Product.find({ isDeleted: { $ne: true } }).sort({ createdAt: -1 });
  const rows = products.map((p) => [p.sku, `"${p.name}"`, p.brand, p.category, p.price, p.countInStock, p.status].join(","));
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=products.csv");
  res.send("SKU,Name,Brand,Category,Price,Stock,Status\n" + rows.join("\n"));
});

// Builds MongoDB filter for admin order listing (status, payment status, date range, and customer/ID search).
const buildAdminOrderFilter = async (query) => {
  const { status, paymentStatus, search, from, to } = query;
  const filter = {};

  if (status) filter.status = status;
  if (paymentStatus === "paid" || paymentStatus === "unpaid") {
    filter.isPaid = paymentStatus === "paid";
  }

  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) {
      const endOfDay = new Date(to);
      endOfDay.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = endOfDay;
    }
  }

  if (search) {
    const term = search.trim();
    const matchingUsers = await User.find({
      $or: [{ name: { $regex: term, $options: "i" } }, { email: { $regex: term, $options: "i" } }],
    }).select("_id");

    filter.$or = [{ user: { $in: matchingUsers.map((user) => user._id) } }];
    if (/^[a-f0-9]{6,24}$/i.test(term)) {
      filter.$or.push({ _id: { $regex: term, $options: "i" } });
    }
  }

  return filter;
};

const buildStatusHistoryNote = (status, customNote, shipment) => {
  if (customNote) return customNote;
  if (status === "shipped" && shipment?.courierName) {
    const awbText = shipment.trackingNumber ? ` (AWB: ${shipment.trackingNumber})` : "";
    return `Shipped via ${shipment.courierName}${awbText}`;
  }
  return `Status updated to ${status}`;
};

// Lists all orders with filters and pagination for the admin panel.
export const getAllOrders = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const filter = await buildAdminOrderFilter(req.query);

  const pageNumber = Math.max(1, Number(page));
  const perPage = Math.min(100, Number(limit));
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate("user", "name email")
      .sort({ createdAt: -1 })
      .skip((pageNumber - 1) * perPage)
      .limit(perPage),
    Order.countDocuments(filter),
  ]);

  res.json({
    orders: orders.map((order) => orderToView(req, order)),
    page: pageNumber,
    pages: Math.ceil(total / perPage),
    total,
  });
});

// Returns full order details (including admin notes) for a single order.
export const getOrderByIdAdmin = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate("user", "name email")
    .populate("adminNotes.author", "name");
  if (!order) throwHttpError(res, 404, "Order not found");
  res.json({ order: orderToView(req, order) });
});

// Advances an order's status using ALLOWED_TRANSITIONS, updates shipment/delivery, and restores stock on return.
export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, note, shipment } = req.body;
  if (!ORDER_STATUSES.includes(status)) throwHttpError(res, 400, "Invalid order status");
  if (!FORWARD_STATUSES.includes(status) && status !== "returned") {
    throwHttpError(res, 400, "Status cannot be set directly");
  }

  const order = await findOrderOrFail(res, req.params.id);
  if (!canTransition(order.status, status)) {
    throwHttpError(res, 400, `Cannot change status from ${order.status} to ${status}`);
  }

  try {
    applyShipment(order, shipment);
  } catch (err) {
    res.status(err.statusCode || 400);
    throw err;
  }

  if (status === "shipped" && !order.shipment?.shippedAt) {
    order.shipment = { ...toPlain(order.shipment), shippedAt: new Date() };
  }

  const historyNote = buildStatusHistoryNote(status, note, order.shipment);
  order.status = status;
  order.trackingHistory.push({ status, note: historyNote });

  if (status === "delivered") markDelivered(order);
  if (status === "returned") {
    await adjustStock(order, "restore");
    if (order.isPaid && order.refund.status === "none") {
      order.refund = {
        ...toPlain(order.refund),
        status: "pending",
        amount: order.totalPrice,
        reason: "Product returned",
      };
    }
  }

  await order.save();
  res.json({ order: orderToView(req, order) });
});

// Updates courier/AWB tracking info on an existing order.
export const updateOrderShipment = asyncHandler(async (req, res) => {
  const order = await findOrderOrFail(res, req.params.id);

  let changed;
  try {
    changed = applyShipment(order, req.body);
  } catch (err) {
    res.status(err.statusCode || 400);
    throw err;
  }

  if (changed) {
    const trackingParts = [
      order.shipment?.courierName,
      order.shipment?.trackingNumber && `AWB: ${order.shipment.trackingNumber}`,
    ].filter(Boolean);
    const note = trackingParts.length
      ? `Tracking updated (${trackingParts.join(" · ")})`
      : "Shipment details updated";

    order.trackingHistory.push({ status: order.status, note });
    await order.save();
  }

  res.json({ order: orderToView(req, order) });
});

// Manually toggles payment status (e.g. for COD or offline verification).
export const updatePaymentStatus = asyncHandler(async (req, res) => {
  const order = await findOrderOrFail(res, req.params.id);
  const isPaid = Boolean(req.body.isPaid);

  order.isPaid = isPaid;
  order.paidAt = isPaid ? new Date() : undefined;
  order.trackingHistory.push({
    status: order.status,
    note: isPaid ? "Payment marked as received" : "Payment marked as unpaid",
  });

  await order.save();
  res.json({ order: orderToView(req, order) });
});

export const approveReturn = handleReturnDecision("return_approved", "Return approved");
export const rejectReturn = handleReturnDecision("return_rejected", "Return rejected");

// Manually updates refund metadata on an order.
export const updateRefund = asyncHandler(async (req, res) => {
  const { status, amount, reason, transactionId, notes } = req.body;
  if (status && !REFUND_STATUSES.includes(status)) throwHttpError(res, 400, "Invalid refund status");

  const order = await findOrderOrFail(res, req.params.id);
  if (amount !== undefined && (amount < 0 || amount > order.totalPrice)) {
    throwHttpError(res, 400, "Refund amount must be between 0 and order total");
  }

  const refund = toPlain(order.refund);
  if (status) refund.status = status;
  if (amount !== undefined) refund.amount = amount;
  if (reason !== undefined) refund.reason = reason;
  if (transactionId !== undefined) refund.transactionId = transactionId;
  if (notes !== undefined) refund.notes = notes;
  if (status === "initiated" && !refund.initiatedAt) refund.initiatedAt = new Date();
  if (status === "completed") refund.completedAt = new Date();

  order.refund = refund;
  order.trackingHistory.push({ status: order.status, note: `Refund updated: ${status || refund.status}` });
  await order.save();

  res.json({ order: orderToView(req, order) });
});

// Issues a full or partial refund through the Razorpay API and logs the result.
export const processRazorpayRefund = asyncHandler(async (req, res) => {
  const { amount, reason } = req.body;
  const order = await findOrderOrFail(res, req.params.id);

  if (order.paymentMethod !== "razorpay" || !order.isPaid) {
    throwHttpError(res, 400, "Only paid online (Razorpay) orders can be refunded this way");
  }

  const paymentId = order.paymentResult?.razorpayPaymentId;
  if (!paymentId) throwHttpError(res, 400, "No Razorpay payment id found on this order");
  if (["completed", "processing"].includes(order.refund?.status)) {
    throwHttpError(res, 400, "A refund has already been issued for this order");
  }

  const hasCustomAmount = amount !== undefined && amount !== null && amount !== "";
  const refundAmount = hasCustomAmount ? Number(amount) : order.totalPrice;
  if (refundAmount <= 0 || refundAmount > order.totalPrice) {
    throwHttpError(res, 400, "Refund amount must be between 1 and the order total");
  }

  let rzpRefund;
  try {
    rzpRefund = await createRefund(paymentId, Math.round(refundAmount * 100), {
      appOrderId: order._id.toString(),
      reason: reason || "Refund issued by admin",
    });
  } catch (err) {
    res.status(402);
    throw new Error(err?.error?.description || err.message || "Razorpay refund failed");
  }

  const statusMap = { processed: "completed", failed: "failed" };
  const internalStatus = statusMap[rzpRefund.status] || "processing";
  const currentRefund = toPlain(order.refund);

  order.refund = {
    ...currentRefund,
    status: internalStatus,
    amount: refundAmount,
    reason: reason || currentRefund.reason || "Refund issued by admin",
    transactionId: rzpRefund.id,
    initiatedAt: currentRefund.initiatedAt || new Date(),
    ...(internalStatus === "completed" && { completedAt: new Date() }),
  };
  order.trackingHistory.push({ status: order.status, note: `Razorpay refund ${internalStatus} (${rzpRefund.id})` });
  await order.save();

  await logActivity({
    type: "admin_action",
    actor: req.user._id,
    action: "refund_processed",
    meta: { orderId: order._id, amount: refundAmount, refundId: rzpRefund.id },
    ip: req.ip,
  });

  res.json({ order: orderToView(req, order), refundId: rzpRefund.id });
});

// Appends an internal admin note to an order.
export const addOrderNote = asyncHandler(async (req, res) => {
  const note = req.body.note?.trim();
  if (!note) throwHttpError(res, 400, "Note is required");

  const order = await findOrderOrFail(res, req.params.id);
  order.adminNotes.push({ note, author: req.user._id });
  await order.save();
  await order.populate("adminNotes.author", "name");

  res.json({ order: orderToView(req, order) });
});

// Bulk-advances multiple orders to a target status, skipping invalid transitions.
export const bulkUpdateOrders = asyncHandler(async (req, res) => {
  const { ids, action } = req.body;
  const targetStatus = action?.status;
  if (!Array.isArray(ids) || !ids.length) throwHttpError(res, 400, "Order IDs are required");
  if (!FORWARD_STATUSES.includes(targetStatus)) throwHttpError(res, 400, "Valid bulk action status is required");

  let updated = 0;
  let skipped = 0;

  for (const id of ids) {
    const order = await Order.findById(id);
    if (!order || !canTransition(order.status, targetStatus)) {
      skipped++;
      continue;
    }

    order.status = targetStatus;
    order.trackingHistory.push({ status: targetStatus, note: `Bulk update to ${targetStatus}` });
    if (targetStatus === "delivered") markDelivered(order);
    await order.save();
    updated++;
  }

  res.json({ updated, skipped, total: ids.length });
});

export const getReturnRequests = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    status: { $in: ["return_requested", "return_approved", "return_rejected", "returned"] },
  })
    .populate("user", "name email")
    .sort({ "returnInfo.requestedAt": -1 });
  res.json({ orders: orders.map((order) => orderToView(req, order)) });
});

export const getAllUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ isDeleted: { $ne: true } })
    .select("-cart -wishlist -refreshTokens")
    .sort({ createdAt: -1 });
  res.json({ users });
});

// Activates or suspends a user account (blocks self-suspension).
export const updateUserStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!["active", "suspended"].includes(status)) throwHttpError(res, 400, "Invalid status");

  const user = await findUserOrFail(res, req.params.id);
  if (user._id.toString() === req.user._id.toString() && status === "suspended") {
    throwHttpError(res, 400, "You cannot suspend yourself");
  }

  user.status = status;
  await user.save();
  await logActivity({
    type: "admin_action",
    actor: req.user._id,
    action: "user_status_updated",
    meta: { userId: user._id, status },
    ip: req.ip,
  });

  res.json({ message: "Status updated", user: { _id: user._id, status: user.status } });
});

// Promotes or demotes a user role (blocks self-demotion).
export const updateUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (!["user", "admin"].includes(role)) throwHttpError(res, 400, "Invalid role");

  const user = await findUserOrFail(res, req.params.id);
  if (user._id.toString() === req.user._id.toString() && role !== "admin") {
    throwHttpError(res, 400, "You cannot demote yourself");
  }

  user.role = role;
  await user.save();
  res.json({ message: "Role updated", user: { _id: user._id, role: user.role } });
});

// Soft-deletes a user and revokes all active refresh tokens.
export const deleteUser = asyncHandler(async (req, res) => {
  if (req.params.id === req.user._id.toString()) throwHttpError(res, 400, "You cannot delete yourself");

  const user = await findUserOrFail(res, req.params.id);
  user.isDeleted = true;
  user.deletedAt = new Date();
  user.status = "suspended";
  user.refreshTokens = [];
  await user.save();

  await logActivity({
    type: "admin_action",
    actor: req.user._id,
    action: "user_deleted",
    meta: { userId: user._id },
    ip: req.ip,
  });
  res.json({ message: "User removed" });
});

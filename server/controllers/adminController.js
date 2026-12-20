// This controller powers the admin panel:
// dashboard stats, logs, CSV exports, order management,
// returns/refunds, and user management.

import asyncHandler from "express-async-handler";
import Order from "../models/orderModel.js";
import Product from "../models/productModel.js";
import User from "../models/userModel.js";
import ActivityLog from "../models/activityLogModel.js";
import {
  adjustStock,
  buildReturnImageUrls,
  canTransition,
  isValidTrackingUrl,
  ORDER_STATUSES,
  REFUND_STATUSES,
} from "../services/orderService.js";
import { logActivity } from "../utils/loggerUtils.js";
import { getPagination, paginatedResponse } from "../utils/paginateUtils.js";
import { createRefund } from "../config/razorpayConfig.js";

// Convert an order into the shape the frontend expects,
// adding full URLs for any return images.
const orderToView = (req, order) => {
  let obj;
  if (order.toObject) {
    obj = order.toObject();
  } else {
    obj = order;
  }

  const returnImages = buildReturnImageUrls(req, order);

  let returnInfo = obj.returnInfo;
  if (returnInfo) {
    returnInfo = { ...returnInfo, imageUrls: returnImages };
  }

  const totalPrice = obj.totalPrice ?? obj.totalAmount ?? 0;
  const itemsPrice = obj.itemsPrice ?? obj.subtotal ?? 0;
  const shippingPrice = obj.shippingPrice ?? obj.shippingFee ?? 0;
  const discountPrice = obj.discountPrice ?? obj.discount ?? 0;

  return {
    ...obj,
    returnInfo,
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

// The statuses an admin is allowed to move an order forward through.
const ADMIN_FORWARD_STATUSES = [
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "out_for_delivery",
  "delivered",
];

// GET /api/admin/stats  - all the numbers for the dashboard.
export const getStats = asyncHandler(async (req, res) => {
  // A date 30 days ago, used for the recent sales chart.
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  // Count the main totals.
  const userCount = await User.countDocuments({ isDeleted: { $ne: true } });
  const productCount = await Product.countDocuments({ isDeleted: { $ne: true } });
  const orderCount = await Order.countDocuments();

  // Total revenue from all paid orders.
  const revenueAgg = await Order.aggregate([
    { $match: { isPaid: true } },
    { $group: { _id: null, total: { $sum: "$totalPrice" } } },
  ]);

  // Counts that need attention from the admin.
  const lowStock = await Product.countDocuments({ countInStock: { $lte: 5 }, isDeleted: { $ne: true } });
  const recentOrders = await Order.find().sort({ createdAt: -1 }).limit(5).populate("user", "name email");
  const pendingReturns = await Order.countDocuments({ status: "return_requested" });
  const refundsDue = await Order.countDocuments({
    "refund.status": { $in: ["pending", "initiated", "processing"] },
  });
  const pendingOrders = await Order.countDocuments({
    status: { $in: ["pending", "confirmed", "processing"] },
  });

  // Sales grouped by day for the last 30 days.
  const salesChart = await Order.aggregate([
    { $match: { createdAt: { $gte: thirtyDaysAgo }, isPaid: true } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
        revenue: { $sum: "$totalPrice" },
        orders: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  // How many orders are in each status.
  const ordersByStatus = await Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);

  // The latest activity log entries.
  const recentActivity = await ActivityLog.find()
    .sort({ createdAt: -1 })
    .limit(10)
    .populate("actor", "name email");

  // Pull the revenue total safely (it may be empty).
  let revenue = 0;
  if (revenueAgg[0]) {
    revenue = revenueAgg[0].total;
  }

  res.json({
    users: userCount,
    products: productCount,
    orders: orderCount,
    revenue,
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

// GET /api/admin/logs  - paged list of activity logs.
export const getLogs = asyncHandler(async (req, res) => {
  const { type } = req.query;
  const { page, limit, skip } = getPagination(req.query, 100);

  const filter = {};
  if (type) {
    filter.type = type;
  }

  const logs = await ActivityLog.find(filter)
    .populate("actor", "name email")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  const total = await ActivityLog.countDocuments(filter);

  res.json(paginatedResponse(logs, total, page, limit));
});

// GET /api/admin/export/orders  - download all orders as a CSV file.
export const exportOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find()
    .populate("user", "name email")
    .sort({ createdAt: -1 })
    .limit(5000);

  const header = "OrderID,Customer,Email,Total,Status,Paid,Date\n";

  // Build one CSV row per order.
  const rows = orders
    .map((o) => {
      let customerName = "";
      let customerEmail = "";
      if (o.user) {
        customerName = o.user.name || "";
        customerEmail = o.user.email || "";
      }

      return [
        o._id,
        `"${customerName}"`,
        customerEmail,
        o.totalPrice,
        o.status,
        o.isPaid,
        o.createdAt.toISOString(),
      ].join(",");
    })
    .join("\n");

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=orders.csv");
  res.send(header + rows);
});

// GET /api/admin/export/products  - download all products as a CSV file.
export const exportProducts = asyncHandler(async (req, res) => {
  const products = await Product.find({ isDeleted: { $ne: true } }).sort({ createdAt: -1 });

  const header = "SKU,Name,Brand,Category,Price,Stock,Status\n";

  const rows = products
    .map((p) => {
      return [p.sku, `"${p.name}"`, p.brand, p.category, p.price, p.countInStock, p.status].join(",");
    })
    .join("\n");

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=products.csv");
  res.send(header + rows);
});

// GET /api/admin/orders  - search/filter/page through all orders.
export const getAllOrders = asyncHandler(async (req, res) => {
  const { status, paymentStatus, search, from, to, page = 1, limit = 20 } = req.query;

  const filter = {};

  if (status) {
    filter.status = status;
  }

  // Filter by paid / unpaid.
  if (paymentStatus === "paid") {
    filter.isPaid = true;
  }
  if (paymentStatus === "unpaid") {
    filter.isPaid = false;
  }

  // Filter by a date range.
  if (from || to) {
    filter.createdAt = {};
    if (from) {
      filter.createdAt.$gte = new Date(from);
    }
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  const pageNum = Math.max(1, Number(page));
  const perPage = Math.min(100, Number(limit));

  // If there is a search term, look up matching users (and maybe an order id).
  if (search) {
    const term = search.trim();

    const users = await User.find({
      $or: [
        { name: { $regex: term, $options: "i" } },
        { email: { $regex: term, $options: "i" } },
      ],
    }).select("_id");
    const userIds = users.map((u) => u._id);

    const orFilters = [{ user: { $in: userIds } }];

    // If the search looks like an order id, search by id too.
    if (/^[a-f0-9]{6,24}$/i.test(term)) {
      orFilters.push({ _id: { $regex: term, $options: "i" } });
    }

    filter.$or = orFilters;
  }

  const orders = await Order.find(filter)
    .populate("user", "name email")
    .sort({ createdAt: -1 })
    .skip((pageNum - 1) * perPage)
    .limit(perPage);

  const total = await Order.countDocuments(filter);

  res.json({
    orders: orders.map((o) => orderToView(req, o)),
    page: pageNum,
    pages: Math.ceil(total / perPage),
    total,
  });
});

// GET /api/admin/orders/:id  - view a single order with admin details.
export const getOrderByIdAdmin = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate("user", "name email")
    .populate("adminNotes.author", "name");
  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }
  res.json({ order: orderToView(req, order) });
});

const applyShipment = (order, input) => {
  if (!input || typeof input !== "object") return false;
  const s = order.shipment?.toObject ? order.shipment.toObject() : { ...(order.shipment || {}) };
  let changed = false;

  if (input.courierName !== undefined) { s.courierName = String(input.courierName).trim(); changed = true; }
  if (input.trackingNumber !== undefined) { s.trackingNumber = String(input.trackingNumber).trim(); changed = true; }
  if (input.trackingUrl !== undefined) {
    const url = String(input.trackingUrl).trim();
    if (url && !isValidTrackingUrl(url)) throw Object.assign(new Error("Tracking URL must start with http:// or https://"), { statusCode: 400 });
    s.trackingUrl = url;
    changed = true;
  }
  if (input.estimatedDelivery !== undefined) {
    const eta = input.estimatedDelivery ? new Date(input.estimatedDelivery) : undefined;
    if (eta && Number.isNaN(eta.getTime())) throw Object.assign(new Error("Invalid estimated delivery date"), { statusCode: 400 });
    s.estimatedDelivery = eta;
    changed = true;
  }

  if (changed) order.shipment = s;
  return changed;
};

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, note, shipment } = req.body;
  if (!ORDER_STATUSES.includes(status)) { res.status(400); throw new Error("Invalid order status"); }
  if (!ADMIN_FORWARD_STATUSES.includes(status) && status !== "returned") { res.status(400); throw new Error("Status cannot be set directly"); }

  const order = await Order.findById(req.params.id);
  if (!order) { res.status(404); throw new Error("Order not found"); }
  if (!canTransition(order.status, status)) { res.status(400); throw new Error(`Cannot change status from ${order.status} to ${status}`); }

  try {
    applyShipment(order, shipment);
  } catch (err) {
    res.status(err.statusCode || 400);
    throw err;
  }

  if (status === "shipped" && !order.shipment?.shippedAt) {
    order.shipment = { ...(order.shipment?.toObject ? order.shipment.toObject() : order.shipment || {}), shippedAt: new Date() };
  }

  const historyNote =
    note ||
    (status === "shipped" && order.shipment?.courierName
      ? `Shipped via ${order.shipment.courierName}${order.shipment.trackingNumber ? ` (AWB: ${order.shipment.trackingNumber})` : ""}`
      : `Status updated to ${status}`);

  order.status = status;
  order.trackingHistory.push({ status, note: historyNote });

  if (status === "delivered") {
    order.deliveredAt = new Date();
    if (order.paymentMethod === "cod" && !order.isPaid) {
      order.isPaid = true;
      order.paidAt = new Date();
    }
  }

  if (status === "returned") {
    await adjustStock(order, "restore");
    if (order.isPaid && order.refund.status === "none") {
      order.refund = { ...order.refund, status: "pending", amount: order.totalPrice, reason: "Product returned" };
    }
  }

  await order.save();
  res.json({ order: orderToView(req, order) });
});

export const updateOrderShipment = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) { res.status(404); throw new Error("Order not found"); }

  let changed;
  try {
    changed = applyShipment(order, req.body);
  } catch (err) {
    res.status(err.statusCode || 400);
    throw err;
  }

  if (changed) {
    const info = [order.shipment?.courierName, order.shipment?.trackingNumber && `AWB: ${order.shipment.trackingNumber}`].filter(Boolean).join(" · ");
    order.trackingHistory.push({ status: order.status, note: info ? `Tracking updated (${info})` : "Shipment details updated" });
    await order.save();
  }
  res.json({ order: orderToView(req, order) });
});

// PUT /api/admin/orders/:id/payment  - manually mark an order paid/unpaid.
export const updatePaymentStatus = asyncHandler(async (req, res) => {
  const { isPaid } = req.body;

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }

  order.isPaid = Boolean(isPaid);

  // Set or clear the paid date depending on the new value.
  if (isPaid) {
    order.paidAt = new Date();
  } else {
    order.paidAt = undefined;
  }

  let note;
  if (isPaid) {
    note = "Payment marked as received";
  } else {
    note = "Payment marked as unpaid";
  }
  order.trackingHistory.push({ status: order.status, note });

  await order.save();
  res.json({ order: orderToView(req, order) });
});

// PUT /api/admin/orders/:id/return/approve  - approve a return request.
export const approveReturn = asyncHandler(async (req, res) => {
  const { adminNote } = req.body;

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }

  if (order.status !== "return_requested") {
    res.status(400);
    throw new Error("No pending return request");
  }

  order.status = "return_approved";
  order.returnInfo.processedAt = new Date();
  order.returnInfo.adminNote = adminNote || "";
  order.trackingHistory.push({ status: "return_approved", note: adminNote || "Return approved" });

  await order.save();
  res.json({ order: orderToView(req, order) });
});

// PUT /api/admin/orders/:id/return/reject  - reject a return request.
export const rejectReturn = asyncHandler(async (req, res) => {
  const { adminNote } = req.body;

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }

  if (order.status !== "return_requested") {
    res.status(400);
    throw new Error("No pending return request");
  }

  order.status = "return_rejected";
  order.returnInfo.processedAt = new Date();
  order.returnInfo.adminNote = adminNote || "";
  order.trackingHistory.push({ status: "return_rejected", note: adminNote || "Return rejected" });

  await order.save();
  res.json({ order: orderToView(req, order) });
});

// PUT /api/admin/orders/:id/refund  - update the refund details on an order.
export const updateRefund = asyncHandler(async (req, res) => {
  const { status, amount, reason, transactionId, notes } = req.body;

  // If a status was given, it must be a valid refund status.
  if (status && !REFUND_STATUSES.includes(status)) {
    res.status(400);
    throw new Error("Invalid refund status");
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }

  // The refund amount must be within range.
  if (amount !== undefined && (amount < 0 || amount > order.totalPrice)) {
    res.status(400);
    throw new Error("Refund amount must be between 0 and order total");
  }

  // Start from the current refund data (as a plain object).
  let refund;
  if (order.refund?.toObject) {
    refund = { ...order.refund.toObject() };
  } else if (order.refund) {
    refund = { ...order.refund };
  } else {
    refund = {};
  }

  // Apply only the fields that were sent.
  if (status) {
    refund.status = status;
  }
  if (amount !== undefined) {
    refund.amount = amount;
  }
  if (reason !== undefined) {
    refund.reason = reason;
  }
  if (transactionId !== undefined) {
    refund.transactionId = transactionId;
  }
  if (notes !== undefined) {
    refund.notes = notes;
  }

  // Record timestamps for certain statuses.
  if (status === "initiated" && !refund.initiatedAt) {
    refund.initiatedAt = new Date();
  }
  if (status === "completed") {
    refund.completedAt = new Date();
  }

  order.refund = refund;

  // Add a tracking note describing the refund change.
  let refundStatusText = status;
  if (!refundStatusText) {
    refundStatusText = refund.status;
  }
  order.trackingHistory.push({
    status: order.status,
    note: `Refund updated: ${refundStatusText}`,
  });

  await order.save();
  res.json({ order: orderToView(req, order) });
});

// POST /api/admin/orders/:id/refund/razorpay  - issue a real refund through Razorpay.
// This actually moves money back to the customer (for online-paid orders).
export const processRazorpayRefund = asyncHandler(async (req, res) => {
  const { amount, reason } = req.body;

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }

  // Only paid online orders can be refunded through Razorpay.
  // (For Cash on Delivery, record the refund manually with the refund form.)
  if (order.paymentMethod !== "razorpay" || !order.isPaid) {
    res.status(400);
    throw new Error("Only paid online (Razorpay) orders can be refunded this way");
  }

  const paymentId = order.paymentResult?.razorpayPaymentId;
  if (!paymentId) {
    res.status(400);
    throw new Error("No Razorpay payment id found on this order");
  }

  // Do not allow refunding twice.
  if (order.refund?.status === "completed" || order.refund?.status === "processing") {
    res.status(400);
    throw new Error("A refund has already been issued for this order");
  }

  // Default to a full refund, but allow a smaller (partial) amount.
  let refundAmount = order.totalPrice;
  if (amount !== undefined && amount !== null && amount !== "") {
    refundAmount = Number(amount);
  }
  if (refundAmount <= 0 || refundAmount > order.totalPrice) {
    res.status(400);
    throw new Error("Refund amount must be between 1 and the order total");
  }

  // Call Razorpay to actually create the refund.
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

  // Map Razorpay's refund status to our own status values.
  let internalStatus = "processing";
  if (rzpRefund.status === "processed") {
    internalStatus = "completed";
  } else if (rzpRefund.status === "failed") {
    internalStatus = "failed";
  }

  // Merge into the existing refund object.
  let current;
  if (order.refund?.toObject) {
    current = order.refund.toObject();
  } else if (order.refund) {
    current = { ...order.refund };
  } else {
    current = {};
  }

  order.refund = {
    ...current,
    status: internalStatus,
    amount: refundAmount,
    reason: reason || current.reason || "Refund issued by admin",
    transactionId: rzpRefund.id,
    initiatedAt: current.initiatedAt || new Date(),
  };
  if (internalStatus === "completed") {
    order.refund.completedAt = new Date();
  }

  order.trackingHistory.push({
    status: order.status,
    note: `Razorpay refund ${internalStatus} (${rzpRefund.id})`,
  });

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

// POST /api/admin/orders/:id/notes  - add a private admin note to an order.
export const addOrderNote = asyncHandler(async (req, res) => {
  const { note } = req.body;

  if (!note?.trim()) {
    res.status(400);
    throw new Error("Note is required");
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error("Order not found");
  }

  order.adminNotes.push({ note: note.trim(), author: req.user._id });
  await order.save();

  await order.populate("adminNotes.author", "name");
  res.json({ order: orderToView(req, order) });
});

// POST /api/admin/orders/bulk  - move many orders to a new status at once.
export const bulkUpdateOrders = asyncHandler(async (req, res) => {
  const { ids, action } = req.body;

  if (!Array.isArray(ids) || ids.length === 0) {
    res.status(400);
    throw new Error("Order IDs are required");
  }

  // The target status must be a valid forward status.
  const targetStatus = action?.status;
  if (!targetStatus || !ADMIN_FORWARD_STATUSES.includes(targetStatus)) {
    res.status(400);
    throw new Error("Valid bulk action status is required");
  }

  let updated = 0;
  let skipped = 0;

  // Go through each order id and update it if the change is allowed.
  for (const id of ids) {
    const order = await Order.findById(id);
    if (!order || !canTransition(order.status, targetStatus)) {
      skipped++;
      continue;
    }

    order.status = targetStatus;
    order.trackingHistory.push({
      status: targetStatus,
      note: `Bulk update to ${targetStatus}`,
    });

    // Same delivered handling as the single update.
    if (targetStatus === "delivered") {
      order.deliveredAt = new Date();
      if (order.paymentMethod === "cod" && !order.isPaid) {
        order.isPaid = true;
        order.paidAt = new Date();
      }
    }

    await order.save();
    updated++;
  }

  res.json({ updated, skipped, total: ids.length });
});

// GET /api/admin/returns  - list all return-related orders.
export const getReturnRequests = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    status: { $in: ["return_requested", "return_approved", "return_rejected", "returned"] },
  })
    .populate("user", "name email")
    .sort({ "returnInfo.requestedAt": -1 });

  res.json({ orders: orders.map((o) => orderToView(req, o)) });
});

// GET /api/admin/users  - list all users.
export const getAllUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ isDeleted: { $ne: true } })
    .select("-cart -wishlist -refreshTokens")
    .sort({ createdAt: -1 });
  res.json({ users });
});

// PUT /api/admin/users/:id/status  - activate or suspend a user.
export const updateUserStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;

  if (!["active", "suspended"].includes(status)) {
    res.status(400);
    throw new Error("Invalid status");
  }

  const user = await User.findById(req.params.id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  // An admin cannot suspend their own account.
  if (user._id.toString() === req.user._id.toString() && status === "suspended") {
    res.status(400);
    throw new Error("You cannot suspend yourself");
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

// PUT /api/admin/users/:id/role  - change a user's role.
export const updateUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;

  if (!["user", "admin"].includes(role)) {
    res.status(400);
    throw new Error("Invalid role");
  }

  const user = await User.findById(req.params.id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  // An admin cannot demote their own account.
  if (user._id.toString() === req.user._id.toString() && role !== "admin") {
    res.status(400);
    throw new Error("You cannot demote yourself");
  }

  user.role = role;
  await user.save();
  res.json({ message: "Role updated", user: { _id: user._id, role: user.role } });
});

// DELETE /api/admin/users/:id  - soft-delete a user.
export const deleteUser = asyncHandler(async (req, res) => {
  // An admin cannot delete their own account.
  if (req.params.id === req.user._id.toString()) {
    res.status(400);
    throw new Error("You cannot delete yourself");
  }

  const user = await User.findById(req.params.id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  // Mark as deleted and suspended, and clear their sessions.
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

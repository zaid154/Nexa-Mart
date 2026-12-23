import asyncHandler from "express-async-handler";
import Order from "../models/order.js";
import Product from "../models/product.js";
import User from "../models/user.js";
import { canTransition, isValidTrackingUrl, ORDER_STATUSES } from "../services/order.js";
import { toPlain, throwHttpError, orderToView } from "../utils/orderView.js";

const FORWARD_STATUSES = ["confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered"];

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

const markDelivered = (order) => {
  order.deliveredAt = new Date();
  if (order.paymentMethod === "cod" && !order.isPaid) {
    order.isPaid = true;
    order.paidAt = new Date();
  }
};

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

export const getStats = asyncHandler(async (req, res) => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const notDeleted = { isDeleted: { $ne: true } };

  const [users, products, orders, revenueAgg, lowStock, recentOrders, pendingOrders, salesChart, ordersByStatus] =
    await Promise.all([
      User.countDocuments(notDeleted),
      Product.countDocuments(notDeleted),
      Order.countDocuments(),
      Order.aggregate([{ $match: { isPaid: true } }, { $group: { _id: null, total: { $sum: "$totalPrice" } } }]),
      Product.countDocuments({ countInStock: { $lte: 5 }, ...notDeleted }),
      Order.find().sort({ createdAt: -1 }).limit(5).populate("user", "name email"),
      Order.countDocuments({ status: { $in: ["pending", "confirmed", "processing"] } }),
      Order.aggregate([
        { $match: { createdAt: { $gte: since }, isPaid: true } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, revenue: { $sum: "$totalPrice" }, orders: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);

  res.json({
    users,
    products,
    orders,
    revenue: revenueAgg[0]?.total || 0,
    lowStock,
    pendingOrders,
    recentOrders,
    salesChart,
    ordersByStatus,
  });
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
    if (/^[a-f0-9]{6,24}$/i.test(term)) filter.$or.push({ _id: { $regex: term, $options: "i" } });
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

export const getAllOrders = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const filter = await buildAdminOrderFilter(req.query);
  const pageNumber = Math.max(1, Number(page));
  const perPage = Math.min(100, Number(limit));

  const [orders, total] = await Promise.all([
    Order.find(filter).populate("user", "name email").sort({ createdAt: -1 }).skip((pageNumber - 1) * perPage).limit(perPage),
    Order.countDocuments(filter),
  ]);

  res.json({
    orders: orders.map((order) => orderToView(req, order)),
    page: pageNumber,
    pages: Math.ceil(total / perPage),
    total,
  });
});

export const getOrderByIdAdmin = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).populate("user", "name email").populate("adminNotes.author", "name");
  if (!order) throwHttpError(res, 404, "Order not found");
  res.json({ order: orderToView(req, order) });
});

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, note, shipment } = req.body;
  if (!ORDER_STATUSES.includes(status)) throwHttpError(res, 400, "Invalid order status");
  if (!FORWARD_STATUSES.includes(status)) throwHttpError(res, 400, "Status cannot be set directly");

  const order = await findOrderOrFail(res, req.params.id);
  if (!canTransition(order.status, status)) throwHttpError(res, 400, `Cannot change status from ${order.status} to ${status}`);

  try {
    applyShipment(order, shipment);
  } catch (err) {
    res.status(err.statusCode || 400);
    throw err;
  }

  if (status === "shipped" && !order.shipment?.shippedAt) {
    order.shipment = { ...toPlain(order.shipment), shippedAt: new Date() };
  }

  order.status = status;
  order.trackingHistory.push({ status, note: buildStatusHistoryNote(status, note, order.shipment) });
  if (status === "delivered") markDelivered(order);

  await order.save();
  res.json({ order: orderToView(req, order) });
});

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
    const parts = [order.shipment?.courierName, order.shipment?.trackingNumber && `AWB: ${order.shipment.trackingNumber}`].filter(Boolean);
    order.trackingHistory.push({ status: order.status, note: parts.length ? `Tracking updated (${parts.join(" · ")})` : "Shipment details updated" });
    await order.save();
  }

  res.json({ order: orderToView(req, order) });
});

export const updatePaymentStatus = asyncHandler(async (req, res) => {
  const order = await findOrderOrFail(res, req.params.id);
  const isPaid = Boolean(req.body.isPaid);

  order.isPaid = isPaid;
  order.paidAt = isPaid ? new Date() : undefined;
  order.trackingHistory.push({ status: order.status, note: isPaid ? "Payment marked as received" : "Payment marked as unpaid" });

  await order.save();
  res.json({ order: orderToView(req, order) });
});

export const addOrderNote = asyncHandler(async (req, res) => {
  const note = req.body.note?.trim();
  if (!note) throwHttpError(res, 400, "Note is required");

  const order = await findOrderOrFail(res, req.params.id);
  order.adminNotes.push({ note, author: req.user._id });
  await order.save();
  await order.populate("adminNotes.author", "name");

  res.json({ order: orderToView(req, order) });
});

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

export const getAllUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ isDeleted: { $ne: true } }).select("-cart -wishlist -refreshTokens").sort({ createdAt: -1 });
  res.json({ users });
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!["active", "suspended"].includes(status)) throwHttpError(res, 400, "Invalid status");

  const user = await findUserOrFail(res, req.params.id);
  if (user._id.toString() === req.user._id.toString() && status === "suspended") {
    throwHttpError(res, 400, "You cannot suspend yourself");
  }

  user.status = status;
  await user.save();
  res.json({ message: "Status updated", user: { _id: user._id, status: user.status } });
});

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

export const deleteUser = asyncHandler(async (req, res) => {
  if (req.params.id === req.user._id.toString()) throwHttpError(res, 400, "You cannot delete yourself");

  const user = await findUserOrFail(res, req.params.id);
  user.isDeleted = true;
  user.deletedAt = new Date();
  user.status = "suspended";
  user.refreshTokens = [];
  await user.save();
  res.json({ message: "User removed" });
});

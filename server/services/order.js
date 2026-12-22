import Product from "../models/product.js";

export const ORDER_STATUSES = [
  "pending", "confirmed", "processing", "packed", "shipped",
  "out_for_delivery", "delivered", "cancelled", "return_requested",
  "return_approved", "return_rejected", "returned",
];

export const REFUND_STATUSES = ["none", "pending", "initiated", "processing", "completed", "failed"];

export const RETURN_REASONS = [
  "Defective product",
  "Wrong item received",
  "Not as described",
  "Changed my mind",
  "Other",
];

const ALLOWED_TRANSITIONS = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: ["return_requested"],
  return_requested: ["return_approved", "return_rejected"],
  return_approved: ["returned"],
  cancelled: [],
  return_rejected: [],
  returned: [],
};

const CANCELLABLE_STATUSES = ["pending", "confirmed", "processing", "packed"];

export const canTransition = (from, to) => (ALLOWED_TRANSITIONS[from] || []).includes(to);
export const canCancel = (status) => CANCELLABLE_STATUSES.includes(status);
export const canReturn = (status) => status === "delivered";

export const isValidTrackingUrl = (url) => {
  if (!url) return true;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
};

const syncStockStatus = (product, opts) => {
  if (product.countInStock <= 0 && product.status === "active") {
    return Product.updateOne({ _id: product._id, countInStock: { $lte: 0 }, status: "active" }, { $set: { status: "out_of_stock", isActive: false } }, opts);
  }
  if (product.countInStock > 0 && product.status === "out_of_stock") {
    return Product.updateOne({ _id: product._id, countInStock: { $gt: 0 }, status: "out_of_stock" }, { $set: { status: "active", isActive: true } }, opts);
  }
  return null;
};

// Uses conditional $gte decrement per item and compensates prior items on failure.
export const adjustStock = async (order, direction, session = null) => {
  const isReduce = direction === "reduce";
  if (isReduce ? order.stockReduced : !order.stockReduced) return;

  const opts = session ? { new: true, session } : { new: true };
  const writeOpts = session ? { session } : {};
  const done = [];

  try {
    for (const item of order.items) {
      const qty = Number(item.quantity);
      const filter = isReduce
        ? { _id: item.product, isDeleted: { $ne: true }, countInStock: { $gte: qty } }
        : { _id: item.product };
      const updated = await Product.findOneAndUpdate(filter, { $inc: { countInStock: isReduce ? -qty : qty } }, opts);

      if (isReduce && !updated) {
        const err = new Error(`Insufficient stock for "${item.name}"`);
        err.statusCode = 400;
        throw err;
      }
      if (isReduce) done.push({ product: item.product, qty });
      if (updated) await syncStockStatus(updated, writeOpts);
    }
  } catch (err) {
    for (const prev of done) {
      const restored = await Product.findOneAndUpdate({ _id: prev.product }, { $inc: { countInStock: prev.qty } }, opts);
      if (restored) await syncStockStatus(restored, writeOpts);
    }
    throw err;
  }

  order.stockReduced = isReduce;
};

export const buildReturnImageUrls = (req, order) => {
  const images = order.returnInfo?.images || [];
  return images.map(
    (img) => `${req.protocol}://${req.get("host")}/api/orders/${order._id}/return-image/${img._id}`
  );
};

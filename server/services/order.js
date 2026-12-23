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

// Checks whether an order can legally move from `from` status to `to` status.
export const canTransition = (from, to) => (ALLOWED_TRANSITIONS[from] || []).includes(to);
export const canCancel = (status) => CANCELLABLE_STATUSES.includes(status);
export const canReturn = (status) => status === "delivered";

// Allows empty URLs or valid http/https courier tracking links only (blocks javascript: etc.).
export const isValidTrackingUrl = (url) => {
  if (!url) return true;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
};

// Keeps product.status ("active" vs "out_of_stock") in sync with countInStock.
const syncStockStatus = (product, opts) => {
  if (product.countInStock <= 0 && product.status === "active") {
    return Product.updateOne({ _id: product._id, countInStock: { $lte: 0 }, status: "active" }, { $set: { status: "out_of_stock", isActive: false } }, opts);
  }
  if (product.countInStock > 0 && product.status === "out_of_stock") {
    return Product.updateOne({ _id: product._id, countInStock: { $gt: 0 }, status: "out_of_stock" }, { $set: { status: "active", isActive: true } }, opts);
  }
  return null;
};

// Atomically increments/decrements a single product's stock (enforcing countInStock >= qty when reducing).
const updateItemStock = async (productId, delta, requireStock, opts, writeOpts) => {
  const filter = requireStock
    ? { _id: productId, isDeleted: { $ne: true }, countInStock: { $gte: Math.abs(delta) } }
    : { _id: productId };

  const updated = await Product.findOneAndUpdate(filter, { $inc: { countInStock: delta } }, opts);
  if (updated) await syncStockStatus(updated, writeOpts);
  return updated;
};

const rollbackStock = async (doneItems, opts, writeOpts) => {
  for (const prev of doneItems) {
    await updateItemStock(prev.product, prev.qty, false, opts, writeOpts);
  }
};

// Uses conditional $gte decrement per item and rolls back prior items on failure.
export const adjustStock = async (order, direction, session = null) => {
  const isReducing = direction === "reduce";

  // Skip if stock is already in the requested state.
  if (isReducing && order.stockReduced) return;
  if (!isReducing && !order.stockReduced) return;

  const findOptions = session ? { new: true, session } : { new: true };
  const writeOptions = session ? { session } : {};
  const updatedItems = [];

  try {
    for (const item of order.items) {
      const quantity = Number(item.quantity);
      const stockChange = isReducing ? -quantity : quantity;

      const updatedProduct = await updateItemStock(
        item.product,
        stockChange,
        isReducing,
        findOptions,
        writeOptions
      );

      if (isReducing && !updatedProduct) {
        const error = new Error(`Insufficient stock for "${item.name}"`);
        error.statusCode = 400;
        throw error;
      }

      if (isReducing) {
        updatedItems.push({ product: item.product, qty: quantity });
      }
    }
  } catch (error) {
    await rollbackStock(updatedItems, findOptions, writeOptions);
    throw error;
  }

  order.stockReduced = isReducing;
};

export const buildReturnImageUrls = (req, order) => {
  const images = order.returnInfo?.images || [];
  return images.map(
    (img) => `${req.protocol}://${req.get("host")}/api/orders/${order._id}/return-image/${img._id}`
  );
};

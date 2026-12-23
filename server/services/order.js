import Product from "../models/product.js";

export const ORDER_STATUSES = [
  "pending", "confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered", "cancelled",
];

const ALLOWED_TRANSITIONS = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: [],
  cancelled: [],
};

const CANCELLABLE_STATUSES = ["pending", "confirmed", "processing", "packed"];

export const canTransition = (from, to) => (ALLOWED_TRANSITIONS[from] || []).includes(to);
export const canCancel = (status) => CANCELLABLE_STATUSES.includes(status);

export const isValidTrackingUrl = (url) => {
  if (!url) return true;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
};

// Keep product.status ("active" vs "out_of_stock") synced with countInStock
const syncStockStatus = (product, opts) => {
  if (product.countInStock <= 0 && product.status === "active") {
    return Product.updateOne(
      { _id: product._id, countInStock: { $lte: 0 }, status: "active" },
      { $set: { status: "out_of_stock", isActive: false } },
      opts
    );
  }
  if (product.countInStock > 0 && product.status === "out_of_stock") {
    return Product.updateOne(
      { _id: product._id, countInStock: { $gt: 0 }, status: "out_of_stock" },
      { $set: { status: "active", isActive: true } },
      opts
    );
  }
  return null;
};

// Atomically update stock; when reducing, require countInStock >= quantity to prevent overselling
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

export const adjustStock = async (order, direction, session = null) => {
  const isReducing = direction === "reduce";
  if (isReducing && order.stockReduced) return;
  if (!isReducing && !order.stockReduced) return;

  const findOptions = session ? { new: true, session } : { new: true };
  const writeOptions = session ? { session } : {};
  const updatedItems = [];

  try {
    for (const item of order.items) {
      const quantity = Number(item.quantity);
      const stockChange = isReducing ? -quantity : quantity;
      const updatedProduct = await updateItemStock(item.product, stockChange, isReducing, findOptions, writeOptions);

      if (isReducing && !updatedProduct) {
        const error = new Error(`Insufficient stock for "${item.name}"`);
        error.statusCode = 400;
        throw error;
      }
      if (isReducing) updatedItems.push({ product: item.product, qty: quantity });
    }
  } catch (error) {
    await rollbackStock(updatedItems, findOptions, writeOptions);
    throw error;
  }

  order.stockReduced = isReducing;
};

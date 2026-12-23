import { buildImageUrls } from "./productView.js";

export const toPlain = (value) => (value?.toObject ? value.toObject() : value ? { ...value } : {});

export const throwHttpError = (res, statusCode, message) => {
  res.status(statusCode);
  throw new Error(message);
};

export const getDirectProductImage = (product) => {
  const first = product?.images?.[0];
  if (!first) return product?.image || "";
  return typeof first === "string" ? first : first.url || product?.image || "";
};

// Normalize order items and price fields for frontend responses
export const orderToView = (req, order) => {
  const raw = toPlain(order);
  const items = (raw.items || []).map((item) => {
    const populated = item.product && typeof item.product === "object" && item.product._id ? item.product : null;
    const productId = populated ? populated._id : item.product;
    const image = item.image || (populated && buildImageUrls(req, populated)[0]) || getDirectProductImage(populated) || null;
    return { ...item, product: productId, productId, image };
  });

  const totalPrice = raw.totalPrice ?? raw.totalAmount ?? 0;
  const itemsPrice = raw.itemsPrice ?? raw.subtotal ?? 0;
  const shippingPrice = raw.shippingPrice ?? raw.shippingFee ?? 0;
  const discountPrice = raw.discountPrice ?? raw.discount ?? 0;

  return {
    ...raw,
    items,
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

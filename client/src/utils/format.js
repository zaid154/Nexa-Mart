export const formatINR = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount || 0);

export const formatDate = (date) =>
  new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export const formatShortDate = (date) => {
  if (!date) return "";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? String(date)
    : parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

export const formatCompactINR = (amount) => {
  const value = amount || 0;
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${Math.round(value / 1000)}k`;
  return `₹${value}`;
};

export const formatDateTime = (date) =>
  new Date(date).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const PRODUCT_STATUS_LABELS = {
  active: "Active",
  draft: "Draft",
  out_of_stock: "Out of stock",
};

export const productStatusLabel = (status) => PRODUCT_STATUS_LABELS[status] || String(status || "—");

const STATUS_LABELS = {
  pending: "Pending",
  placed: "Confirmed",
  confirmed: "Confirmed",
  processing: "Processing",
  packed: "Packed",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const statusLabel = (status) => STATUS_LABELS[status] || status;

const STATUS_TONES = {
  pending: "warning",
  placed: "success",
  confirmed: "success",
  processing: "info",
  packed: "info",
  shipped: "transit",
  out_for_delivery: "transit",
  delivered: "success",
  cancelled: "danger",
};

const TONE_BADGE = {
  warning: "badge-warning",
  info: "badge-info",
  transit: "badge-transit",
  success: "badge-success",
  danger: "badge-danger",
};

const TONE_DOT = {
  warning: "bg-amber-500",
  info: "bg-blue-600",
  transit: "bg-copper-500",
  success: "bg-green-600",
  danger: "bg-red-600",
};

export const statusBadgeClass = (status) => TONE_BADGE[STATUS_TONES[status] || "info"];
export const statusDotClass = (status) => TONE_DOT[STATUS_TONES[status] || "info"];

export const paymentMethodLabel = (method) => (method === "cod" ? "Cash on Delivery" : "Online (Razorpay)");

const CANCELLABLE = ["pending", "placed", "confirmed", "processing", "packed"];

export const orderActions = (order) => ({
  canCancel: CANCELLABLE.includes(order.status),
  canPay: order.paymentMethod === "razorpay" && !order.isPaid && order.status === "pending",
});

export const ADMIN_FORWARD_STATUSES = [
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "out_for_delivery",
  "delivered",
];

import "./product.js";
import mongoose from "mongoose";
import { ORDER_STATUSES, REFUND_STATUSES } from "../services/order.js";

const { ObjectId } = mongoose.Schema.Types;

const orderSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },

    items: [
      {
        _id: false,
        product: { type: ObjectId, ref: "Product", required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
        image: { type: String, default: "" },
        quantity: { type: Number, required: true, min: 1 },
      },
    ],

    shippingAddress: {
      fullName: String,
      phone: String,
      line1: String,
      line2: String,
      city: String,
      state: String,
      postalCode: String,
      country: { type: String, default: "India" },
    },

    // Pricing
    itemsPrice: { type: Number, required: true, default: 0 },
    shippingPrice: { type: Number, required: true, default: 0 },
    taxPrice: { type: Number, required: true, default: 0 },
    discountPrice: { type: Number, required: true, default: 0 },
    couponCode: { type: String, default: "" },
    totalPrice: { type: Number, required: true, default: 0 },

    // Payment
    paymentMethod: { type: String, enum: ["razorpay", "cod"], default: "razorpay" },
    isPaid: { type: Boolean, default: false },
    paidAt: Date,
    paymentResult: {
      razorpayOrderId: String,
      razorpayPaymentId: String,
      razorpaySignature: String,
      status: String,
    },

    // Order Status & Tracking
    status: { type: String, enum: ORDER_STATUSES, default: "pending" },
    stockReduced: { type: Boolean, default: false },
    trackingHistory: [
      {
        _id: false,
        status: { type: String, required: true },
        note: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    deliveredAt: Date,

    // Courier Shipment
    shipment: {
      courierName: { type: String, trim: true, default: "" },
      trackingNumber: { type: String, trim: true, default: "" },
      trackingUrl: { type: String, trim: true, default: "" },
      estimatedDelivery: Date,
      shippedAt: Date,
    },

    // Returns & Refunds
    returnInfo: {
      reason: String,
      description: String,
      images: [{ data: { type: Buffer, required: true }, contentType: { type: String, required: true } }],
      requestedAt: Date,
      processedAt: Date,
      adminNote: String,
    },
    refund: {
      status: { type: String, enum: REFUND_STATUSES, default: "none" },
      amount: { type: Number, default: 0 },
      reason: String,
      transactionId: String,
      notes: String,
      initiatedAt: Date,
      completedAt: Date,
    },

    adminNotes: [
      {
        note: { type: String, required: true },
        author: { type: ObjectId, ref: "User", required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],

    // Prevents duplicate orders on client retry.
    idempotencyKey: { type: String },
  },
  { timestamps: true }
);

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);

const Order = mongoose.model("Order", orderSchema);
export default Order;

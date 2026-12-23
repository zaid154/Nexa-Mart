// Product review schema — automatically recalculates Product.rating & numReviews on save/delete.

import mongoose from "mongoose";
import Product from "./product.js";

const { ObjectId } = mongoose.Schema.Types;

const reviewSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: "Product", required: true },
    user: { type: ObjectId, ref: "User", required: true },
    name: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "" },
  },
  { timestamps: true }
);

// One review per user per product.
reviewSchema.index({ product: 1, user: 1 }, { unique: true });

// Calculates average rating and total review count, then updates the Product document.
reviewSchema.statics.recalcProductRating = async function (productId) {
  const [stats] = await this.aggregate([
    { $match: { product: new mongoose.Types.ObjectId(productId) } },
    { $group: { _id: "$product", numReviews: { $sum: 1 }, avgRating: { $avg: "$rating" } } },
  ]);

  const { numReviews = 0, avgRating = 0 } = stats || {};
  await Product.findByIdAndUpdate(productId, {
    numReviews,
    rating: Math.round(avgRating * 10) / 10,
  });
};

reviewSchema.post("save", function () {
  this.constructor.recalcProductRating(this.product);
});

reviewSchema.post("findOneAndDelete", function (doc) {
  if (doc) doc.constructor.recalcProductRating(doc.product);
});

const Review = mongoose.model("Review", reviewSchema);
export default Review;

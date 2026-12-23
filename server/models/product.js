import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Product name is required"], trim: true },
    slug: { type: String, lowercase: true, index: true },
    sku: { type: String, unique: true, sparse: true, trim: true },
    brand: { type: String, trim: true },
    category: { type: String, required: [true, "Category is required"], trim: true },
    description: { type: String, default: "" },
    price: { type: Number, required: [true, "Price is required"], min: 0 },
    mrp: { type: Number, min: 0 },
    countInStock: { type: Number, required: true, default: 0, min: 0 },
    status: { type: String, enum: ["active", "draft", "out_of_stock"], default: "active" },

    images: [
      {
        url: String,
        publicId: String,
        data: Buffer,
        contentType: String,
        attributes: { type: Map, of: String, default: {} },
        width: Number,
        height: Number,
        srcset: String,
        srcsetAvif: String,
      },
    ],

    specs: { type: Map, of: String, default: {} },
    attributes: { type: Map, of: String, default: {} },
    benefits: {
      type: [String],
      default: [
        "Free delivery in 3–5 business days",
        "1 year manufacturer warranty",
        "7-day easy returns",
        "100% secure payment",
      ],
    },
    rating: { type: Number, default: 0 },
    numReviews: { type: Number, default: 0 },
    isFeatured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: Date,
  },
  { timestamps: true }
);

productSchema.index({ name: "text", description: "text", brand: "text", category: "text" });
productSchema.index({ status: 1, category: 1 });
productSchema.index({ name: 1, brand: 1 });
productSchema.index({ isDeleted: 1, status: 1, createdAt: -1 });
productSchema.index({ category: 1, price: 1 });

const makeSlug = (name) => {
  const cleanName = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${cleanName}-${suffix}`;
};

// Auto-generates slug and keeps status/isActive synced with stock before saving.
productSchema.pre("save", function (next) {
  if (this.isModified("name") || !this.slug) this.slug = makeSlug(this.name);

  if (this.status !== "draft") {
    this.status = this.countInStock > 0 ? "active" : "out_of_stock";
  }

  this.isActive = this.status === "active";
  next();
});

const Product = mongoose.model("Product", productSchema);
export default Product;

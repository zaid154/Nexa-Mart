import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const { ObjectId } = mongoose.Schema.Types;

const addressFields = {
  label: { type: String, default: "Home" },
  fullName: String,
  phone: String,
  line1: String,
  line2: String,
  city: String,
  state: String,
  postalCode: String,
  country: { type: String, default: "India" },
  isDefault: { type: Boolean, default: false },
};

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Name is required"], trim: true },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please provide a valid email"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters"],
      select: false,
    },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    isVerified: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "suspended"], default: "active" },

    cart: [
      {
        _id: false,
        product: { type: ObjectId, ref: "Product", required: true },
        quantity: { type: Number, required: true, default: 1, min: 1 },
      },
    ],
    wishlist: [{ type: ObjectId, ref: "Product" }],
    address: addressFields,
    addresses: [addressFields],
    refreshTokens: [
      {
        tokenHash: { type: String, required: true },
        expiresAt: { type: Date, required: true },
      },
    ],

    isDeleted: { type: Boolean, default: false },
    deletedAt: Date,
  },
  { timestamps: true }
);

userSchema.index({ status: 1, isDeleted: 1 });

// Hashes password with bcrypt before saving (only when modified).
userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.matchPassword = function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

const User = mongoose.model("User", userSchema);
export default User;

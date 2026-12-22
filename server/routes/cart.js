import express from "express";
import { getCart, addToCart, updateCartItem, removeFromCart, clearCart } from "../controllers/cart.js";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  addToCartSchema,
  updateCartItemSchema,
  cartProductParamSchema,
} from "../validators/api.js";

const router = express.Router();

router.use(protect);
router.get("/", getCart);
router.post("/", validate(addToCartSchema), addToCart);
router.delete("/", clearCart);
router.put("/:productId", validate(updateCartItemSchema), updateCartItem);
router.delete("/:productId", validate(cartProductParamSchema), removeFromCart);

export default router;

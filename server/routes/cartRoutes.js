import express from "express";
import { getCart, addToCart, updateCartItem, removeFromCart, clearCart } from "../controllers/cartController.js";
import { protect } from "../middleware/authMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import {
  addToCartSchema,
  updateCartItemSchema,
  cartProductParamSchema,
} from "../validators/apiValidators.js";

const router = express.Router();

router.use(protect);
router.get("/", getCart);
router.post("/", validate(addToCartSchema), addToCart);
router.delete("/", clearCart);
router.put("/:productId", validate(updateCartItemSchema), updateCartItem);
router.delete("/:productId", validate(cartProductParamSchema), removeFromCart);

export default router;

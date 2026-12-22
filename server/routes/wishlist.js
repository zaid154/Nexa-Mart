import express from "express";
import { getWishlist, addToWishlist, removeFromWishlist } from "../controllers/wishlist.js";
import { protect } from "../middleware/auth.js";

const router = express.Router();

router.use(protect);
router.get("/", getWishlist);
router.post("/", addToWishlist);
router.delete("/:productId", removeFromWishlist);

export default router;

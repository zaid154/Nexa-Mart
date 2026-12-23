import express from "express";
import { createOrder, getMyOrders, getOrderById, cancelOrder, trackOrder } from "../controllers/order.js";
import { protect } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { createOrderSchema, orderIdParamSchema } from "../validators/order.js";

const router = express.Router();

router.use(protect);
router.post("/", validate(createOrderSchema), createOrder);
router.get("/my", getMyOrders);
router.get("/:id", validate(orderIdParamSchema), getOrderById);
router.get("/:id/tracking", validate(orderIdParamSchema), trackOrder);
router.put("/:id/cancel", validate(orderIdParamSchema), cancelOrder);

export default router;

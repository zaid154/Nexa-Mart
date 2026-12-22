import express from "express";
import {
  createOrder, getMyOrders, getOrderById, cancelOrder,
  requestReturn, getReturnImage, getReturnReasons, trackOrder
} from "../controllers/order.js";
import { protect } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";
import { validate } from "../middleware/validate.js";
import { createOrderSchema, orderIdParamSchema } from "../validators/order.js";

const router = express.Router();

router.use(protect);
router.get("/return-reasons", getReturnReasons);
router.post("/", validate(createOrderSchema), createOrder);
router.get("/my", getMyOrders);
router.get("/:id", validate(orderIdParamSchema), getOrderById);
router.get("/:id/tracking", validate(orderIdParamSchema), trackOrder);
router.put("/:id/cancel", validate(orderIdParamSchema), cancelOrder);
router.post("/:id/return", validate(orderIdParamSchema), upload.array("images", 3), requestReturn);
router.get("/:id/return-image/:imageId", validate(orderIdParamSchema), getReturnImage);

export default router;

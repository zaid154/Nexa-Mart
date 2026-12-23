import express from "express";
import {
  getStats, exportOrders, exportProducts,
  getAllOrders, getOrderByIdAdmin, updateOrderStatus, updateOrderShipment, updatePaymentStatus,
  addOrderNote, bulkUpdateOrders,
  getAllUsers, updateUserRole, updateUserStatus, deleteUser,
} from "../controllers/admin.js";
import { protect, admin } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { orderIdParamSchema } from "../validators/order.js";
import {
  updateOrderStatusSchema,
  updateShipmentSchema,
  updatePaymentStatusSchema,
  addOrderNoteSchema,
  bulkUpdateOrdersSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
} from "../validators/api.js";

const router = express.Router();

router.use(protect, admin);

// Dashboard stats & CSV exports
router.get("/stats", getStats);
router.get("/export/orders", exportOrders);
router.get("/export/products", exportProducts);

// Order management
router.get("/orders", getAllOrders);
router.get("/orders/:id", validate(orderIdParamSchema), getOrderByIdAdmin);
router.post("/orders/bulk", validate(bulkUpdateOrdersSchema), bulkUpdateOrders);
router.put("/orders/:id/status", validate(updateOrderStatusSchema), updateOrderStatus);
router.put("/orders/:id/shipment", validate(updateShipmentSchema), updateOrderShipment);
router.put("/orders/:id/payment", validate(updatePaymentStatusSchema), updatePaymentStatus);
router.post("/orders/:id/notes", validate(addOrderNoteSchema), addOrderNote);

// User management
router.get("/users", getAllUsers);
router.put("/users/:id/role", validate(updateUserRoleSchema), updateUserRole);
router.put("/users/:id/status", validate(updateUserStatusSchema), updateUserStatus);
router.delete("/users/:id", validate(orderIdParamSchema), deleteUser);

export default router;

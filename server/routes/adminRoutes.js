import express from "express";
import {
  getStats, getLogs, exportOrders, exportProducts,
  getAllOrders, getOrderByIdAdmin, updateOrderStatus, updateOrderShipment, updatePaymentStatus,
  approveReturn, rejectReturn, updateRefund, processRazorpayRefund,
  addOrderNote, bulkUpdateOrders, getReturnRequests,
  getAllUsers, updateUserRole, updateUserStatus, deleteUser
} from "../controllers/adminController.js";
import { protect, admin } from "../middleware/authMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import { orderIdParamSchema } from "../validators/orderValidators.js";
import {
  updateOrderStatusSchema,
  updateShipmentSchema,
  updatePaymentStatusSchema,
  adminNoteBodySchema,
  updateRefundSchema,
  razorpayRefundSchema,
  addOrderNoteSchema,
  bulkUpdateOrdersSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
} from "../validators/apiValidators.js";

const router = express.Router();

router.use(protect, admin);

// Dashboard stats & exports
router.get("/stats", getStats);
router.get("/logs", getLogs);
router.get("/export/orders", exportOrders);
router.get("/export/products", exportProducts);

// Order management & returns
router.get("/orders", getAllOrders);
router.get("/orders/:id", validate(orderIdParamSchema), getOrderByIdAdmin);
router.post("/orders/bulk", validate(bulkUpdateOrdersSchema), bulkUpdateOrders);
router.put("/orders/:id/status", validate(updateOrderStatusSchema), updateOrderStatus);
router.put("/orders/:id/shipment", validate(updateShipmentSchema), updateOrderShipment);
router.put("/orders/:id/payment", validate(updatePaymentStatusSchema), updatePaymentStatus);
router.put("/orders/:id/return/approve", validate(adminNoteBodySchema), approveReturn);
router.put("/orders/:id/return/reject", validate(adminNoteBodySchema), rejectReturn);
router.put("/orders/:id/refund", validate(updateRefundSchema), updateRefund);
router.post("/orders/:id/refund/razorpay", validate(razorpayRefundSchema), processRazorpayRefund);
router.post("/orders/:id/notes", validate(addOrderNoteSchema), addOrderNote);
router.get("/returns", getReturnRequests);

// User management
router.get("/users", getAllUsers);
router.put("/users/:id/role", validate(updateUserRoleSchema), updateUserRole);
router.put("/users/:id/status", validate(updateUserStatusSchema), updateUserStatus);
router.delete("/users/:id", validate(orderIdParamSchema), deleteUser);

export default router;

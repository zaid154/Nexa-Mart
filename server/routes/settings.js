import express from "express";
import { getSettings, getPublicSettings, getInvoiceSettings, updateSettings, sendTestEmail } from "../controllers/settings.js";
import { protect, admin } from "../middleware/auth.js";

const router = express.Router();

router.get("/public", getPublicSettings);
router.get("/invoice", getInvoiceSettings);
router.get("/", protect, admin, getSettings);
router.put("/", protect, admin, updateSettings);
router.post("/test-email", protect, admin, sendTestEmail);

export default router;

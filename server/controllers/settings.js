import asyncHandler from "express-async-handler";
import Settings from "../models/settings.js";
import { sendMail } from "../services/email.js";
import { logActivity } from "../utils/logger.js";
import { isValidRazorpayKeyId } from "../config/razorpay.js";

const NUMERIC_LIMITS = {
  taxRatePercent: [0, 100],
  shippingFee: [0, 100000],
  freeShippingThreshold: [0, 10000000],
  deliveryDaysMin: [0, 60],
  deliveryDaysMax: [0, 60],
  emiMonths: [1, 60],
  returnWindowDays: [0, 365],
  lowStockThreshold: [0, 10000],
  assuredMinRating: [0, 5],
};

const mask = (settings) => {
  const obj = settings?.toObject ? settings.toObject() : { ...settings };
  if (obj.smtp?.pass) obj.smtp.pass = "********";
  if (obj.api?.razorpayKeySecret) obj.api.razorpayKeySecret = "********";
  if (obj.api?.razorpayWebhookSecret) obj.api.razorpayWebhookSecret = "********";
  return obj;
};

export const getSettings = asyncHandler(async (req, res) => {
  res.json({ settings: mask(await Settings.getSingleton()) });
});

export const getPublicSettings = asyncHandler(async (req, res) => {
  const s = await Settings.getSingleton();
  res.json({
    site: { name: s.site.name, supportEmail: s.site.supportEmail },
    social: s.social,
    storefront: s.storefront,
    commerce: s.commerce,
    homepage: s.homepage,
    productPage: s.productPage,
    search: s.search,
  });
});

export const getInvoiceSettings = asyncHandler(async (req, res) => {
  const c = (await Settings.getSingleton()).company;
  res.json({
    company: { name: c.name, address: c.address, gstin: c.gstin, gstRate: c.gstRate ?? 18 },
    signature: c.signature || "",
  });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const s = await Settings.getSingleton();
  const { smtp, emailTemplates, site, company, security, api, social, storefront, commerce, homepage, productPage, search } = req.body;

  if (smtp) {
    for (const k of ["host", "secure", "user", "from"]) if (smtp[k] !== undefined) s.smtp[k] = smtp[k];
    if (smtp.port !== undefined) s.smtp.port = Number(smtp.port);
    if (smtp.pass && smtp.pass !== "********") s.smtp.pass = smtp.pass;
  }

  for (const [key, val] of Object.entries({ emailTemplates, site, company, security, social })) {
    if (val) Object.assign(s[key], val);
  }

  if (api) {
    if (api.razorpayKeyId !== undefined) {
      const keyId = String(api.razorpayKeyId).trim();
      if (keyId && !isValidRazorpayKeyId(keyId)) {
        res.status(400);
        throw new Error("Razorpay Key ID must look like rzp_test_xxxx or rzp_live_xxxx. Leave blank to use server .env.");
      }
      s.api.razorpayKeyId = keyId;
    }
    if (api.razorpayKeySecret && api.razorpayKeySecret !== "********") s.api.razorpayKeySecret = api.razorpayKeySecret;
    if (api.razorpayWebhookSecret && api.razorpayWebhookSecret !== "********") s.api.razorpayWebhookSecret = api.razorpayWebhookSecret;
  }

  if (storefront) {
    s.storefront = s.storefront || {};
    if (Array.isArray(storefront.productBenefits)) s.storefront.productBenefits = storefront.productBenefits.filter((b) => typeof b === "string" && b.trim()).slice(0, 8);
    for (const k of ["footerTagline", "footerCredit", "footerAddress"]) if (typeof storefront[k] === "string") s.storefront[k] = storefront[k];
    s.markModified("storefront");
  }

  if (commerce) {
    for (const [k, [min, max]] of Object.entries(NUMERIC_LIMITS)) {
      if (commerce[k] === undefined) continue;
      const n = Number(commerce[k]);
      if (!Number.isNaN(n)) s.commerce[k] = Math.min(Math.max(n, min), max);
    }
    for (const k of ["sellerName", "currency"]) if (typeof commerce[k] === "string") s.commerce[k] = commerce[k];
    for (const k of ["codEnabled", "onlinePaymentEnabled"]) if (commerce[k] !== undefined) s.commerce[k] = Boolean(commerce[k]);
    s.markModified("commerce");
  }

  if (homepage) {
    for (const k of ["categoryTiles", "heroSlides", "promoTiles", "collections", "trustBadges"]) {
      if (Array.isArray(homepage[k])) s.homepage[k] = homepage[k];
    }
    if (homepage.couponStrip) Object.assign(s.homepage.couponStrip, homepage.couponStrip);
    s.markModified("homepage");
  }

  if (productPage) {
    for (const k of ["offers", "serviceBadges"]) if (Array.isArray(productPage[k])) s.productPage[k] = productPage[k];
    s.markModified("productPage");
  }

  if (search) {
    if (Array.isArray(search.popularSearches)) s.search.popularSearches = search.popularSearches.filter((x) => typeof x === "string" && x.trim()).slice(0, 12);
    if (typeof search.placeholder === "string") s.search.placeholder = search.placeholder;
    s.markModified("search");
  }

  await s.save();
  await logActivity({ type: "admin_action", actor: req.user._id, action: "settings_updated", meta: { sections: Object.keys(req.body) }, ip: req.ip });
  res.json({ settings: mask(s), message: "Settings saved" });
});

export const sendTestEmail = asyncHandler(async (req, res) => {
  const { to } = req.body;
  if (!to) { res.status(400); throw new Error("Recipient email is required"); }
  await sendMail({ to, subject: "NexaMart — Test email", html: "<p>This is a test email from NexaMart admin settings. SMTP is working correctly.</p>" });
  res.json({ message: `Test email sent to ${to}` });
});

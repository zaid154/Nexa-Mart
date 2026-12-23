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

// Masks secret fields (SMTP password and Razorpay secrets) before sending settings to the admin UI.
const maskSecrets = (settings) => {
  const obj = settings?.toObject ? settings.toObject() : { ...settings };
  if (obj.smtp?.pass) obj.smtp.pass = "********";
  if (obj.api?.razorpayKeySecret) obj.api.razorpayKeySecret = "********";
  if (obj.api?.razorpayWebhookSecret) obj.api.razorpayWebhookSecret = "********";
  return obj;
};

const applySmtpSettings = (settings, smtp) => {
  for (const field of ["host", "secure", "user", "from"]) {
    if (smtp[field] !== undefined) settings.smtp[field] = smtp[field];
  }
  if (smtp.port !== undefined) settings.smtp.port = Number(smtp.port);
  if (smtp.pass && smtp.pass !== "********") settings.smtp.pass = smtp.pass;
};

const applyApiSettings = (settings, api, res) => {
  if (api.razorpayKeyId !== undefined) {
    const keyId = String(api.razorpayKeyId).trim();
    if (keyId && !isValidRazorpayKeyId(keyId)) {
      res.status(400);
      throw new Error("Razorpay Key ID must look like rzp_test_xxxx or rzp_live_xxxx. Leave blank to use server .env.");
    }
    settings.api.razorpayKeyId = keyId;
  }
  if (api.razorpayKeySecret && api.razorpayKeySecret !== "********") settings.api.razorpayKeySecret = api.razorpayKeySecret;
  if (api.razorpayWebhookSecret && api.razorpayWebhookSecret !== "********") {
    settings.api.razorpayWebhookSecret = api.razorpayWebhookSecret;
  }
};

const applyCommerceSettings = (settings, commerce) => {
  for (const [field, [min, max]] of Object.entries(NUMERIC_LIMITS)) {
    if (commerce[field] === undefined) continue;
    const num = Number(commerce[field]);
    if (!Number.isNaN(num)) settings.commerce[field] = Math.min(Math.max(num, min), max);
  }
  for (const field of ["sellerName", "currency"]) {
    if (typeof commerce[field] === "string") settings.commerce[field] = commerce[field];
  }
  for (const field of ["codEnabled", "onlinePaymentEnabled"]) {
    if (commerce[field] !== undefined) settings.commerce[field] = Boolean(commerce[field]);
  }
  settings.markModified("commerce");
};

export const getSettings = asyncHandler(async (req, res) => {
  res.json({ settings: maskSecrets(await Settings.getSingleton()) });
});

export const getPublicSettings = asyncHandler(async (req, res) => {
  const settings = await Settings.getSingleton();
  res.json({
    site: { name: settings.site.name, supportEmail: settings.site.supportEmail },
    social: settings.social,
    storefront: settings.storefront,
    commerce: settings.commerce,
    homepage: settings.homepage,
    productPage: settings.productPage,
    search: settings.search,
  });
});

export const getInvoiceSettings = asyncHandler(async (req, res) => {
  const company = (await Settings.getSingleton()).company;
  res.json({
    company: { name: company.name, address: company.address, gstin: company.gstin, gstRate: company.gstRate ?? 18 },
    signature: company.signature || "",
  });
});

// Updates one or more settings sections from the admin panel.
export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await Settings.getSingleton();
  const { smtp, emailTemplates, site, company, security, api, social, storefront, commerce, homepage, productPage, search } = req.body;

  if (smtp) applySmtpSettings(settings, smtp);
  for (const [section, values] of Object.entries({ emailTemplates, site, company, security, social })) {
    if (values) Object.assign(settings[section], values);
  }
  if (api) applyApiSettings(settings, api, res);
  if (commerce) applyCommerceSettings(settings, commerce);

  if (storefront) {
    settings.storefront = settings.storefront || {};
    if (Array.isArray(storefront.productBenefits)) {
      settings.storefront.productBenefits = storefront.productBenefits.filter((b) => typeof b === "string" && b.trim()).slice(0, 8);
    }
    for (const field of ["footerTagline", "footerCredit", "footerAddress"]) {
      if (typeof storefront[field] === "string") settings.storefront[field] = storefront[field];
    }
    settings.markModified("storefront");
  }

  if (homepage) {
    for (const field of ["categoryTiles", "heroSlides", "promoTiles", "collections", "trustBadges"]) {
      if (Array.isArray(homepage[field])) settings.homepage[field] = homepage[field];
    }
    if (homepage.couponStrip) Object.assign(settings.homepage.couponStrip, homepage.couponStrip);
    settings.markModified("homepage");
  }

  if (productPage) {
    for (const field of ["offers", "serviceBadges"]) {
      if (Array.isArray(productPage[field])) settings.productPage[field] = productPage[field];
    }
    settings.markModified("productPage");
  }

  if (search) {
    if (Array.isArray(search.popularSearches)) {
      settings.search.popularSearches = search.popularSearches.filter((term) => typeof term === "string" && term.trim()).slice(0, 12);
    }
    if (typeof search.placeholder === "string") settings.search.placeholder = search.placeholder;
    settings.markModified("search");
  }

  await settings.save();
  await logActivity({
    type: "admin_action",
    actor: req.user._id,
    action: "settings_updated",
    meta: { sections: Object.keys(req.body) },
    ip: req.ip,
  });

  res.json({ settings: maskSecrets(settings), message: "Settings saved" });
});

export const sendTestEmail = asyncHandler(async (req, res) => {
  const { to } = req.body;
  if (!to) { res.status(400); throw new Error("Recipient email is required"); }
  await sendMail({ to, subject: "NexaMart — Test email", html: "<p>This is a test email from NexaMart admin settings. SMTP is working correctly.</p>" });
  res.json({ message: `Test email sent to ${to}` });
});

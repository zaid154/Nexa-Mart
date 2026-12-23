import nodemailer from "nodemailer";
import Settings from "../models/settings.js";

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const BREVO_SENDERS_URL = "https://api.brevo.com/v3/senders";
const SMTP_TIMEOUT_MS = 10000;
const BREVO_TIMEOUT_MS = 10000;
const DEFAULT_BREVO_SENDER = "zaidm1323@gmail.com";
const CLOUD_ENV_VARS = ["RENDER", "RENDER_SERVICE_ID", "HEROKU", "DYNO", "RAILWAY_ENVIRONMENT", "FLY_APP_NAME", "VERCEL"];

let cachedBrevoSender = null;

const isCloudHosted = () => CLOUD_ENV_VARS.some((envVar) => Boolean(process.env[envVar]));

const renderTemplate = (template = "", vars = {}) => {
  let html = template;
  for (const [key, value] of Object.entries(vars)) {
    html = html.replaceAll(`{{${key}}}`, value ?? "");
  }
  return html;
};

const stripHtml = (html = "") =>
  String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const getEmailConfig = async () => {
  const settings = await Settings.getSingleton();
  const smtp = settings.smtp || {};
  return {
    host: (smtp.host || process.env.SMTP_HOST || "").trim(),
    port: smtp.port || Number(process.env.SMTP_PORT) || 587,
    secure: smtp.secure ?? (process.env.SMTP_SECURE === "true"),
    user: (smtp.user || process.env.SMTP_USER || "").trim(),
    pass: (smtp.pass || process.env.SMTP_PASS || "").trim(),
    from: (smtp.from || process.env.SMTP_FROM || process.env.SMTP_USER || "").trim(),
    brevoKey: (process.env.BREVO_API_KEY || "").trim(),
    brevoSender: (process.env.BREVO_SENDER_EMAIL || "").trim(),
    siteName: (settings.site?.name || "NexaMart").trim(),
    templates: settings.emailTemplates || {},
    otpExpiryMin: settings.security?.otpExpiryMin || Number(process.env.OTP_EXPIRES_MIN) || 10,
  };
};

// Resolves a verified Brevo sender email (cached for 30 min) so Brevo does not silently drop mail.
const resolveBrevoSender = async (config) => {
  if (config.brevoSender) return config.brevoSender;

  const now = Date.now();
  if (cachedBrevoSender && cachedBrevoSender.apiKey === config.brevoKey && cachedBrevoSender.expiresAt > now) {
    return cachedBrevoSender.email;
  }

  const fallbackSender = (process.env.ADMIN_EMAIL || DEFAULT_BREVO_SENDER).trim();

  try {
    const res = await fetch(BREVO_SENDERS_URL, {
      headers: { accept: "application/json", "api-key": config.brevoKey },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return fallbackSender;

    const data = await res.json().catch(() => ({}));
    const activeSenders = (data?.senders || []).filter((s) => s.active && s.email);
    const preferred = activeSenders.find((s) => !s.email.toLowerCase().endsWith("@gmail.com")) || activeSenders[0];
    if (!preferred?.email) return fallbackSender;

    const resolved = preferred.email.trim();
    cachedBrevoSender = { apiKey: config.brevoKey, email: resolved, expiresAt: now + 30 * 60 * 1000 };
    return resolved;
  } catch (err) {
    console.warn("[email] Could not query Brevo /v3/senders:", err.message);
    return fallbackSender;
  }
};

const sendViaBrevo = async (config, { to, subject, text, html }) => {
  const senderEmail = await resolveBrevoSender(config);
  const res = await fetch(BREVO_API_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": config.brevoKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender: { name: config.siteName || "NexaMart", email: senderEmail },
      to: [{ email: to.trim() }],
      subject,
      textContent: text || stripHtml(html),
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
  });

  if (!res.ok) {
    cachedBrevoSender = null;
    const detail = await res.text().catch(() => "");
    throw new Error(`Brevo rejected email (${res.status}): ${detail}`);
  }

  const data = await res.json().catch(() => ({}));
  console.log(`[email] Delivered via Brevo API to ${to} (from: ${senderEmail}, id: ${data?.messageId || "ok"})`);
};

const createSmtpTransport = (config) => {
  const isGmail =
    config.host === "smtp.gmail.com" || (config.user && config.user.toLowerCase().endsWith("@gmail.com"));

  const baseOptions = {
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: 15000,
  };

  if (isGmail) return nodemailer.createTransport({ service: "gmail", ...baseOptions });
  return nodemailer.createTransport({ host: config.host, port: config.port, secure: config.secure, ...baseOptions });
};

const sendViaSmtp = async (config, { to, subject, text, html }) => {
  const transport = createSmtpTransport(config);
  const info = await transport.sendMail({
    from: config.from || `${config.siteName || "NexaMart"} <${config.user}>`,
    to: to.trim(),
    subject,
    text: text || stripHtml(html),
    html,
  });
  console.log(`[email] Delivered via SMTP to ${to} (${info.messageId})`);
};

// Sends email using Brevo first on cloud hosts (where SMTP ports are often blocked), with SMTP fallback.
export const sendMail = async (mail) => {
  const config = await getEmailConfig();
  const channels = isCloudHosted() ? ["brevo", "smtp"] : ["smtp", "brevo"];
  const errors = [];

  for (const channel of channels) {
    const canUseBrevo = channel === "brevo" && config.brevoKey;
    const canUseSmtp = channel === "smtp" && config.host && config.user && config.pass;
    if (!canUseBrevo && !canUseSmtp) continue;

    try {
      if (canUseBrevo) await sendViaBrevo(config, mail);
      else await sendViaSmtp(config, mail);
      return;
    } catch (err) {
      const label = canUseBrevo ? "Brevo" : "SMTP";
      console.error(`[email] ${label} failed for ${mail.to}:`, err.message);
      errors.push(`${label} (${err.message})`);
    }
  }

  throw new Error(
    errors.length > 0
      ? `Email delivery failed: ${errors.join("; ")}`
      : "No valid email transport configured (set BREVO_API_KEY or SMTP settings)."
  );
};

export const sendOtpEmail = async ({ to, name, otp, purpose = "verify" }) => {
  const config = await getEmailConfig();
  const isReset = purpose === "reset";
  const template = isReset ? config.templates.resetPassword : config.templates.otp;
  const subject = `${config.siteName} — ${isReset ? "Password reset code" : "Verify your email"}`;
  const html = renderTemplate(template, { name: name || "there", otp, expiry: config.otpExpiryMin });
  const text = isReset
    ? `Hi ${name || "there"}, use this code to reset your ${config.siteName} password: ${otp}. It expires in ${config.otpExpiryMin} minutes.`
    : `Hi ${name || "there"}, your ${config.siteName} verification code is: ${otp}. It expires in ${config.otpExpiryMin} minutes.`;

  await sendMail({ to, subject, text, html });
};

export const sendOtpEmailInBackground = (options) => {
  sendOtpEmail(options).catch((err) =>
    console.error(`[email] Failed to send ${options.purpose || "verify"} OTP to ${options.to}:`, err.message)
  );
};

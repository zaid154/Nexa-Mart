import crypto from "crypto";
import asyncHandler from "express-async-handler";
import User from "../models/user.js";
import Otp from "../models/otp.js";
import Settings from "../models/settings.js";
import { sendOtpEmail, sendOtpEmailInBackground } from "../services/email.js";
import {
  generateAccessToken,
  generateRefreshToken,
  parseRefreshToken,
  hashToken,
  getRefreshCookieOptions,
  REFRESH_COOKIE,
} from "../services/token.js";
import { logActivity } from "../utils/logger.js";

const generateOtpCode = () => {
  const len = Number(process.env.OTP_LENGTH) || 6;
  return String(crypto.randomInt(0, 10 ** len)).padStart(len, "0");
};

const getOtpExpiryMin = async () => {
  try {
    const s = await Settings.getSingleton();
    return s.security.otpExpiryMin || Number(process.env.OTP_EXPIRES_MIN) || 10;
  } catch {
    return Number(process.env.OTP_EXPIRES_MIN) || 10;
  }
};

const sanitizeUser = (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  isVerified: u.isVerified,
  status: u.status,
  address: u.address,
  addresses: u.addresses,
});

const strongPassword = (p) => (!p || p.length < 6 ? "Password must be at least 6 characters" : null);
const normEmail = (e) => String(e || "").toLowerCase().trim();

const OTP_ERR = {
  expired: "OTP has expired",
  max_attempts: "Too many attempts. Request a new OTP.",
};

const issueSession = async (user, res) => {
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id.toString());
  await User.updateOne(
    { _id: user._id },
    { $push: { refreshTokens: { $each: [{ tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) }], $slice: -5 } } }
  );
  res.cookie(REFRESH_COOKIE, refreshToken, getRefreshCookieOptions());
  return accessToken;
};

export const registerUser = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) { res.status(400); throw new Error("Please provide name, email and password"); }
  const pwdErr = strongPassword(password);
  if (pwdErr) { res.status(400); throw new Error(pwdErr); }

  const normalized = normEmail(email);
  const exists = await User.findOne({ email: normalized, isDeleted: { $ne: true } });
  if (exists) {
    if (exists.isVerified) { res.status(400); throw new Error("User with this email already exists. Please log in."); }
    Object.assign(exists, { name, password });
    await exists.save();
    const code = generateOtpCode();
    await Otp.createOtp(normalized, code, "verify", await getOtpExpiryMin());
    sendOtpEmailInBackground({ to: normalized, name, otp: code, purpose: "verify" });
    return res.status(200).json({ message: "Account already exists but is unverified. We sent a new verification code.", email, requiresVerification: true });
  }

  const user = await User.create({ name, email: normalized, password, isVerified: false });
  const code = generateOtpCode();
  await Otp.createOtp(normalized, code, "verify", await getOtpExpiryMin());
  sendOtpEmailInBackground({ to: normalized, name, otp: code, purpose: "verify" });
  await logActivity({ type: "auth", actor: user._id, action: "register", meta: { email }, ip: req.ip });
  res.status(201).json({ message: "Account created. Please verify your email with the OTP sent.", email, requiresVerification: true });
});

export const verifyOtp = asyncHandler(async (req, res) => {
  const { email, code } = req.body;
  if (!email || !code) { res.status(400); throw new Error("Email and OTP code are required"); }
  const normalized = normEmail(email);
  const otp = await Otp.findOne({ email: normalized, purpose: "verify" });
  if (!otp) { res.status(400); throw new Error("OTP not found or expired. Request a new one."); }

  const result = await otp.verifyCode(code);
  if (!result.ok) { res.status(400); throw new Error(OTP_ERR[result.reason] || "Invalid OTP"); }

  const user = await User.findOne({ email: normalized });
  if (!user) { res.status(404); throw new Error("User not found"); }

  user.isVerified = true;
  await otp.deleteOne();
  await User.updateOne({ _id: user._id }, { $set: { isVerified: true } });
  const token = await issueSession(user, res);
  await logActivity({ type: "auth", actor: user._id, action: "email_verified", ip: req.ip });
  res.json({ user: sanitizeUser(user), token, message: "Email verified successfully" });
});

export const resendOtp = asyncHandler(async (req, res) => {
  const { email, purpose = "verify" } = req.body;
  if (!email) { res.status(400); throw new Error("Email is required"); }
  const normalized = normEmail(email);
  const user = await User.findOne({ email: normalized });
  if (!user) { res.status(404); throw new Error("User not found"); }
  if (purpose === "verify" && user.isVerified) { res.status(400); throw new Error("Email is already verified"); }

  const code = generateOtpCode();
  await Otp.createOtp(normalized, code, purpose, await getOtpExpiryMin());
  await sendOtpEmail({ to: normalized, name: user.name, otp: code, purpose: purpose === "reset" ? "reset" : "verify" });
  res.json({ message: "OTP sent to your email" });
});

export const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: normEmail(email), isDeleted: { $ne: true } }).select("+password");
  if (!user || !(await user.matchPassword(password))) {
    await logActivity({ type: "security", action: "login_failed", meta: { email }, ip: req.ip });
    res.status(401);
    throw new Error("Invalid email or password");
  }
  if (!user.isVerified) {
    const code = generateOtpCode();
    await Otp.createOtp(user.email, code, "verify", await getOtpExpiryMin());
    sendOtpEmailInBackground({ to: user.email, name: user.name, otp: code, purpose: "verify" });
    return res.status(403).json({ message: "Please verify your email before logging in. A new OTP has been sent.", requiresVerification: true, email: user.email });
  }
  if (user.status === "suspended") { res.status(403); throw new Error("Your account has been suspended. Contact support."); }

  const token = await issueSession(user, res);
  await logActivity({ type: "login", actor: user._id, action: "login_success", ip: req.ip });
  res.json({ user: sanitizeUser(user), token });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email) { res.status(400); throw new Error("Email is required"); }
  const normalized = normEmail(email);
  const user = await User.findOne({ email: normalized, isDeleted: { $ne: true } });
  if (user) {
    const code = generateOtpCode();
    await Otp.createOtp(normalized, code, "reset", await getOtpExpiryMin());
    // Send in background so response time does not reveal whether email exists.
    sendOtpEmailInBackground({ to: normalized, name: user.name, otp: code, purpose: "reset" });
  }
  res.json({ message: "If that email exists, a reset code has been sent" });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { email, code, password } = req.body;
  if (!email || !code || !password) { res.status(400); throw new Error("Email, code and new password are required"); }
  const pwdErr = strongPassword(password);
  if (pwdErr) { res.status(400); throw new Error(pwdErr); }

  const normalized = normEmail(email);
  const otp = await Otp.findOne({ email: normalized, purpose: "reset" });
  if (!otp) { res.status(400); throw new Error("Reset code not found or expired"); }
  const result = await otp.verifyCode(code);
  if (!result.ok) { res.status(400); throw new Error(result.reason === "expired" ? "Code has expired" : "Invalid code"); }

  const user = await User.findOne({ email: normalized }).select("+password");
  if (!user) { res.status(404); throw new Error("User not found"); }

  user.password = password;
  user.refreshTokens = [];
  await otp.deleteOne();
  await user.save();
  await logActivity({ type: "auth", actor: user._id, action: "password_reset", ip: req.ip });
  res.json({ message: "Password reset successfully. You can now log in." });
});

export const refreshToken = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) return res.status(200).json({ success: true, loggedIn: false, token: null, user: null });

  const { userId } = parseRefreshToken(token);
  if (!userId) { res.status(401); throw new Error("Invalid refresh token"); }

  const hashed = hashToken(token);
  const user = await User.findOneAndUpdate(
    { _id: userId, isDeleted: { $ne: true }, refreshTokens: { $elemMatch: { tokenHash: hashed, expiresAt: { $gt: new Date() } } } },
    { $pull: { refreshTokens: { tokenHash: hashed } } },
    { new: true }
  );
  if (!user) { res.status(401); throw new Error("Invalid refresh token"); }
  if (user.status === "suspended") { res.status(403); throw new Error("Account suspended"); }

  res.json({ token: await issueSession(user, res) });
});

export const logoutUser = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (token && req.user) {
    const hashed = hashToken(token);
    await User.updateOne(
      { _id: req.user._id },
      { $pull: { refreshTokens: { $or: [{ tokenHash: hashed }, { expiresAt: { $lte: new Date() } }] } } }
    );
  }
  res.clearCookie(REFRESH_COOKIE, getRefreshCookieOptions());
  res.json({ message: "Logged out" });
});

export const getProfile = asyncHandler(async (req, res) => res.json({ user: sanitizeUser(req.user) }));

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+password");
  if (!user) { res.status(404); throw new Error("User not found"); }
  const { name, password, address, addresses } = req.body;
  if (name) user.name = name;
  if (password) {
    const pwdErr = strongPassword(password);
    if (pwdErr) { res.status(400); throw new Error(pwdErr); }
    user.password = password;
  }
  if (address) user.address = address;
  if (addresses) user.addresses = addresses;
  res.json({ user: sanitizeUser(await user.save()) });
});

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

const OTP_ERROR_MESSAGES = {
  expired: "OTP has expired",
  max_attempts: "Too many attempts. Request a new OTP.",
};

const throwHttpError = (res, statusCode, message) => {
  res.status(statusCode);
  throw new Error(message);
};

const normalizeEmail = (email) => String(email || "").toLowerCase().trim();

const validatePassword = (password) => {
  if (!password || password.length < 6) {
    return "Password must be at least 6 characters";
  }
  return null;
};

// Strips sensitive fields (like password and refreshTokens) before sending user data to the client.
const sanitizeUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  isVerified: user.isVerified,
  status: user.status,
  address: user.address,
  addresses: user.addresses,
});

const generateOtpCode = () => {
  const length = Number(process.env.OTP_LENGTH) || 6;
  return String(crypto.randomInt(0, 10 ** length)).padStart(length, "0");
};

const getOtpExpiryMinutes = async () => {
  try {
    const settings = await Settings.getSingleton();
    return settings.security.otpExpiryMin || Number(process.env.OTP_EXPIRES_MIN) || 10;
  } catch {
    return Number(process.env.OTP_EXPIRES_MIN) || 10;
  }
};

// Generates a fresh OTP, stores it in MongoDB, and emails it (in background by default).
const createAndSendOtp = async ({ email, name, purpose, waitForSend = false }) => {
  const code = generateOtpCode();
  const expiryMinutes = await getOtpExpiryMinutes();
  await Otp.createOtp(email, code, purpose, expiryMinutes);

  const mailOptions = { to: email, name, otp: code, purpose };
  if (waitForSend) {
    await sendOtpEmail(mailOptions);
  } else {
    sendOtpEmailInBackground(mailOptions);
  }
};

// Issues a short-lived access token and stores a hashed refresh token in an httpOnly cookie (max 5 active sessions).
const issueSession = async (user, res) => {
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id.toString());
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await User.updateOne(
    { _id: user._id },
    { $push: { refreshTokens: { $each: [{ tokenHash: hashToken(refreshToken), expiresAt }], $slice: -5 } } }
  );

  res.cookie(REFRESH_COOKIE, refreshToken, getRefreshCookieOptions());
  return accessToken;
};

// Registers a new user (or re-sends OTP if an unverified account already exists) and emails a verification code.
export const registerUser = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) throwHttpError(res, 400, "Please provide name, email and password");

  const passwordError = validatePassword(password);
  if (passwordError) throwHttpError(res, 400, passwordError);

  const normalizedEmail = normalizeEmail(email);
  const existingUser = await User.findOne({ email: normalizedEmail, isDeleted: { $ne: true } });

  if (existingUser) {
    if (existingUser.isVerified) {
      throwHttpError(res, 400, "User with this email already exists. Please log in.");
    }
    existingUser.name = name;
    existingUser.password = password;
    await existingUser.save();

    await createAndSendOtp({ email: normalizedEmail, name, purpose: "verify" });
    return res.status(200).json({
      message: "Account already exists but is unverified. We sent a new verification code.",
      email,
      requiresVerification: true,
    });
  }

  const user = await User.create({ name, email: normalizedEmail, password, isVerified: false });
  await createAndSendOtp({ email: normalizedEmail, name, purpose: "verify" });
  await logActivity({ type: "auth", actor: user._id, action: "register", meta: { email }, ip: req.ip });

  res.status(201).json({
    message: "Account created. Please verify your email with the OTP sent.",
    email,
    requiresVerification: true,
  });
});

// Verifies the email OTP, marks the account verified, and logs the user in.
export const verifyOtp = asyncHandler(async (req, res) => {
  const { email, code } = req.body;
  if (!email || !code) throwHttpError(res, 400, "Email and OTP code are required");

  const normalizedEmail = normalizeEmail(email);
  const otp = await Otp.findOne({ email: normalizedEmail, purpose: "verify" });
  if (!otp) throwHttpError(res, 400, "OTP not found or expired. Request a new one.");

  const result = await otp.verifyCode(code);
  if (!result.ok) throwHttpError(res, 400, OTP_ERROR_MESSAGES[result.reason] || "Invalid OTP");

  const user = await User.findOne({ email: normalizedEmail });
  if (!user) throwHttpError(res, 404, "User not found");

  user.isVerified = true;
  await otp.deleteOne();
  await User.updateOne({ _id: user._id }, { $set: { isVerified: true } });

  const token = await issueSession(user, res);
  await logActivity({ type: "auth", actor: user._id, action: "email_verified", ip: req.ip });
  res.json({ user: sanitizeUser(user), token, message: "Email verified successfully" });
});

// Resends an email verification or password-reset OTP.
export const resendOtp = asyncHandler(async (req, res) => {
  const { email, purpose = "verify" } = req.body;
  if (!email) throwHttpError(res, 400, "Email is required");

  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ email: normalizedEmail });
  if (!user) throwHttpError(res, 404, "User not found");
  if (purpose === "verify" && user.isVerified) throwHttpError(res, 400, "Email is already verified");

  const normalizedPurpose = purpose === "reset" ? "reset" : "verify";
  await createAndSendOtp({ email: normalizedEmail, name: user.name, purpose: normalizedPurpose, waitForSend: true });
  res.json({ message: "OTP sent to your email" });
});

// Authenticates email/password, blocks unverified/suspended accounts, and issues access + refresh tokens.
export const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: normalizeEmail(email), isDeleted: { $ne: true } }).select("+password");

  if (!user || !(await user.matchPassword(password))) {
    await logActivity({ type: "security", action: "login_failed", meta: { email }, ip: req.ip });
    throwHttpError(res, 401, "Invalid email or password");
  }

  if (!user.isVerified) {
    await createAndSendOtp({ email: user.email, name: user.name, purpose: "verify" });
    return res.status(403).json({
      message: "Please verify your email before logging in. A new OTP has been sent.",
      requiresVerification: true,
      email: user.email,
    });
  }

  if (user.status === "suspended") {
    throwHttpError(res, 403, "Your account has been suspended. Contact support.");
  }

  const token = await issueSession(user, res);
  await logActivity({ type: "login", actor: user._id, action: "login_success", ip: req.ip });
  res.json({ user: sanitizeUser(user), token });
});

// Sends a password-reset OTP without leaking whether the email is registered.
export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email) throwHttpError(res, 400, "Email is required");

  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ email: normalizedEmail, isDeleted: { $ne: true } });
  if (user) {
    // Send in background so response time does not reveal whether email exists.
    await createAndSendOtp({ email: normalizedEmail, name: user.name, purpose: "reset" });
  }

  res.json({ message: "If that email exists, a reset code has been sent" });
});

// Verifies the reset OTP, updates the password, and revokes all active refresh tokens.
export const resetPassword = asyncHandler(async (req, res) => {
  const { email, code, password } = req.body;
  if (!email || !code || !password) throwHttpError(res, 400, "Email, code and new password are required");

  const passwordError = validatePassword(password);
  if (passwordError) throwHttpError(res, 400, passwordError);

  const normalizedEmail = normalizeEmail(email);
  const otp = await Otp.findOne({ email: normalizedEmail, purpose: "reset" });
  if (!otp) throwHttpError(res, 400, "Reset code not found or expired");

  const result = await otp.verifyCode(code);
  if (!result.ok) {
    throwHttpError(res, 400, result.reason === "expired" ? "Code has expired" : "Invalid code");
  }

  const user = await User.findOne({ email: normalizedEmail }).select("+password");
  if (!user) throwHttpError(res, 404, "User not found");

  user.password = password;
  user.refreshTokens = [];
  await otp.deleteOne();
  await user.save();

  await logActivity({ type: "auth", actor: user._id, action: "password_reset", ip: req.ip });
  res.json({ message: "Password reset successfully. You can now log in." });
});

// Rotates the httpOnly refresh token and returns a new short-lived access token.
export const refreshToken = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) return res.status(200).json({ success: true, loggedIn: false, token: null, user: null });

  const { userId } = parseRefreshToken(token);
  if (!userId) throwHttpError(res, 401, "Invalid refresh token");

  const tokenHash = hashToken(token);
  const user = await User.findOneAndUpdate(
    {
      _id: userId,
      isDeleted: { $ne: true },
      refreshTokens: { $elemMatch: { tokenHash, expiresAt: { $gt: new Date() } } },
    },
    { $pull: { refreshTokens: { tokenHash } } },
    { new: true }
  );

  if (!user) throwHttpError(res, 401, "Invalid refresh token");
  if (user.status === "suspended") throwHttpError(res, 403, "Account suspended");

  res.json({ token: await issueSession(user, res) });
});

// Removes the current refresh token from the DB and clears the refresh cookie.
export const logoutUser = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (token && req.user) {
    const tokenHash = hashToken(token);
    await User.updateOne(
      { _id: req.user._id },
      { $pull: { refreshTokens: { $or: [{ tokenHash }, { expiresAt: { $lte: new Date() } }] } } }
    );
  }
  res.clearCookie(REFRESH_COOKIE, getRefreshCookieOptions());
  res.json({ message: "Logged out" });
});

export const getProfile = asyncHandler(async (req, res) => res.json({ user: sanitizeUser(req.user) }));

// Updates the logged-in user's name, password, or saved shipping addresses.
export const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+password");
  if (!user) throwHttpError(res, 404, "User not found");

  const { name, password, address, addresses } = req.body;
  if (name) user.name = name;
  if (password) {
    const passwordError = validatePassword(password);
    if (passwordError) throwHttpError(res, 400, passwordError);
    user.password = password;
  }
  if (address) user.address = address;
  if (addresses) user.addresses = addresses;

  const updatedUser = await user.save();
  res.json({ user: sanitizeUser(updatedUser) });
});

import jwt from "jsonwebtoken";
import asyncHandler from "express-async-handler";
import User from "../models/user.js";

export const protect = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401);
    throw new Error("Not authorized, no token");
  }

  const token = authHeader.split(" ")[1];

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    res.status(401);
    throw new Error(err.name === "TokenExpiredError" ? "Token expired" : "Not authorized, token failed");
  }

  const user = await User.findOne({ _id: decoded.id, isDeleted: { $ne: true } }).select("-password");
  if (!user) {
    res.status(401);
    throw new Error("Not authorized, user not found");
  }
  if (user.status === "suspended") {
    res.status(403);
    throw new Error("Account suspended");
  }

  req.user = user;
  next();
});

export const admin = (req, res, next) => {
  if (req.user && req.user.role === "admin") return next();
  res.status(403);
  throw new Error("Not authorized as admin");
};

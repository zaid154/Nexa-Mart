import { logError } from "../utils/logger.js";

const resolveErrorDetails = (err, initialStatus) => {
  if (err.name === "CastError" && err.kind === "ObjectId") {
    return { statusCode: 404, message: "Resource not found" };
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0];
    return { statusCode: 400, message: `Duplicate value for field: ${field}` };
  }
  if (err.name === "ValidationError") {
    const message = Object.values(err.errors).map((e) => e.message).join(", ");
    return { statusCode: 400, message };
  }
  if (err.name === "JsonWebTokenError") return { statusCode: 401, message: "Invalid token" };
  if (err.name === "TokenExpiredError") return { statusCode: 401, message: "Token expired" };
  if (err.name === "MulterError") {
    return { statusCode: 400, message: err.code === "LIMIT_FILE_SIZE" ? "File too large" : err.message };
  }
  if (err.type === "payment") return { statusCode: 402, message: err.message || "Payment error" };

  return { statusCode: initialStatus, message: err.message || "Server Error" };
};

export const notFound = (req, res, next) => {
  res.status(404);
  next(new Error(`Not Found - ${req.originalUrl}`));
};

export const errorHandler = async (err, req, res, next) => {
  const initialStatus = res.statusCode && res.statusCode !== 200 ? res.statusCode : 500;
  const { statusCode, message } = resolveErrorDetails(err, initialStatus);

  if (statusCode >= 500 || statusCode === 401) {
    await logError(err, req);
  }

  res.status(statusCode).json({
    success: false,
    message,
    stack: process.env.NODE_ENV === "production" ? undefined : err.stack,
  });
};

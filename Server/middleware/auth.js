const jwt = require("jsonwebtoken");
const User = require("../models/user");

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Requires a valid token: "Authorization: Bearer <token>"
const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "Log in to continue." });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Your session has expired. Log in again." });
  }

  const user = await User.findById(payload.id);
  if (!user || !user.isActive) {
    return res.status(401).json({ message: "Your account is not active. Log in again." });
  }

  req.user = user;
  next();
});

// Use after protect: only admins get through
const adminOnly = (req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ message: "Only admins can do this." });
  }
  next();
};

module.exports = { protect, adminOnly, asyncHandler };
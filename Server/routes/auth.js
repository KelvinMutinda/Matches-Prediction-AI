const express = require("express");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const User = require("../models/user");
const { protect, asyncHandler } = require("../middleware/auth");

const router = express.Router();

// Slows down password guessing: 10 attempts per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many attempts. Wait 15 minutes and try again." },
});

const signToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });

// Turns 07XXXXXXXX / 01XXXXXXXX into +2547XXXXXXXX so the same number can't register twice
const normalisePhone = (phone = "") => {
  const p = phone.trim().replace(/\s+/g, "");
  return p.startsWith("0") ? `+254${p.slice(1)}` : p;
};

// POST /api/auth/register
router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const { firstName, lastName, email, phone, password } = req.body;

    if (!firstName || !lastName || !email || !phone || !password) {
      return res.status(400).json({ message: "Fill in all fields." });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: "Password must be at least 8 characters." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = normalisePhone(phone);

    const existing = await User.findOne({ $or: [{ email: cleanEmail }, { phone: cleanPhone }] });
    if (existing) {
      const field = existing.email === cleanEmail ? "email" : "phone number";
      return res.status(409).json({ message: `An account with this ${field} already exists.` });
    }

    // role is never taken from the request, so nobody can register as admin
    const user = await User.create({
      firstName,
      lastName,
      email: cleanEmail,
      phone: cleanPhone,
      password,
    });

    res.status(201).json({ message: "Account created.", user });
  })
);

// POST /api/auth/login
router.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Enter your email and password." });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+password");

    // Same message for wrong email or wrong password, so emails can't be guessed
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: "Incorrect email or password." });
    }
    if (!user.isActive) {
      return res.status(403).json({ message: "This account has been deactivated." });
    }

    user.lastLogin = new Date();
    await user.save({ validateBeforeSave: false });

    res.json({ token: signToken(user), user });
  })
);

// GET /api/auth/me  (used by the frontend to check a saved session)
router.get("/me", protect, (req, res) => {
  res.json({ user: req.user });
});

// POST /api/auth/forgot-password
// Always gives the same answer, whether or not the email exists.
// TODO: create a reset token and email the link (e.g. with Nodemailer) once email is set up.
router.post(
  "/forgot-password",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: "Enter your email." });
    }
    res.json({ message: "If an account exists for this email, a reset link has been sent." });
  })
);

module.exports = router;
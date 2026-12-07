const express = require("express");
const Match = require("../models/match");
const { protect, adminOnly, asyncHandler } = require("../middleware/auth");

const router = express.Router();

// Fields an admin is allowed to set when creating or editing a match
const EDITABLE = ["league", "season", "kickoff", "venue", "home", "away", "odds", "prediction", "isPublished", "status"];

const pick = (body) =>
  Object.fromEntries(EDITABLE.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));

const notFound = (res) => res.status(404).json({ message: "Match not found." });

// Lets public requests through; everything else must be an admin
const publicOrAdmin = (isPublic) => (req, res, next) =>
  isPublic(req) ? next() : protect(req, res, () => adminOnly(req, res, next));

// GET /api/matches
//  ?published=true                 public list for the Home page
//  ?published=true&upcoming=true   only matches from today onwards
//  no "published" param            admin only: every match, drafts included
router.get(
  "/",
  publicOrAdmin((req) => req.query.published === "true"),
  asyncHandler(async (req, res) => {
    const filter = {};
    const upcoming = req.query.upcoming === "true";

    if (req.query.published === "true") filter.isPublished = true;

    if (upcoming) {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      filter.kickoff = { $gte: startOfToday };
      filter.status = { $in: ["scheduled", "live"] };
    }

    if (req.query.league) filter.league = String(req.query.league);

    const matches = await Match.find(filter).sort({ kickoff: upcoming ? 1 : -1 });
    res.json(matches);
  })
);

// GET /api/matches/:id  (published: anyone; drafts: admins only)
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const match = await Match.findById(req.params.id);
    if (!match) return notFound(res);
    if (match.isPublished) return res.json(match);
    protect(req, res, () => adminOnly(req, res, () => res.json(match)));
  })
);

// POST /api/matches  (admin) – used by the Post prediction page
router.post(
  "/",
  protect,
  adminOnly,
  asyncHandler(async (req, res) => {
    const data = pick(req.body);

    if (!data.league || !data.kickoff || !data.home?.name || !data.away?.name) {
      return res.status(400).json({ message: "League, kick-off and both team names are required." });
    }

    delete data.status; // new matches always start as "scheduled"

    const match = await Match.create({ ...data, createdBy: req.user._id });
    res.status(201).json(match);
  })
);

// PATCH /api/matches/:id  (admin) – edit details or publish / unpublish
router.patch(
  "/:id",
  protect,
  adminOnly,
  asyncHandler(async (req, res) => {
    const match = await Match.findById(req.params.id);
    if (!match) return notFound(res);

    match.set(pick(req.body));
    await match.save(); // save() runs the schema checks and hooks
    res.json(match);
  })
);

// PATCH /api/matches/:id/result  (admin) – final score; marks the prediction right or wrong
router.patch(
  "/:id/result",
  protect,
  adminOnly,
  asyncHandler(async (req, res) => {
    const homeGoals = Number(req.body.homeGoals);
    const awayGoals = Number(req.body.awayGoals);

    if (![homeGoals, awayGoals].every((n) => Number.isInteger(n) && n >= 0)) {
      return res.status(400).json({ message: "Scores must be whole numbers of 0 or more." });
    }

    const match = await Match.findById(req.params.id);
    if (!match) return notFound(res);

    match.result = { homeGoals, awayGoals };
    await match.save(); // the pre-save hook sets outcome, status and predictionCorrect
    res.json(match);
  })
);

// DELETE /api/matches/:id  (admin)
router.delete(
  "/:id",
  protect,
  adminOnly,
  asyncHandler(async (req, res) => {
    const match = await Match.findByIdAndDelete(req.params.id);
    if (!match) return notFound(res);
    res.json({ message: "Match deleted.", id: match._id });
  })
);

module.exports = router;
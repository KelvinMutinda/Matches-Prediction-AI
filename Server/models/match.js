const mongoose = require("mongoose");

// Suggested leagues for the admin form. Other names can still be typed manually.
const TOP_LEAGUES = [
  "Premier League",
  "Champions League",
  "La Liga",
  "Serie A",
  "Bundesliga",
  "Ligue 1",
  "Championship",
  "Scottish Premiership",
  "Europa League",
  "Eredivisie",
  "Primeira Liga",
  "Belgian Pro League",
  "Süper Lig",
  "2. Bundesliga",
  "Brasileirão Série A",
  "Argentine Primera División",
  "Major League Soccer",
  "Liga MX",
  "Saudi Pro League",
  "Kenyan Premier League",
];

// One missing / doubtful player
const absenceSchema = new mongoose.Schema(
  {
    player: { type: String, required: true, trim: true },
    position: { type: String, enum: ["GK", "DEF", "MID", "FWD"] },
    reason: { type: String, enum: ["injury", "suspension", "illness", "other"], default: "injury" },
    status: { type: String, enum: ["out", "doubtful"], default: "out" },
    isFirstTeam: { type: Boolean, default: true },
  },
  { _id: false }
);

// Team news and form for one side of the match
const teamSideSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    logo: String,
    form: { type: String, match: /^[WDL]{0,5}$/ }, // last 5 results, e.g. "WWDLW"
    lineupStrength: { type: Number, min: 0, max: 100 }, // 100 = full-strength XI
    absences: [absenceSchema],
  },
  { _id: false }
);

const probability = { type: Number, min: 0, max: 1 };

const matchSchema = new mongoose.Schema(
  {
    league: {
      type: String,
      required: [true, "League is required"],
      trim: true,
      maxlength: [80, "League name is too long"],
    },
    season: { type: String, trim: true }, // e.g. "2026/27"
    kickoff: { type: Date, required: [true, "Kick-off date and time are required"] }, // date + start time
    venue: { type: String, trim: true },

    home: { type: teamSideSchema, required: true },
    away: { type: teamSideSchema, required: true },

    status: {
      type: String,
      enum: ["scheduled", "live", "finished", "postponed", "cancelled"],
      default: "scheduled",
    },

    // Bookmaker decimal odds, e.g. 1.85
    odds: {
      home: { type: Number, min: 1 },
      draw: { type: Number, min: 1 },
      away: { type: Number, min: 1 },
      source: String,
      updatedAt: Date,
    },

    // Model output
    prediction: {
      homeWin: probability,
      draw: probability,
      awayWin: probability,
      predictedOutcome: { type: String, enum: ["home", "draw", "away"] },
      confidence: probability, // probability of the predicted outcome
      isValuePick: { type: Boolean, default: false }, // model prob > bookmaker implied prob
      modelVersion: String,
      generatedAt: Date,
    },

    // Final score, filled in by the admin
    result: {
      homeGoals: { type: Number, min: 0 },
      awayGoals: { type: Number, min: 0 },
      outcome: { type: String, enum: ["home", "draw", "away"] },
    },
    predictionCorrect: { type: Boolean, default: null },

    isPublished: { type: Boolean, default: false }, // only published matches show on Home
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, toJSON: { virtuals: true } }
);

matchSchema.index({ kickoff: 1, status: 1 });
matchSchema.index({ league: 1, kickoff: -1 });

// Bookmaker implied probabilities (without removing the margin)
matchSchema.virtual("impliedProbabilities").get(function () {
  const o = this.odds || {};
  if (!o.home || !o.draw || !o.away) return null;
  return { home: 1 / o.home, draw: 1 / o.draw, away: 1 / o.away };
});

// An error your server's error handler returns as a 400 with this message
const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

matchSchema.pre("validate", function () {
  const homeName = this.home?.name?.toLowerCase();
  const awayName = this.away?.name?.toLowerCase();
  if (homeName && homeName === awayName) {
    throw badRequest("Home and away teams must be different");
  }

  const p = this.prediction || {};
  if (p.homeWin != null && p.draw != null && p.awayWin != null) {
    const sum = p.homeWin + p.draw + p.awayWin;
    if (Math.abs(sum - 1) > 0.02) {
      throw badRequest("Prediction probabilities must add up to 1");
    }
    // Derive the predicted outcome and confidence from the probabilities
    const options = { home: p.homeWin, draw: p.draw, away: p.awayWin };
    const best = Object.keys(options).reduce((a, b) => (options[a] >= options[b] ? a : b));
    this.prediction.predictedOutcome = best;
    this.prediction.confidence = options[best];
  }
});

// An error your server's error handler returns as a 400 with this message

matchSchema.pre("validate", function () {
  const homeName = this.home?.name?.toLowerCase();
  const awayName = this.away?.name?.toLowerCase();
  if (homeName && homeName === awayName) {
    throw badRequest("Home and away teams must be different");
  }

  const p = this.prediction || {};
  if (p.homeWin != null && p.draw != null && p.awayWin != null) {
    const sum = p.homeWin + p.draw + p.awayWin;
    if (Math.abs(sum - 1) > 0.02) {
      throw badRequest("Prediction probabilities must add up to 1");
    }
    const options = { home: p.homeWin, draw: p.draw, away: p.awayWin };
    const best = Object.keys(options).reduce((a, b) => (options[a] >= options[b] ? a : b));
    this.prediction.predictedOutcome = best;
    this.prediction.confidence = options[best];
  }
});

// Settle the match automatically when the admin enters the final score
matchSchema.pre("save", function () {
  const r = this.result || {};
  if (r.homeGoals != null && r.awayGoals != null) {
    r.outcome = r.homeGoals > r.awayGoals ? "home" : r.homeGoals < r.awayGoals ? "away" : "draw";
    this.status = "finished";
    if (this.prediction?.predictedOutcome) {
      this.predictionCorrect = this.prediction.predictedOutcome === r.outcome;
    }
  }
});

const Match = mongoose.model("Match", matchSchema);

Match.TOP_LEAGUES = [
  "Premier League", "Champions League", "La Liga", "Serie A", "Bundesliga",
  "Ligue 1", "Championship", "Scottish Premiership", "Europa League", "Eredivisie",
  "Primeira Liga", "Belgian Pro League", "Süper Lig", "2. Bundesliga",
  "Brasileirão Série A", "Argentine Primera División", "Major League Soccer",
  "Liga MX", "Saudi Pro League", "Kenyan Premier League",
];

module.exports = Match;
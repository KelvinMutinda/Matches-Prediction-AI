/** Turns rows read from an Excel sheet into validated games. No React, no xlsx import, so it can be tested alone. */

export type Outcome = "home" | "draw" | "away";

export type ParsedGame = {
  row: number; // row number in the sheet (header is row 1)
  league: string;
  season?: string;
  venue?: string;
  home: { name: string; form?: string; lineupStrength?: number };
  away: { name: string; form?: string; lineupStrength?: number };
  kickoff: string; // ISO, empty when the date or time is invalid
  dateText: string;
  timeText: string;
  odds?: Record<Outcome, number>;
  probs?: Record<Outcome, number>; // 0 to 1
  modelVersion?: string;
  errors: string[];
  warnings: string[];
};

export type ParseResult = { games: ParsedGame[]; missingColumns: string[] };

/** Header names we accept, after lower-casing and dropping spaces and symbols. */
const ALIASES: Record<string, string[]> = {
  league: ["league", "competition"],
  season: ["season"],
  date: ["date", "matchdate", "gamedate"],
  time: ["time", "kickoff", "kickofftime", "starttime", "startingtime"],
  venue: ["venue", "stadium"],
  homeName: ["hometeam", "home"],
  awayName: ["awayteam", "away"],
  homeForm: ["homeform"],
  awayForm: ["awayform"],
  homeStrength: ["homelineupstrength", "homelineup", "homestrength"],
  awayStrength: ["awaylineupstrength", "awaylineup", "awaystrength"],
  oddsHome: ["oddshome", "homeodds", "odds1"],
  oddsDraw: ["oddsdraw", "drawodds", "oddsx"],
  oddsAway: ["oddsaway", "awayodds", "odds2"],
  probHome: ["probhome", "homeprob", "homeprobability"],
  probDraw: ["probdraw", "drawprob", "drawprobability"],
  probAway: ["probaway", "awayprob", "awayprobability"],
  modelVersion: ["modelversion", "model"],
};

const REQUIRED: [string, string][] = [
  ["league", "League"],
  ["date", "Date"],
  ["time", "Time"],
  ["homeName", "Home Team"],
  ["awayName", "Away Team"],
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const pad = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, m: number, d: number) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Excel date serial, "2026-12-12" or "12/12/2026" (day first). Returns [y, m, d, fractionOfDay]. */
export function parseDate(v: unknown): { ymd: [number, number, number]; frac: number } | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 20000 && v < 80000) {
    const days = Math.floor(v);
    const t = new Date(Date.UTC(1899, 11, 30) + days * 86400000);
    return { ymd: [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()], frac: v - days };
  }
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m && validDate(+m[1], +m[2], +m[3])) return { ymd: [+m[1], +m[2], +m[3]], frac: 0 };
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m && validDate(+m[3], +m[2], +m[1])) return { ymd: [+m[3], +m[2], +m[1]], frac: 0 };
  return null;
}

/** Excel time fraction, "18:30", "6:30 PM" or "1830". Returns [hours, minutes]. */
export function parseTime(v: unknown): [number, number] | null {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1) {
    const mins = Math.round(v * 1440) % 1440;
    return [Math.floor(mins / 60), mins % 60];
  }
  const s = text(v).toLowerCase();
  let m = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?$/) || s.match(/^(\d{2})(\d{2})()$/);
  if (!m) return null;
  let h = +m[1];
  const min = +m[2];
  if (m[3] === "pm" && h < 12) h += 12;
  if (m[3] === "am" && h === 12) h = 0;
  return h <= 23 && min <= 59 ? [h, min] : null;
}

function num(v: unknown): number | null | undefined {
  // undefined: blank; null: not a number
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = text(v).replace(",", ".").replace("%", "");
  if (s === "") return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseGames(rows: Record<string, unknown>[]): ParseResult {
  const headers = rows.length ? Object.keys(rows[0]) : [];
  const col: Record<string, string> = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    const found = headers.find((h) => names.includes(norm(h)));
    if (found) col[field] = found;
  }

  const missingColumns = REQUIRED.filter(([f]) => !col[f]).map(([, label]) => label);
  if (missingColumns.length) return { games: [], missingColumns };

  const get = (r: Record<string, unknown>, f: string) => (col[f] ? r[col[f]] : "");
  const games: ParsedGame[] = [];
  const seen = new Set<string>();
  const now = Date.now();

  rows.forEach((r, i) => {
    if (Object.values(r).every((v) => text(v) === "")) return; // blank row

    const errors: string[] = [];
    const warnings: string[] = [];
    const league = text(get(r, "league"));
    const homeName = text(get(r, "homeName"));
    const awayName = text(get(r, "awayName"));
    if (!league) errors.push("League is missing.");
    if (!homeName || !awayName) errors.push("Both team names are needed.");
    else if (homeName.toLowerCase() === awayName.toLowerCase()) errors.push("Home and away teams must be different.");

    // Date and time
    const rawDate = get(r, "date");
    const rawTime = get(r, "time");
    const d = parseDate(rawDate);
    let t = parseTime(rawTime);
    if (!t && text(rawTime) === "" && d && d.frac > 0) t = parseTime(d.frac); // date and time in one cell
    let kickoff = "";
    if (!d) errors.push("Date must look like 2026-12-12 or 12/12/2026.");
    if (!t) errors.push("Time must look like 18:30.");
    if (d && t) {
      const [y, mo, da] = d.ymd;
      const when = new Date(`${y}-${pad(mo)}-${pad(da)}T${pad(t[0])}:${pad(t[1])}`);
      kickoff = when.toISOString();
      if (when.getTime() < now) warnings.push("Kick-off is in the past.");
    }
    const dateText = d ? `${d.ymd[0]}-${pad(d.ymd[1])}-${pad(d.ymd[2])}` : text(rawDate);
    const timeText = t ? `${pad(t[0])}:${pad(t[1])}` : text(rawTime);

    // Form and lineup strength
    const side = (prefix: "home" | "away", name: string) => {
      const form = text(get(r, `${prefix}Form`)).toUpperCase().replace(/\s/g, "");
      if (form && !/^[WDL]{1,5}$/.test(form)) errors.push(`${prefix === "home" ? "Home" : "Away"} form must use only W, D or L (up to 5).`);
      const s = num(get(r, `${prefix}Strength`));
      if (s === null || (typeof s === "number" && (s < 0 || s > 100))) errors.push(`${prefix === "home" ? "Home" : "Away"} lineup strength must be 0 to 100.`);
      return { name, form: form && /^[WDL]{1,5}$/.test(form) ? form : undefined, lineupStrength: typeof s === "number" && s >= 0 && s <= 100 ? s : undefined };
    };
    const home = side("home", homeName);
    const away = side("away", awayName);

    // Odds: all three or none
    const o = [num(get(r, "oddsHome")), num(get(r, "oddsDraw")), num(get(r, "oddsAway"))];
    let odds: ParsedGame["odds"];
    if (o.some((x) => x === null) || o.some((x) => typeof x === "number" && x < 1)) errors.push("Odds must be numbers of 1.00 or higher.");
    else if (o.every((x) => x === undefined)) odds = undefined;
    else if (o.some((x) => x === undefined)) errors.push("Fill all three odds or leave all three blank.");
    else odds = { home: o[0] as number, draw: o[1] as number, away: o[2] as number };

    // Probabilities: all three or none; 45 or 0.45 both work
    const p = [num(get(r, "probHome")), num(get(r, "probDraw")), num(get(r, "probAway"))];
    let probs: ParsedGame["probs"];
    if (p.some((x) => x === null) || p.some((x) => typeof x === "number" && x < 0)) errors.push("Probabilities must be numbers of 0 or more.");
    else if (p.every((x) => x === undefined)) probs = undefined;
    else if (p.some((x) => x === undefined)) errors.push("Fill all three probabilities or leave all three blank.");
    else {
      let [a, b, c] = p as number[];
      if (a <= 1 && b <= 1 && c <= 1 && Math.abs(a + b + c - 1) <= 0.02) [a, b, c] = [a * 100, b * 100, c * 100];
      const total = a + b + c;
      if (Math.abs(total - 100) > 2) errors.push(`Probabilities add up to ${Math.round(total * 10) / 10}%, not 100%.`);
      else probs = { home: a / 100, draw: b / 100, away: c / 100 };
    }
    if (!probs && !errors.length) warnings.push("No prediction yet. Saved as a draft.");

    // Same game twice in the file
    const key = `${league}|${dateText}|${homeName}|${awayName}`.toLowerCase();
    if (seen.has(key)) errors.push("This game appears twice in the file.");
    seen.add(key);

    games.push({
      row: i + 2,
      league,
      season: text(get(r, "season")) || undefined,
      venue: text(get(r, "venue")) || undefined,
      home,
      away,
      kickoff,
      dateText,
      timeText,
      odds,
      probs,
      modelVersion: text(get(r, "modelVersion")) || undefined,
      errors,
      warnings,
    });
  });

  return { games, missingColumns: [] };
}

/** The same body the single-game form sends to POST /api/matches. */
export function toPayload(g: ParsedGame, publish: boolean) {
  let prediction;
  if (g.probs) {
    const best = (Object.keys(g.probs) as Outcome[]).reduce((a, b) => (g.probs![a] >= g.probs![b] ? a : b));
    const implied = g.odds && g.odds[best] > 1 ? 100 / g.odds[best] : null;
    prediction = {
      homeWin: g.probs.home,
      draw: g.probs.draw,
      awayWin: g.probs.away,
      isValuePick: implied !== null && g.probs[best] * 100 - implied > 0,
      modelVersion: g.modelVersion,
      generatedAt: new Date(),
    };
  }
  return {
    league: g.league,
    season: g.season,
    kickoff: g.kickoff,
    venue: g.venue,
    home: { ...g.home, absences: [] },
    away: { ...g.away, absences: [] },
    odds: g.odds ? { ...g.odds, updatedAt: new Date() } : undefined,
    prediction,
    isPublished: !!prediction && publish, // a game with no prediction is never published
  };
}
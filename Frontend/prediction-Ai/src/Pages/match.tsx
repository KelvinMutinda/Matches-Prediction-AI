// Shared types for matches, matching the Match schema on the backend

export type Outcome = "home" | "draw" | "away";

export interface Absence {
  player: string;
  position?: "GK" | "DEF" | "MID" | "FWD";
  reason?: "injury" | "suspension" | "illness" | "other";
  status?: "out" | "doubtful";
  isFirstTeam?: boolean;
}

export interface TeamSide {
  name: string;
  logo?: string;
  form?: string;
  lineupStrength?: number;
  absences?: Absence[];
}

export interface Match {
  _id: string;
  league: string;
  season?: string;
  kickoff: string;
  venue?: string;
  home: TeamSide;
  away: TeamSide;
  status: "scheduled" | "live" | "finished" | "postponed" | "cancelled";
  odds?: { home?: number; draw?: number; away?: number };
  prediction?: {
    homeWin?: number;
    draw?: number;
    awayWin?: number;
    predictedOutcome?: Outcome;
    confidence?: number;
    isValuePick?: boolean;
  };
  result?: { homeGoals?: number; awayGoals?: number; outcome?: Outcome };
  predictionCorrect?: boolean | null;
  isPublished: boolean;
}

export const API_URL = import.meta.env.VITE_API_URL ?? "https://pitchoracle-ai.onrender.com";

export const authHeaders = (): HeadersInit => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${localStorage.getItem("token") ?? ""}`,
});

export const pct = (n?: number) => (n == null ? "–" : `${Math.round(n * 100)}%`);

export const outcomeLabel = (m: Match, o?: Outcome) =>
  o === "home" ? m.home.name : o === "away" ? m.away.name : o === "draw" ? "Draw" : "–";

export const formatKickoff = (iso: string) =>
  new Date(iso).toLocaleString("en-KE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
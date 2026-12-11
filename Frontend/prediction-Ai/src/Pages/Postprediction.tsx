import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import BulkUpload from "./BulkUpload";

const API_URL = import.meta.env.VITE_API_URL ?? "https://pitchoracle-ai.onrender.com";
const OTHER_LEAGUE = "__other__";

type Absence = {
  player: string;
  position: "GK" | "DEF" | "MID" | "FWD";
  reason: "injury" | "suspension" | "illness" | "other";
  status: "out" | "doubtful";
  isFirstTeam: boolean;
};

type Side = {
  name: string;
  form: string;
  lineupStrength: string;
  absences: Absence[];
};

type Outcome = "home" | "draw" | "away";

const emptySide: Side = { name: "", form: "", lineupStrength: "", absences: [] };
const emptyAbsence: Absence = { player: "", position: "MID", reason: "injury", status: "out", isFirstTeam: true };
const outcomeLabels: Record<Outcome, string> = { home: "Home win", draw: "Draw", away: "Away win" };

function Postprediction() {
  const navigate = useNavigate();

  const [leagues, setLeagues] = useState<string[]>([]);
  const [leagueSearch, setLeagueSearch] = useState("");
  const [leagueChoice, setLeagueChoice] = useState("");
  const [customLeague, setCustomLeague] = useState("");
  const [season, setSeason] = useState("");
  const [matchDate, setMatchDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [venue, setVenue] = useState("");
  const [home, setHome] = useState<Side>(emptySide);
  const [away, setAway] = useState<Side>(emptySide);
  const [odds, setOdds] = useState<Record<Outcome, string>>({ home: "", draw: "", away: "" });
  const [probs, setProbs] = useState<Record<Outcome, string>>({ home: "", draw: "", away: "" });
  const [modelVersion, setModelVersion] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [saving, setSaving] = useState(false);

  const league = leagueChoice === OTHER_LEAGUE ? customLeague.trim() : leagueChoice;

  // ---------- Leagues ----------
  useEffect(() => {
    const controller = new AbortController();

    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/leagues`, { signal: controller.signal });
        if (!res.ok) throw new Error("Request failed");
        const data = await res.json();
        setLeagues(data.leagues);
      } catch {
        if (!controller.signal.aborted) {
          toast.error("Could not load leagues. You can still type one manually.", { id: "leagues" });
        }
      }
    })();

    return () => controller.abort();
  }, []);

  // Keep the selected league visible even when the search hides others
  const visibleLeagues = leagues.filter(
    (l) => l === leagueChoice || l.toLowerCase().includes(leagueSearch.trim().toLowerCase())
  );

  // ---------- Live prediction summary ----------
  const summary = useMemo(() => {
    const p = { home: Number(probs.home), draw: Number(probs.draw), away: Number(probs.away) };
    const filled = probs.home !== "" && probs.draw !== "" && probs.away !== "";
    const total = p.home + p.draw + p.away;
    if (!filled) return null;

    const best = (Object.keys(p) as Outcome[]).reduce((a, b) => (p[a] >= p[b] ? a : b));
    const bestOdds = Number(odds[best]);
    const implied = bestOdds > 1 ? 100 / bestOdds : null;
    const edge = implied !== null ? p[best] - implied : null;

    return { p, total, best, implied, edge, valid: Math.abs(total - 100) <= 2 };
  }, [probs, odds]);

  // ---------- Team helpers ----------
  const sideSetter = (side: "home" | "away") => (side === "home" ? setHome : setAway);

  const updateSide = (side: "home" | "away", field: keyof Omit<Side, "absences">, value: string) =>
    sideSetter(side)((s) => ({ ...s, [field]: value }));

  const addAbsence = (side: "home" | "away") =>
    sideSetter(side)((s) => ({ ...s, absences: [...s.absences, { ...emptyAbsence }] }));

  const removeAbsence = (side: "home" | "away", index: number) =>
    sideSetter(side)((s) => ({ ...s, absences: s.absences.filter((_, i) => i !== index) }));

  const updateAbsence = <K extends keyof Absence>(side: "home" | "away", index: number, field: K, value: Absence[K]) =>
    sideSetter(side)((s) => ({
      ...s,
      absences: s.absences.map((a, i) => (i === index ? { ...a, [field]: value } : a)),
    }));

  // ---------- Validation + submit ----------
  const validate = (): string | null => {
    if (!league) return "Choose a league or type its name.";
    if (!matchDate) return "Choose the match date.";
    if (!startTime) return "Choose the game starting time.";
    if (!home.name.trim() || !away.name.trim()) return "Enter both team names.";
    if (home.name.trim().toLowerCase() === away.name.trim().toLowerCase())
      return "Home and away teams must be different.";
    for (const s of [home, away]) {
      if (s.form && !/^[WDL]{1,5}$/.test(s.form)) return "Form must use only W, D or L, up to 5 letters.";
      if (s.lineupStrength && (Number(s.lineupStrength) < 0 || Number(s.lineupStrength) > 100))
        return "Lineup strength must be between 0 and 100.";
      if (s.absences.some((a) => !a.player.trim())) return "Enter a name for every missing player, or remove the row.";
    }
    for (const o of Object.values(odds)) {
      if (o !== "" && Number(o) < 1) return "Odds must be 1.00 or higher.";
    }
    if (!summary) return "Enter all three prediction probabilities.";
    if (!summary.valid) return `Probabilities must add up to 100%. They currently add up to ${summary.total}%.`;
    return null;
  };

  const resetForm = () => {
    setHome(emptySide);
    setAway(emptySide);
    setOdds({ home: "", draw: "", away: "" });
    setProbs({ home: "", draw: "", away: "" });
    setMatchDate("");
    setStartTime("");
    setVenue("");
  };

  const buildSide = (s: Side) => ({
    name: s.name.trim(),
    form: s.form || undefined,
    lineupStrength: s.lineupStrength === "" ? undefined : Number(s.lineupStrength),
    absences: s.absences.map((a) => ({ ...a, player: a.player.trim() })),
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const problem = validate();
    if (problem) {
      toast.error(problem, { id: "prediction" });
      return;
    }

    const hasOdds = odds.home !== "" && odds.draw !== "" && odds.away !== "";
    const payload = {
      league,
      season: season.trim() || undefined,
      // Date and time are read in the admin's local time zone
      kickoff: new Date(`${matchDate}T${startTime}`).toISOString(),
      venue: venue.trim() || undefined,
      home: buildSide(home),
      away: buildSide(away),
      odds: hasOdds
        ? { home: Number(odds.home), draw: Number(odds.draw), away: Number(odds.away), updatedAt: new Date() }
        : undefined,
      prediction: {
        homeWin: Number(probs.home) / 100,
        draw: Number(probs.draw) / 100,
        awayWin: Number(probs.away) / 100,
        isValuePick: summary?.edge != null && summary.edge > 0,
        modelVersion: modelVersion.trim() || undefined,
        generatedAt: new Date(),
      },
      isPublished,
    };

    setSaving(true);
    toast.loading("Saving prediction…", { id: "prediction" });
    try {
      const res = await fetch(`${API_URL}/api/matches`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // Token saved at login; change this if you store it somewhere else
          Authorization: `Bearer ${localStorage.getItem("token") ?? ""}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401 || res.status === 403) {
        toast.error("Your session has expired or you are not an admin. Log in again.", { id: "prediction" });
        return;
      }
      if (!res.ok) {
        toast.error(data.message ?? "The prediction could not be saved. Try again.", { id: "prediction" });
        return;
      }

      toast.success(
        `${home.name.trim()} vs ${away.name.trim()} saved${isPublished ? " and published" : " as a draft"}.`,
        { id: "prediction" }
      );
      // Add a newly typed league to the list straight away
      setLeagues((list) => (list.includes(league) ? list : [...list, league]));
      resetForm();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      toast.error("Could not reach the server. Check your connection and try again.", { id: "prediction" });
    } finally {
      setSaving(false);
    }
  };

  // ---------- Team section ----------
  const renderSide = (sideKey: "home" | "away", side: Side) => {
    const title = sideKey === "home" ? "Home team" : "Away team";
    return (
      <fieldset className="pp-card">
        <legend className="pp-card-title">{title}</legend>

        <div className="auth-field">
          <label htmlFor={`${sideKey}-name`}>Team name</label>
          <input
            id={`${sideKey}-name`}
            value={side.name}
            onChange={(e) => updateSide(sideKey, "name", e.target.value)}
            placeholder={sideKey === "home" ? "e.g. Gor Mahia" : "e.g. AFC Leopards"}
          />
        </div>

        <div className="pp-grid-2">
          <div className="auth-field">
            <label htmlFor={`${sideKey}-form`}>Last 5 results</label>
            <input
              id={`${sideKey}-form`}
              value={side.form}
              maxLength={5}
              placeholder="WWDLW"
              onChange={(e) => updateSide(sideKey, "form", e.target.value.toUpperCase().replace(/[^WDL]/g, ""))}
            />
          </div>
          <div className="auth-field">
            <label htmlFor={`${sideKey}-strength`}>Lineup strength (0–100)</label>
            <input
              id={`${sideKey}-strength`}
              type="number"
              min={0}
              max={100}
              value={side.lineupStrength}
              placeholder="85"
              onChange={(e) => updateSide(sideKey, "lineupStrength", e.target.value)}
            />
          </div>
        </div>

        <div className="pp-absences">
          <div className="pp-absences-head">
            <span className="pp-label">Missing players</span>
            <button type="button" className="btn btn-outline pp-btn-small" onClick={() => addAbsence(sideKey)}>
              Add player
            </button>
          </div>

          {side.absences.length === 0 && <p className="pp-empty">No missing players added.</p>}

          {side.absences.map((a, i) => (
            <div className="pp-absence-row" key={i}>
              <input
                aria-label="Player name"
                placeholder="Player name"
                value={a.player}
                onChange={(e) => updateAbsence(sideKey, i, "player", e.target.value)}
              />
              <select
                aria-label="Position"
                value={a.position}
                onChange={(e) => updateAbsence(sideKey, i, "position", e.target.value as Absence["position"])}
              >
                <option value="GK">GK</option>
                <option value="DEF">DEF</option>
                <option value="MID">MID</option>
                <option value="FWD">FWD</option>
              </select>
              <select
                aria-label="Reason"
                value={a.reason}
                onChange={(e) => updateAbsence(sideKey, i, "reason", e.target.value as Absence["reason"])}
              >
                <option value="injury">Injury</option>
                <option value="suspension">Suspension</option>
                <option value="illness">Illness</option>
                <option value="other">Other</option>
              </select>
              <select
                aria-label="Status"
                value={a.status}
                onChange={(e) => updateAbsence(sideKey, i, "status", e.target.value as Absence["status"])}
              >
                <option value="out">Out</option>
                <option value="doubtful">Doubtful</option>
              </select>
              <label className="auth-checkbox pp-first-team">
                <input
                  type="checkbox"
                  checked={a.isFirstTeam}
                  onChange={(e) => updateAbsence(sideKey, i, "isFirstTeam", e.target.checked)}
                />
                First team
              </label>
              <button
                type="button"
                className="pp-remove"
                aria-label={`Remove ${a.player || "player"}`}
                onClick={() => removeAbsence(sideKey, i)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </fieldset>
    );
  };

  return (
    <main className="pp-page">
      <div className="pp-header">
        <div>
          <h1 className="pp-title">Post a prediction</h1>
          <p className="pp-subtitle">Add a match, its team news, the bookmaker odds and the model’s probabilities.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={() => navigate("/admin")}>
          Back to dashboard
        </button>
      </div>

      <BulkUpload
        apiUrl={API_URL}
        onUploaded={(names) => setLeagues((list) => [...new Set([...list, ...names])])}
      />

      <form className="pp-form" onSubmit={handleSubmit} noValidate>
        {/* Match details */}
        <fieldset className="pp-card">
          <legend className="pp-card-title">Match details</legend>
          <div className="pp-grid-2">
            <div className="auth-field">
              <label htmlFor="league-search">Filter leagues</label>
              <input
                id="league-search"
                type="search"
                value={leagueSearch}
                onChange={(e) => setLeagueSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                placeholder="Type to filter, e.g. liga"
              />
            </div>
            <div className="auth-field">
              <label htmlFor="league">League</label>
              <select id="league" value={leagueChoice} onChange={(e) => setLeagueChoice(e.target.value)}>
                <option value="">Select a league</option>
                {visibleLeagues.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
                <option value={OTHER_LEAGUE}>Other (type manually)</option>
              </select>
            </div>
            {leagueChoice === OTHER_LEAGUE && (
              <div className="auth-field">
                <label htmlFor="custom-league">League name</label>
                <input
                  id="custom-league"
                  value={customLeague}
                  maxLength={80}
                  onChange={(e) => setCustomLeague(e.target.value)}
                  placeholder="e.g. National Super League"
                />
              </div>
            )}
            <div className="auth-field">
              <label htmlFor="season">Season</label>
              <input id="season" value={season} onChange={(e) => setSeason(e.target.value)} placeholder="2026/27" />
            </div>
            <div className="auth-field">
              <label htmlFor="match-date">Match date</label>
              <input id="match-date" type="date" value={matchDate} onChange={(e) => setMatchDate(e.target.value)} />
            </div>
            <div className="auth-field">
              <label htmlFor="start-time">Starting time</label>
              <input id="start-time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </div>
            <div className="auth-field">
              <label htmlFor="venue">Venue</label>
              <input id="venue" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Nyayo Stadium" />
            </div>
          </div>
        </fieldset>

        {/* Teams */}
        <div className="pp-grid-2 pp-teams">
          {renderSide("home", home)}
          {renderSide("away", away)}
        </div>

        {/* Odds + prediction */}
        <fieldset className="pp-card">
          <legend className="pp-card-title">Odds and prediction</legend>

          <div className="pp-outcomes">
            {(["home", "draw", "away"] as Outcome[]).map((o) => (
              <div className="pp-outcome" key={o}>
                <span className="pp-outcome-name">
                  {o === "home" ? home.name || "Home win" : o === "away" ? away.name || "Away win" : "Draw"}
                </span>
                <div className="auth-field">
                  <label htmlFor={`odds-${o}`}>Bookmaker odds</label>
                  <input
                    id={`odds-${o}`}
                    type="number"
                    step="0.01"
                    min={1}
                    placeholder="1.85"
                    value={odds[o]}
                    onChange={(e) => setOdds((s) => ({ ...s, [o]: e.target.value }))}
                  />
                </div>
                <div className="auth-field">
                  <label htmlFor={`prob-${o}`}>Model probability (%)</label>
                  <input
                    id={`prob-${o}`}
                    type="number"
                    min={0}
                    max={100}
                    placeholder="45"
                    value={probs[o]}
                    onChange={(e) => setProbs((s) => ({ ...s, [o]: e.target.value }))}
                  />
                </div>
              </div>
            ))}
          </div>

          {summary && (
            <div className="pp-summary">
              <div className="pp-bar" aria-hidden="true">
                <span className="pp-bar-home" style={{ width: `${summary.p.home}%` }} />
                <span className="pp-bar-draw" style={{ width: `${summary.p.draw}%` }} />
                <span className="pp-bar-away" style={{ width: `${summary.p.away}%` }} />
              </div>
              <p className={summary.valid ? "pp-summary-text" : "pp-summary-text pp-summary-warn"}>
                {summary.valid ? (
                  <>
                    Predicted: <strong>{outcomeLabels[summary.best]}</strong> at {summary.p[summary.best]}%
                    {summary.implied !== null && (
                      <>
                        {" "}against {summary.implied.toFixed(1)}% implied by the odds.{" "}
                        {summary.edge! > 0 ? (
                          <span className="pp-tag pp-tag-value">Value pick</span>
                        ) : (
                          <span className="pp-tag">No value</span>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <>Probabilities add up to {summary.total}%. They must add up to 100%.</>
                )}
              </p>
            </div>
          )}

          <div className="pp-grid-2">
            <div className="auth-field">
              <label htmlFor="model-version">Model version</label>
              <input id="model-version" value={modelVersion} onChange={(e) => setModelVersion(e.target.value)} placeholder="v1.0" />
            </div>
          </div>
        </fieldset>

        {/* Actions */}
        <div className="pp-actions">
          <label className="auth-checkbox">
            <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
            Publish now (shows on the Home page)
          </label>
          <button type="submit" className="auth-submit" disabled={saving}>
            {saving ? "Saving…" : isPublished ? "Publish prediction" : "Save draft"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default Postprediction;
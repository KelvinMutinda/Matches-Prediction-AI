import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { API_URL, formatKickoff, outcomeLabel, pct, type Match } from "../Pages/match";

type DayFilter = "today" | "tomorrow" | "upcoming";

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function HomePage() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [day, setDay] = useState<DayFilter>("upcoming");
  const [league, setLeague] = useState("all");
  const [valueOnly, setValueOnly] = useState(false);

  const loadMatches = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/matches?published=true&upcoming=true`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setMatches(Array.isArray(data) ? data : data.matches ?? []);
    } catch {
      setError("Predictions could not be loaded. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatches();
  }, []);

  const leagues = useMemo(() => [...new Set(matches.map((m) => m.league))].sort(), [matches]);

  const visible = useMemo(() => {
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);

    return matches
      .filter((m) => {
        const k = new Date(m.kickoff);
        if (day === "today" && !isSameDay(k, today)) return false;
        if (day === "tomorrow" && !isSameDay(k, tomorrow)) return false;
        if (league !== "all" && m.league !== league) return false;
        if (valueOnly && !m.prediction?.isValuePick) return false;
        return true;
      })
      .sort((a, b) => new Date(a.kickoff).getTime() - new Date(b.kickoff).getTime());
  }, [matches, day, league, valueOnly]);

  return (
    <main className="hp-page">
      <section className="hp-intro">
        <h1 className="hp-title">Match predictions</h1>
        <p className="hp-subtitle">
          Win, draw and loss probabilities from team form, lineup strength and injury news, compared with
          bookmaker odds.
        </p>
      </section>

      <div className="hp-toolbar">
        <div className="hp-tabs" role="tablist" aria-label="Choose a day">
          {(["today", "tomorrow", "upcoming"] as DayFilter[]).map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={day === d}
              className={day === d ? "hp-tab is-active" : "hp-tab"}
              onClick={() => setDay(d)}
            >
              {d === "upcoming" ? "All upcoming" : d[0].toUpperCase() + d.slice(1)}
            </button>
          ))}
        </div>

        <div className="hp-filters">
          <select aria-label="League" className="hp-select" value={league} onChange={(e) => setLeague(e.target.value)}>
            <option value="all">All leagues</option>
            {leagues.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <label className="auth-checkbox hp-value-toggle">
            <input type="checkbox" checked={valueOnly} onChange={(e) => setValueOnly(e.target.checked)} />
            Value picks only
          </label>
        </div>
      </div>

      {loading && <p className="hp-state">Loading predictions…</p>}

      {!loading && error && (
        <div className="hp-state">
          <p>{error}</p>
          <button type="button" className="btn btn-outline" onClick={loadMatches}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && visible.length === 0 && (
        <p className="hp-state">No predictions match these filters. Try another day or league.</p>
      )}

      {!loading && !error && visible.length > 0 && (
        <ul className="hp-list">
          {visible.map((m) => (
            <li key={m._id}>
              <MatchCard match={m} />
            </li>
          ))}
        </ul>
      )}

      <p className="hp-disclaimer">
        Predictions are probabilities, not guarantees. Only bet what you can afford to lose. Over 18s only.
      </p>
    </main>
  );
}

function MatchCard({ match: m }: { match: Match }) {
  const p = m.prediction ?? {};
  const missing = (m.home.absences?.length ?? 0) + (m.away.absences?.length ?? 0);
  const outcomes = [
    { key: "home", label: "1", prob: p.homeWin, odds: m.odds?.home },
    { key: "draw", label: "X", prob: p.draw, odds: m.odds?.draw },
    { key: "away", label: "2", prob: p.awayWin, odds: m.odds?.away },
  ] as const;

  return (
    <Link to={`/match/${m._id}`} className="hp-card">
      <div className="hp-card-meta">
        <span>{m.league}</span>
        <time dateTime={m.kickoff}>{formatKickoff(m.kickoff)}</time>
      </div>

      <div className="hp-teams">
        <span className="hp-team">{m.home.name}</span>
        <span className="hp-vs">vs</span>
        <span className="hp-team hp-team-away">{m.away.name}</span>
      </div>

      <div className="hp-bar" aria-hidden="true">
        <span className="hp-bar-home" style={{ width: pct(p.homeWin) }} />
        <span className="hp-bar-draw" style={{ width: pct(p.draw) }} />
        <span className="hp-bar-away" style={{ width: pct(p.awayWin) }} />
      </div>

      <div className="hp-outcomes">
        {outcomes.map((o) => (
          <div key={o.key} className={p.predictedOutcome === o.key ? "hp-outcome is-pick" : "hp-outcome"}>
            <span className="hp-outcome-label">{o.label}</span>
            <span className="hp-outcome-prob">{pct(o.prob)}</span>
            <span className="hp-outcome-odds">{o.odds ? o.odds.toFixed(2) : "–"}</span>
          </div>
        ))}
      </div>

      <div className="hp-card-foot">
        <span>
          Pick: <strong>{outcomeLabel(m, p.predictedOutcome)}</strong>
        </span>
        <span className="hp-card-tags">
          {missing > 0 && <span className="pp-tag">{missing} missing</span>}
          {p.isValuePick && <span className="pp-tag pp-tag-value">Value pick</span>}
        </span>
      </div>
    </Link>
  );
}

export default HomePage;
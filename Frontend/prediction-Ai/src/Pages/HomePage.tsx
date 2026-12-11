import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { API_URL, formatKickoff, outcomeLabel, pct, type Match } from "../Pages/match";

type View = "predictions" | "results";
type DayFilter = "today" | "tomorrow" | "upcoming";
type ResultFilter = "all" | "correct" | "missed";
type Outcome = "home" | "draw" | "away";

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "Arsenal" -> "ARS", "Real Madrid" -> "RM" */
const initials = (name = "") => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length === 1 ? words[0].slice(0, 3) : words[0][0] + words[1][0]).toUpperCase();
};

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** What really happened, from the saved score. Null until a result is entered. */
const actualOutcome = (m: Match): Outcome | null => {
  const h = m.result?.homeGoals;
  const a = m.result?.awayGoals;
  if (typeof h !== "number" || typeof a !== "number") return null;
  return h > a ? "home" : h < a ? "away" : "draw";
};

/** true / false once settled, null when we cannot tell. */
const isCorrect = (m: Match): boolean | null => {
  if (typeof m.predictionCorrect === "boolean") return m.predictionCorrect;
  const actual = actualOutcome(m);
  const picked = m.prediction?.predictedOutcome as Outcome | undefined;
  return actual && picked ? actual === picked : null;
};

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */
function useMatches(query: string) {
  const [items, setItems] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/matches?${query}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setItems(Array.isArray(data) ? data : data.matches ?? []);
    } catch {
      setError("This could not be loaded. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  return { items, loading, error, reload: load };
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
function HomePage() {
  const upcoming = useMatches("published=true&upcoming=true");
  const finishedRaw = useMatches("published=true&status=finished");

  const [view, setView] = useState<View>("predictions");
  const [day, setDay] = useState<DayFilter>("upcoming");
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
  const [league, setLeague] = useState("all");
  const [valueOnly, setValueOnly] = useState(false);

  // Only published matches that really have a final score.
  const finished = useMemo(
    () => finishedRaw.items.filter((m) => m.isPublished !== false && m.status === "finished" && actualOutcome(m) !== null),
    [finishedRaw.items],
  );

  const leagues = useMemo(
    () => [...new Set([...upcoming.items, ...finished].map((m) => m.league))].sort(),
    [upcoming.items, finished],
  );

  const stats = useMemo(() => {
    const settled = finished.filter((m) => isCorrect(m) !== null);
    const correct = settled.filter((m) => isCorrect(m)).length;
    return {
      upcoming: upcoming.items.length,
      value: upcoming.items.filter((m) => m.prediction?.isValuePick).length,
      settled: settled.length,
      correct,
      accuracy: settled.length ? Math.round((correct / settled.length) * 100) : null,
    };
  }, [upcoming.items, finished]);

  const visibleUpcoming = useMemo(() => {
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);

    return upcoming.items
      .filter((m) => {
        const k = new Date(m.kickoff);
        if (day === "today" && !isSameDay(k, today)) return false;
        if (day === "tomorrow" && !isSameDay(k, tomorrow)) return false;
        if (league !== "all" && m.league !== league) return false;
        if (valueOnly && !m.prediction?.isValuePick) return false;
        return true;
      })
      .sort((a, b) => new Date(a.kickoff).getTime() - new Date(b.kickoff).getTime());
  }, [upcoming.items, day, league, valueOnly]);

  const visibleResults = useMemo(
    () =>
      finished
        .filter((m) => {
          if (league !== "all" && m.league !== league) return false;
          if (resultFilter === "correct") return isCorrect(m) === true;
          if (resultFilter === "missed") return isCorrect(m) === false;
          return true;
        })
        .sort((a, b) => new Date(b.kickoff).getTime() - new Date(a.kickoff).getTime()),
    [finished, league, resultFilter],
  );

  // Most recent ten settled matches, oldest first, for the form strip.
  const form = useMemo(
    () =>
      finished
        .filter((m) => isCorrect(m) !== null)
        .sort((a, b) => new Date(b.kickoff).getTime() - new Date(a.kickoff).getTime())
        .slice(0, 10)
        .reverse(),
    [finished],
  );

  const dayLabels: Record<DayFilter, string> = { today: "Today", tomorrow: "Tomorrow", upcoming: "All upcoming" };
  const resultLabels: Record<ResultFilter, string> = { all: "All results", correct: "Correct", missed: "Missed" };

  return (
    <main className="hp-page">
      <section className="hp-hero">
        <div className="hp-intro">
          <h1 className="hp-title">Match predictions</h1>
          <p className="hp-subtitle">
            Win, draw and loss probabilities from team form, lineup strength and injury news, compared with
            bookmaker odds.
          </p>
        </div>

        <div className="hp-view" role="tablist" aria-label="Choose a section">
          <button
            type="button"
            role="tab"
            aria-selected={view === "predictions"}
            className={view === "predictions" ? "hp-view-btn is-active" : "hp-view-btn"}
            onClick={() => setView("predictions")}
          >
            Predictions
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "results"}
            className={view === "results" ? "hp-view-btn is-active" : "hp-view-btn"}
            onClick={() => setView("results")}
          >
            Results
            {finished.length > 0 && <span className="hp-view-count">{finished.length}</span>}
          </button>
        </div>
      </section>

      <section className="hp-stats" aria-label="Summary">
        <div className="hp-stat">
          <span className="hp-stat-value">{stats.upcoming}</span>
          <span className="hp-stat-label">Upcoming matches</span>
        </div>
        <div className="hp-stat">
          <span className="hp-stat-value">{stats.value}</span>
          <span className="hp-stat-label">Value picks</span>
        </div>
        <button type="button" className="hp-stat hp-stat-link" onClick={() => setView("results")}>
          <span className="hp-stat-value">{stats.accuracy === null ? "–" : `${stats.accuracy}%`}</span>
          <span className="hp-stat-label">
            Accuracy{stats.settled > 0 ? ` (${stats.correct} of ${stats.settled})` : ""}
          </span>
        </button>
        <div className="hp-stat">
          <span className="hp-stat-value">{stats.settled}</span>
          <span className="hp-stat-label">Matches settled</span>
        </div>
      </section>

      <div className="hp-toolbar">
        {view === "predictions" ? (
          <div className="hp-tabs" role="tablist" aria-label="Choose a day">
            {(Object.keys(dayLabels) as DayFilter[]).map((d) => (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={day === d}
                className={day === d ? "hp-tab is-active" : "hp-tab"}
                onClick={() => setDay(d)}
              >
                {dayLabels[d]}
              </button>
            ))}
          </div>
        ) : (
          <div className="hp-tabs" role="tablist" aria-label="Filter results">
            {(Object.keys(resultLabels) as ResultFilter[]).map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={resultFilter === r}
                className={resultFilter === r ? "hp-tab is-active" : "hp-tab"}
                onClick={() => setResultFilter(r)}
              >
                {resultLabels[r]}
              </button>
            ))}
          </div>
        )}

        <div className="hp-filters">
          <select aria-label="League" className="hp-select" value={league} onChange={(e) => setLeague(e.target.value)}>
            <option value="all">All leagues</option>
            {leagues.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          {view === "predictions" && (
            <label className="auth-checkbox hp-value-toggle">
              <input type="checkbox" checked={valueOnly} onChange={(e) => setValueOnly(e.target.checked)} />
              Value picks only
            </label>
          )}
        </div>
      </div>

      {view === "predictions" ? (
        <Section
          loading={upcoming.loading}
          error={upcoming.error}
          onRetry={upcoming.reload}
          empty={visibleUpcoming.length === 0}
          emptyText="No predictions match these filters. Try another day or league."
        >
          <ul className="hp-list">
            {visibleUpcoming.map((m) => (
              <li key={m._id}>
                <MatchCard match={m} />
              </li>
            ))}
          </ul>
        </Section>
      ) : (
        <>
          {form.length > 0 && (
            <div className="rs-form" aria-label="Last settled predictions">
              <span className="rs-form-label">Recent form</span>
              <span className="rs-form-dots">
                {form.map((m) => (
                  <i
                    key={m._id}
                    className={isCorrect(m) ? "rs-dot is-correct" : "rs-dot is-missed"}
                    title={`${m.home.name} ${m.result?.homeGoals}–${m.result?.awayGoals} ${m.away.name}: ${
                      isCorrect(m) ? "correct" : "missed"
                    }`}
                  />
                ))}
              </span>
              <span className="rs-form-note">Last {form.length} settled</span>
            </div>
          )}

          <Section
            loading={finishedRaw.loading}
            error={finishedRaw.error}
            onRetry={finishedRaw.reload}
            empty={visibleResults.length === 0}
            emptyText={
              finished.length === 0
                ? "No final scores yet. Results appear here once matches finish."
                : "No results match these filters."
            }
          >
            <ul className="rs-list">
              {visibleResults.map((m) => (
                <li key={m._id}>
                  <ResultCard match={m} />
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}

      <p className="hp-disclaimer">
        Predictions are probabilities, not guarantees. Only bet what you can afford to lose. Over 18s only.
      </p>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Loading / error / empty wrapper                                     */
/* ------------------------------------------------------------------ */
function Section({
  loading,
  error,
  onRetry,
  empty,
  emptyText,
  children,
}: {
  loading: boolean;
  error: string;
  onRetry: () => void;
  empty: boolean;
  emptyText: string;
  children: React.ReactNode;
}) {
  if (loading) {
    return (
      <ul className="hp-list" aria-busy="true" aria-label="Loading">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <div className="mc-card mc-skeleton" />
          </li>
        ))}
      </ul>
    );
  }
  if (error) {
    return (
      <div className="hp-state">
        <p>{error}</p>
        <button type="button" className="btn btn-outline" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  if (empty) return <p className="hp-state">{emptyText}</p>;
  return <>{children}</>;
}

/* ------------------------------------------------------------------ */
/* Upcoming match card                                                 */
/* ------------------------------------------------------------------ */
function Crest({ name, side }: { name: string; side: "home" | "away" }) {
  return (
    <span className={`mc-crest mc-crest-${side}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

function MatchCard({ match: m }: { match: Match }) {
  const p = m.prediction ?? {};
  const missing = (m.home.absences?.length ?? 0) + (m.away.absences?.length ?? 0);
  const outcomes = [
    { key: "home", name: "Home win", prob: p.homeWin, odds: m.odds?.home },
    { key: "draw", name: "Draw", prob: p.draw, odds: m.odds?.draw },
    { key: "away", name: "Away win", prob: p.awayWin, odds: m.odds?.away },
  ] as const;

  return (
    <Link to={`/match/${m._id}`} className="mc-card">
      <div className="mc-head">
        <span className="mc-league">{m.league}</span>
        <time className="mc-time" dateTime={m.kickoff}>
          {formatKickoff(m.kickoff)}
        </time>
      </div>

      <div className="mc-teams">
        <div className="mc-team">
          <Crest name={m.home.name} side="home" />
          <span className="mc-team-name">{m.home.name}</span>
        </div>
        <span className="mc-vs">VS</span>
        <div className="mc-team">
          <Crest name={m.away.name} side="away" />
          <span className="mc-team-name">{m.away.name}</span>
        </div>
      </div>

      <div className="mc-bar" role="img" aria-label={`${m.home.name} ${pct(p.homeWin)}, draw ${pct(p.draw)}, ${m.away.name} ${pct(p.awayWin)}`}>
        <span className="mc-bar-home" style={{ width: pct(p.homeWin) }} />
        <span className="mc-bar-draw" style={{ width: pct(p.draw) }} />
        <span className="mc-bar-away" style={{ width: pct(p.awayWin) }} />
      </div>

      <div className="mc-outcomes">
        {outcomes.map((o) => (
          <div key={o.key} className={p.predictedOutcome === o.key ? "mc-outcome is-pick" : "mc-outcome"}>
            <span className="mc-outcome-name">{o.name}</span>
            <span className="mc-outcome-prob">{pct(o.prob)}</span>
            <span className="mc-outcome-odds">{o.odds ? `Odds ${o.odds.toFixed(2)}` : "No odds"}</span>
          </div>
        ))}
      </div>

      <div className="mc-foot">
        <span className="mc-pick">
          <span className="mc-pick-label">Our pick</span>
          <strong>{outcomeLabel(m, p.predictedOutcome)}</strong>
        </span>
        <span className="mc-tags">
          {missing > 0 && <span className="pp-tag">{missing} missing</span>}
          {p.isValuePick && <span className="pp-tag pp-tag-value">Value pick</span>}
        </span>
      </div>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Finished match card                                                 */
/* ------------------------------------------------------------------ */
function ResultCard({ match: m }: { match: Match }) {
  const p = m.prediction ?? {};
  const correct = isCorrect(m);
  const actual = actualOutcome(m);
  const state = correct === null ? "unknown" : correct ? "correct" : "missed";
  const winner = actual === "home" ? "home" : actual === "away" ? "away" : null;

  return (
    <Link to={`/match/${m._id}`} className={`rs-card is-${state}`}>
      <div className="mc-head">
        <span className="mc-league">{m.league}</span>
        <time className="mc-time" dateTime={m.kickoff}>
          {shortDate(m.kickoff)} · Full time
        </time>
      </div>

      <div className="rs-scoreline">
        <div className={winner === "home" ? "rs-side rs-side-home is-winner" : "rs-side rs-side-home"}>
          <span className="rs-name">{m.home.name}</span>
          <Crest name={m.home.name} side="home" />
        </div>
        <div className="rs-score" aria-label={`Final score ${m.result?.homeGoals} to ${m.result?.awayGoals}`}>
          <span>{m.result?.homeGoals}</span>
          <span className="rs-score-dash">–</span>
          <span>{m.result?.awayGoals}</span>
        </div>
        <div className={winner === "away" ? "rs-side rs-side-away is-winner" : "rs-side rs-side-away"}>
          <Crest name={m.away.name} side="away" />
          <span className="rs-name">{m.away.name}</span>
        </div>
      </div>

      <div className="rs-foot">
        <span className="rs-predicted">
          <span className="mc-pick-label">We predicted</span>
          <strong>{outcomeLabel(m, p.predictedOutcome)}</strong>
          {typeof p.confidence === "number" && <span className="rs-conf">{pct(p.confidence)}</span>}
        </span>
        <span className={`rs-verdict is-${state}`}>
          {state === "correct" && (
            <>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Correct
            </>
          )}
          {state === "missed" && (
            <>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
              Missed
            </>
          )}
          {state === "unknown" && "Settled"}
        </span>
      </div>
    </Link>
  );
}

export default HomePage;
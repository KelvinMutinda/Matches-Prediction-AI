import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { API_URL, authHeaders, formatKickoff, outcomeLabel, pct, type Match } from "../Pages/match";
import Header from "../nav/Header";

type Tab = "all" | "upcoming" | "awaiting" | "finished" | "drafts";

const tabLabels: Record<Tab, string> = {
  all: "All",
  upcoming: "Upcoming",
  awaiting: "Awaiting result",
  finished: "Finished",
  drafts: "Drafts",
};

const isAwaitingResult = (m: Match) =>
  m.status !== "finished" && m.status !== "cancelled" && new Date(m.kickoff) < new Date();

function AdminDashboard() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resultFor, setResultFor] = useState<Match | null>(null);
  const [deleteFor, setDeleteFor] = useState<Match | null>(null);

  const loadMatches = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/matches`, { headers: authHeaders() });
      if (res.status === 401 || res.status === 403) throw new Error("Log in as an admin to see this page.");
      if (!res.ok) throw new Error("Matches could not be loaded. Try again.");
      const data = await res.json();
      setMatches(Array.isArray(data) ? data : data.matches ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Matches could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatches();
  }, []);


  const stats = useMemo(() => {
    const now = new Date();
    const settled = matches.filter((m) => m.predictionCorrect === true || m.predictionCorrect === false);
    const correct = settled.filter((m) => m.predictionCorrect).length;
    return {
      total: matches.length,
      upcoming: matches.filter((m) => new Date(m.kickoff) >= now && m.status === "scheduled").length,
      awaiting: matches.filter(isAwaitingResult).length,
      accuracy: settled.length ? `${Math.round((correct / settled.length) * 100)}%` : "–",
      settled: settled.length,
      correct,
    };
  }, [matches]);

  // ---------- Filtered table ----------
  const rows = useMemo(() => {
    const now = new Date();
    const q = search.trim().toLowerCase();
    return matches
      .filter((m) => {
        if (tab === "upcoming" && !(new Date(m.kickoff) >= now && m.status === "scheduled")) return false;
        if (tab === "awaiting" && !isAwaitingResult(m)) return false;
        if (tab === "finished" && m.status !== "finished") return false;
        if (tab === "drafts" && m.isPublished) return false;
        if (q && ![m.home.name, m.away.name, m.league].some((s) => s.toLowerCase().includes(q))) return false;
        return true;
      })
      .sort((a, b) => new Date(b.kickoff).getTime() - new Date(a.kickoff).getTime());
  }, [matches, tab, search]);

  const replaceMatch = (updated: Match) =>
    setMatches((list) => list.map((m) => (m._id === updated._id ? updated : m)));

  // ---------- Actions ----------
  const togglePublish = async (m: Match) => {
    setBusyId(m._id);
    setNotice("");
    try {
      const res = await fetch(`${API_URL}/api/matches/${m._id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ isPublished: !m.isPublished }),
      });
      if (!res.ok) throw new Error();
      replaceMatch(await res.json());
      setNotice(`${m.home.name} vs ${m.away.name} ${m.isPublished ? "unpublished" : "published"}.`);
    } catch {
      setError("The change could not be saved. Try again.");
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteFor) return;
    const m = deleteFor;
    setBusyId(m._id);
    try {
      const res = await fetch(`${API_URL}/api/matches/${m._id}`, { method: "DELETE", headers: authHeaders() });
      if (!res.ok) throw new Error();
      setMatches((list) => list.filter((x) => x._id !== m._id));
      setNotice(`${m.home.name} vs ${m.away.name} deleted.`);
    } catch {
      setError("The match could not be deleted. Try again.");
    } finally {
      setBusyId(null);
      setDeleteFor(null);
    }
  };

  return (
    <main className="ad-page">
      <div className="pp-header">
        <div>
          <h1 className="pp-title">Admin dashboard</h1>
          <p className="pp-subtitle">Manage matches, publish predictions and enter final scores.</p>
        </div>
        <Link to="/admin/post-prediction" className="btn btn-solid">
          Post prediction
        </Link>
      </div>

      <section className="ad-stats" aria-label="Summary">
        <div className="ad-stat">
          <span className="ad-stat-value">{stats.total}</span>
          <span className="ad-stat-label">Matches</span>
        </div>
        <div className="ad-stat">
          <span className="ad-stat-value">{stats.upcoming}</span>
          <span className="ad-stat-label">Upcoming</span>
        </div>
        <button type="button" className="ad-stat ad-stat-action" onClick={() => setTab("awaiting")}>
          <span className="ad-stat-value">{stats.awaiting}</span>
          <span className="ad-stat-label">Need a result</span>
        </button>
        <div className="ad-stat">
          <span className="ad-stat-value">{stats.accuracy}</span>
          <span className="ad-stat-label">
            Accuracy ({stats.correct} of {stats.settled})
          </span>
        </div>
      </section>

      {error && (
        <p className="auth-alert auth-alert-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="auth-alert auth-alert-success" role="status">
          {notice}
        </p>
      )}

      <section className="ad-panel">
        <div className="ad-toolbar">
          <div className="hp-tabs" role="tablist" aria-label="Filter matches">
            {(Object.keys(tabLabels) as Tab[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                className={tab === t ? "hp-tab is-active" : "hp-tab"}
                onClick={() => setTab(t)}
              >
                {tabLabels[t]}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="ad-search"
            placeholder="Search team or league"
            aria-label="Search matches"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <p className="hp-state">Loading matches…</p>
        ) : rows.length === 0 ? (
          <div className="hp-state">
            <p>No matches here yet.</p>
            <Link to="/add/predictions" className="btn btn-outline">
              Post a prediction
            </Link>
          </div>
        ) : (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Match</th>
                  <th>Kick-off</th>
                  <th>Prediction</th>
                  <th>Result</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m._id}>
                    <td>
                      <span className="ad-match">
                        {m.home.name} vs {m.away.name}
                      </span>
                      <span className="ad-sub">{m.league}</span>
                    </td>
                    <td className="ad-nowrap">{formatKickoff(m.kickoff)}</td>
                    <td>
                      {outcomeLabel(m, m.prediction?.predictedOutcome)}
                      <span className="ad-sub">{pct(m.prediction?.confidence)}</span>
                    </td>
                    <td>
                      {m.status === "finished" ? (
                        <>
                          {m.result?.homeGoals} – {m.result?.awayGoals}
                          <span className={m.predictionCorrect ? "ad-sub ad-correct" : "ad-sub ad-wrong"}>
                            {m.predictionCorrect ? "Correct" : "Wrong"}
                          </span>
                        </>
                      ) : (
                        <span className="ad-sub">–</span>
                      )}
                    </td>
                    <td>
                      <span className={m.isPublished ? "pp-tag pp-tag-value" : "pp-tag"}>
                        {m.isPublished ? "Published" : "Draft"}
                      </span>
                      {isAwaitingResult(m) && <span className="pp-tag ad-tag-warn">Needs result</span>}
                    </td>
                    <td>
                      <div className="ad-actions">
                        <button
                          type="button"
                          className="btn btn-outline pp-btn-small"
                          disabled={busyId === m._id}
                          onClick={() => togglePublish(m)}
                        >
                          {m.isPublished ? "Unpublish" : "Publish"}
                        </button>
                        <button type="button" className="btn btn-outline pp-btn-small" onClick={() => setResultFor(m)}>
                          {m.status === "finished" ? "Edit result" : "Enter result"}
                        </button>
                        <button type="button" className="pp-remove" onClick={() => setDeleteFor(m)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {resultFor && (
        <ResultDialog
          match={resultFor}
          onClose={() => setResultFor(null)}
          onSaved={(updated) => {
            replaceMatch(updated);
            setNotice(`Result saved for ${updated.home.name} vs ${updated.away.name}.`);
            setResultFor(null);
          }}
        />
      )}

      {deleteFor && (
        <div className="ad-overlay" role="dialog" aria-modal="true" aria-labelledby="delete-title">
          <div className="ad-dialog">
            <h2 id="delete-title" className="ad-dialog-title">
              Delete this match?
            </h2>
            <p className="pp-subtitle">
              {deleteFor.home.name} vs {deleteFor.away.name} and its prediction will be removed permanently.
            </p>
            <div className="ad-dialog-actions">
              <button type="button" className="btn btn-outline" onClick={() => setDeleteFor(null)}>
                Cancel
              </button>
              <button type="button" className="btn ad-btn-danger" disabled={busyId !== null} onClick={confirmDelete}>
                Delete match
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function ResultDialog({
  match,
  onClose,
  onSaved,
}: {
  match: Match;
  onClose: () => void;
  onSaved: (m: Match) => void;
}) {
  const [homeGoals, setHomeGoals] = useState(match.result?.homeGoals?.toString() ?? "");
  const [awayGoals, setAwayGoals] = useState(match.result?.awayGoals?.toString() ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const h = Number(homeGoals);
    const a = Number(awayGoals);
    if (homeGoals === "" || awayGoals === "" || h < 0 || a < 0 || !Number.isInteger(h) || !Number.isInteger(a)) {
      setError("Enter whole numbers of 0 or more for both scores.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/matches/${match._id}/result`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ homeGoals: h, awayGoals: a }),
      });
      if (!res.ok) throw new Error();
      onSaved(await res.json());
    } catch {
      setError("The result could not be saved. Try again.");
      setSaving(false);
    }
  };

  return (
    <>
    <Header/>
    <div className="ad-overlay" role="dialog" aria-modal="true" aria-labelledby="result-title">
      <form className="ad-dialog" onSubmit={handleSubmit} noValidate>
        <h2 id="result-title" className="ad-dialog-title">
          Final score
        </h2>
        <p className="pp-subtitle">The prediction will be marked correct or wrong automatically.</p>

        {error && <p className="auth-alert auth-alert-error">{error}</p>}

        <div className="ad-score">
          <div className="auth-field">
            <label htmlFor="home-goals">{match.home.name}</label>
            <input id="home-goals" type="number" min={0} value={homeGoals} onChange={(e) => setHomeGoals(e.target.value)} autoFocus />
          </div>
          <span className="ad-score-dash">–</span>
          <div className="auth-field">
            <label htmlFor="away-goals">{match.away.name}</label>
            <input id="away-goals" type="number" min={0} value={awayGoals} onChange={(e) => setAwayGoals(e.target.value)} />
          </div>
        </div>

        <div className="ad-dialog-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-solid" disabled={saving}>
            {saving ? "Saving…" : "Save result"}
          </button>
        </div>
      </form>
    </div>
    </>
  );
}

export default AdminDashboard;
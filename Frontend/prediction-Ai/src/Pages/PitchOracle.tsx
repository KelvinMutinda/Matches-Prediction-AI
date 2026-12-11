import { useEffect, useMemo, useState } from "react";

const API = "http://localhost:8000";

type Team = { name: string; league: string };
type Probs = { H: number; D: number; A: number };
type Prediction = {
  home: string;
  away: string;
  probs: Probs;
  double_chance: { "1X": number; X2: number; "12": number };
  expected_goals: { home: number; away: number };
  over_2_5: number;
  pick: string;
  confidence: number;
};
type Leg = { match: string; pick: string; prob: number; fair_odds: number };
type Slip = {
  name: string;
  description: string;
  legs: Leg[];
  combined_prob: number;
  combined_fair_odds: number;
};
type Metrics = {
  trained_on: number;
  n_test: number;
  test_from: string;
  accuracy: number;
  log_loss: number;
  baseline_home_accuracy: number;
  baseline_log_loss: number;
  confidence: { threshold: number; matches: number; hit_rate: number }[];
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

async function request<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(
    `${API}${path}`,
    body === undefined
      ? undefined
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

function ProbBar({ p }: { p: Probs }) {
  return (
    <div className="po-bar" role="img" aria-label={`Home ${pct(p.H)}, draw ${pct(p.D)}, away ${pct(p.A)}`}>
      <div className="po-seg po-seg-home" style={{ width: `${p.H * 100}%` }}>{pct(p.H)}</div>
      <div className="po-seg po-seg-draw" style={{ width: `${p.D * 100}%` }}>{pct(p.D)}</div>
      <div className="po-seg po-seg-away" style={{ width: `${p.A * 100}%` }}>{pct(p.A)}</div>
    </div>
  );
}

function TeamSelect({
  value,
  onChange,
  placeholder,
  groups,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  groups: Record<string, Team[]>;
}) {
  return (
    <select className="po-select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {Object.entries(groups).map(([league, list]) => (
        <optgroup key={league} label={league}>
          {list.map((t) => (
            <option key={t.name} value={t.name}>{t.name}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export default function PitchOracle() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [home, setHome] = useState("");
  const [away, setAway] = useState("");
  const [fixtures, setFixtures] = useState<Prediction[]>([]);
  const [slips, setSlips] = useState<Slip[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      request<{ teams: Team[] }>("/teams"),
      request<Metrics>("/metrics"),
    ])
      .then(([t, m]) => {
        setTeams(t.teams);
        setMetrics(m);
      })
      .catch(() => setError(`Cannot reach the PitchOracle API at ${API}. Is it running?`));
  }, []);

  const groups = useMemo(() => {
    const g: Record<string, Team[]> = {};
    teams.forEach((t) => (g[t.league] ??= []).push(t));
    return g;
  }, [teams]);

  const addFixture = async () => {
    setError("");
    if (!home || !away) return setError("Choose both teams.");
    if (home === away) return setError("Choose two different teams.");
    if (fixtures.some((f) => f.home === home && f.away === away)) return setError("That fixture is already added.");
    setBusy(true);
    try {
      const p = await request<Prediction>("/predict", { home, away });
      setFixtures((f) => [...f, p]);
      setSlips([]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const loadSample = async () => {
    setError("");
    setBusy(true);
    try {
      const s = await request<{ fixtures: { home: string; away: string }[] }>("/sample-fixtures");
      const preds = await Promise.all(s.fixtures.map((f) => request<Prediction>("/predict", f)));
      setFixtures(preds);
      setSlips([]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const buildSlips = async () => {
    setError("");
    setBusy(true);
    try {
      const r = await request<{ slips: Slip[] }>("/slips", {
        fixtures: fixtures.map((f) => ({ home: f.home, away: f.away })),
      });
      setSlips(r.slips);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeFixture = (i: number) => {
    setFixtures((f) => f.filter((_, idx) => idx !== i));
    setSlips([]);
  };

  return (
    <div className="po-page">
      <h1 className="po-title">PitchOracle AI</h1>
      <p className="po-sub">
        Match outcome probabilities from team strength (Elo), recent form and expected goals.
        These are probabilities, not guarantees.
      </p>

      {error && <div className="po-error">{error}</div>}

      {metrics && (
        <section className="po-card">
          <h2>Model report card</h2>
          <p className="po-muted">
            Tested on {metrics.n_test} matches from {metrics.test_from} onward (never seen in training).
          </p>
          <div className="po-stats">
            <div><span>{pct(metrics.accuracy)}</span>Accuracy</div>
            <div><span>{pct(metrics.baseline_home_accuracy)}</span>"Always home" baseline</div>
            <div><span>{metrics.log_loss.toFixed(3)}</span>Log loss (lower is better)</div>
            <div><span>{metrics.baseline_log_loss.toFixed(3)}</span>Baseline log loss</div>
          </div>
          {metrics.confidence.length > 0 && (
            <>
              <h3>Hit rate when the model is confident</h3>
              {metrics.confidence.map((c) => (
                <div key={c.threshold} className="po-conf-row">
                  <span className="po-conf-label">≥ {pct(c.threshold)} confident</span>
                  <div className="po-conf-track">
                    <div className="po-conf-fill" style={{ width: `${c.hit_rate * 100}%` }} />
                  </div>
                  <span className="po-conf-val">{pct(c.hit_rate)} · {c.matches} matches</span>
                </div>
              ))}
            </>
          )}
        </section>
      )}

      <section className="po-card">
        <h2>Build your fixtures</h2>
        <div className="po-row">
          <TeamSelect value={home} onChange={setHome} placeholder="Home team" groups={groups} />
          <span className="po-vs">vs</span>
          <TeamSelect value={away} onChange={setAway} placeholder="Away team" groups={groups} />
          <button className="po-btn" onClick={addFixture} disabled={busy}>Add fixture</button>
        </div>
        <div className="po-row">
          <button className="po-btn po-btn-ghost" onClick={loadSample} disabled={busy}>
            Load 10 sample fixtures (for testing)
          </button>
          <button
            className="po-btn"
            onClick={buildSlips}
            disabled={busy || fixtures.length < 5}
            title={fixtures.length < 5 ? "Add at least 5 fixtures (10 teams)" : ""}
          >
            Build 3 slips ({fixtures.length}/5+ fixtures)
          </button>
        </div>

        {fixtures.map((f, i) => (
          <div key={`${f.home}-${f.away}`} className="po-fixture">
            <div className="po-fixture-head">
              <strong>{f.home} vs {f.away}</strong>
              <button className="po-x" onClick={() => removeFixture(i)} aria-label="Remove fixture">✕</button>
            </div>
            <ProbBar p={f.probs} />
            <div className="po-legend">
              <span>Home win</span><span>Draw</span><span>Away win</span>
            </div>
            <div className="po-meta">
              Pick: <strong>{f.pick}</strong> ({pct(f.confidence)}) · Expected goals {f.expected_goals.home} – {f.expected_goals.away} · Over 2.5: {pct(f.over_2_5)}
            </div>
          </div>
        ))}
      </section>

      {slips.length > 0 && (
        <section className="po-slips">
          {slips.map((s) => (
            <div key={s.name} className="po-card">
              <h2>{s.name}</h2>
              <p className="po-muted">{s.description}</p>
              {s.legs.map((l) => (
                <div key={l.match} className="po-leg">
                  <div>
                    <div className="po-leg-match">{l.match}</div>
                    <div className="po-leg-pick">{l.pick}</div>
                  </div>
                  <div className="po-leg-prob">{pct(l.prob)}</div>
                </div>
              ))}
              <div className="po-total">
                <span>All legs win: <strong>{pct(s.combined_prob)}</strong></span>
                <span>Fair odds: <strong>{s.combined_fair_odds}</strong></span>
              </div>
            </div>
          ))}
          <p className="po-muted">
            Combined probability multiplies the legs, assuming they are independent. Fair odds are what the
            price would be with no bookmaker margin; real odds are lower.
          </p>
        </section>
      )}
    </div>
  );
}
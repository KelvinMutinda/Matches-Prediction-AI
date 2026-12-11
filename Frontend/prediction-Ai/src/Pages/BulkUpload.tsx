import { useMemo, useRef, useState, type DragEvent } from "react";
import { parseGames, toPayload, type ParsedGame } from "./bulkParse";

type RowState = { status: "pending" | "saving" | "saved" | "failed"; message?: string };

const MAX_ROWS = 500;

const TEMPLATE_HEADERS = [
  "League", "Season", "Date", "Time", "Venue", "Home Team", "Away Team", "Home Form", "Away Form",
  "Home Lineup Strength", "Away Lineup Strength", "Odds Home", "Odds Draw", "Odds Away",
  "Prob Home %", "Prob Draw %", "Prob Away %", "Model Version",
];

type Props = {
  apiUrl: string;
  /** Called with the league names that were saved, so the form's league list can grow. */
  onUploaded?: (leagues: string[]) => void;
};

export default function BulkUpload({ apiUrl, onUploaded }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [games, setGames] = useState<ParsedGame[]>([]);
  const [states, setStates] = useState<Record<number, RowState>>({});
  const [problem, setProblem] = useState("");
  const [publish, setPublish] = useState(true);
  const [reading, setReading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [done, setDone] = useState<{ saved: number; failed: number } | null>(null);

  const valid = useMemo(() => games.filter((g) => g.errors.length === 0), [games]);
  const withPrediction = valid.filter((g) => g.probs).length;
  const invalid = games.length - valid.length;
  // Games that still need saving. After a partial failure only these are sent again.
  const queue = valid.filter((g) => states[g.row]?.status !== "saved");
  const alreadySaved = valid.length - queue.length;

  const reset = () => {
    setFileName("");
    setGames([]);
    setStates({});
    setProblem("");
    setDone(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  /* ---------- read the file ---------- */
  const readFile = async (file: File) => {
    reset();
    setFileName(file.name);
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setProblem("Choose an Excel file (.xlsx or .xls) or a .csv file.");
      return;
    }
    setReading(true);
    try {
      const XLSX = await import("xlsx");
      // raw: true keeps CSV text as typed. Otherwise 05/12/2026 is guessed as month/day.
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", raw: /\.csv$/i.test(file.name) });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });

      if (rows.length === 0) throw new Error("The first sheet has no rows. Use the template and fill in one game per row.");
      if (rows.length > MAX_ROWS) throw new Error(`A file can have up to ${MAX_ROWS} games. This one has ${rows.length}. Split it and upload in parts.`);

      const result = parseGames(rows);
      if (result.missingColumns.length) {
        throw new Error(`These columns are missing: ${result.missingColumns.join(", ")}. Download the template to see the right headings.`);
      }
      if (result.games.length === 0) throw new Error("No games were found in the first sheet.");
      setGames(result.games);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "That file could not be read. Check it is a valid Excel file.");
    } finally {
      setReading(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) readFile(f);
  };

  /* ---------- template ---------- */
  const downloadTemplate = async () => {
    const XLSX = await import("xlsx");
    const sample = [
      ["Premier League", "2026/27", "2026-12-12", "17:30", "Emirates Stadium", "Arsenal", "Chelsea", "WWDWW", "LDWLW", 88, 82, 1.95, 3.6, 4.1, 52, 25, 23, "v1.0"],
      ["La Liga", "2026/27", "2026-12-13", "21:00", "", "Sevilla", "Valencia", "", "", "", "", 2.4, 3.2, 3.1, "", "", "", ""],
    ];
    const guide = [
      ["Column", "Notes"],
      ["League, Date, Time, Home Team, Away Team", "Required on every row."],
      ["Date", "2026-12-12 or 12/12/2026 (day first), or a real Excel date."],
      ["Time", "24-hour, for example 17:30. Read as your local time."],
      ["Form", "Optional. Up to five letters, only W, D or L."],
      ["Lineup Strength", "Optional. 0 to 100."],
      ["Odds", "Optional, but fill all three or none. 1.00 or higher."],
      ["Prob %", "Optional, but fill all three or none. Must add up to 100. A game with no probabilities is saved as a draft."],
    ];
    const wb = XLSX.utils.book_new();
    const games = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...sample]);
    games["!cols"] = TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(12, h.length + 2) }));
    XLSX.utils.book_append_sheet(wb, games, "Games");
    const info = XLSX.utils.aoa_to_sheet(guide);
    info["!cols"] = [{ wch: 40 }, { wch: 90 }];
    XLSX.utils.book_append_sheet(wb, info, "How to fill");
    XLSX.writeFile(wb, "games-template.xlsx");
  };

  /* ---------- save ---------- */
  const upload = async () => {
    if (queue.length === 0 || uploading) return;
    const todo = queue;
    setUploading(true);
    setDone(null);
    setProblem("");
    setStates((s) => ({ ...s, ...Object.fromEntries(todo.map((g) => [g.row, { status: "pending" } as RowState])) }));

    const token = localStorage.getItem("token") ?? "";
    let saved = alreadySaved;
    let failed = 0;
    const leagues = new Set<string>();

    for (const g of todo) {
      setStates((s) => ({ ...s, [g.row]: { status: "saving" } }));
      try {
        const res = await fetch(`${apiUrl}/api/matches`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(toPayload(g, publish)),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 || res.status === 403) {
          setStates((s) => ({ ...s, [g.row]: { status: "failed", message: "Session expired or not an admin." } }));
          setProblem("Your session has expired or you are not an admin. Log in again, then upload the games that did not save.");
          failed = todo.length - (saved - alreadySaved);
          break;
        }
        if (!res.ok) throw new Error(data.message ?? "Could not be saved.");
        saved++;
        leagues.add(g.league);
        setStates((s) => ({ ...s, [g.row]: { status: "saved" } }));
      } catch (err) {
        failed++;
        setStates((s) => ({ ...s, [g.row]: { status: "failed", message: err instanceof Error ? err.message : "Could not be saved." } }));
      }
    }

    // Rows the loop never reached (for example after a session expiry) are not "waiting" any more.
    setStates((s) =>
      Object.fromEntries(
        Object.entries(s).map(([k, v]) => [k, v.status === "pending" || v.status === "saving" ? { status: "failed", message: "Not attempted." } : v]),
      ) as Record<number, RowState>,
    );
    setUploading(false);
    setDone({ saved, failed });
    if (saved) onUploaded?.([...leagues]);
  };

  const rowLabel = (g: ParsedGame) => `${g.home.name || "?"} vs ${g.away.name || "?"}`;

  return (
    <section className="pp-card bu-card" aria-labelledby="bu-title">
      <div className="bu-head">
        <div>
          <h2 id="bu-title" className="pp-card-title bu-title">Upload games from Excel</h2>
          <p className="pp-subtitle">Add many games at once. One game per row, first sheet only.</p>
        </div>
        <button type="button" className="btn btn-outline pp-btn-small" onClick={downloadTemplate}>
          Download template
        </button>
      </div>

      {games.length === 0 && (
        <label
          className={dragging ? "bu-drop is-over" : "bu-drop"}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="bu-file"
            onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
          />
          <svg viewBox="0 0 24 24" className="bu-drop-icon" aria-hidden="true">
            <path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="bu-drop-main">{reading ? "Reading file…" : "Drop an Excel file here, or click to choose one"}</span>
          <span className="bu-drop-sub">.xlsx, .xls or .csv, up to {MAX_ROWS} games</span>
        </label>
      )}

      {problem && (
        <p className="auth-alert auth-alert-error bu-alert" role="alert">{problem}</p>
      )}

      {games.length > 0 && (
        <>
          <div className="bu-summary">
            <span className="bu-file-name">{fileName}</span>
            <span className="pp-tag pp-tag-value">{valid.length} ready</span>
            {invalid > 0 && <span className="pp-tag bu-tag-bad">{invalid} with errors</span>}
            {valid.length > withPrediction && <span className="pp-tag">{valid.length - withPrediction} without prediction</span>}
            {!uploading && (
              <button type="button" className="pp-remove bu-clear" onClick={reset}>Choose another file</button>
            )}
          </div>

          <div className="bu-table-wrap">
            <table className="bu-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Kick-off</th>
                  <th>League</th>
                  <th>Match</th>
                  <th>Odds 1 / X / 2</th>
                  <th>Prediction %</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {games.map((g) => {
                  const st = states[g.row];
                  const bad = g.errors.length > 0;
                  return (
                    <tr key={g.row} className={bad ? "is-bad" : undefined}>
                      <td className="bu-num">{g.row}</td>
                      <td className="bu-nowrap">{g.dateText}<span className="bu-sub">{g.timeText}</span></td>
                      <td>{g.league || "–"}</td>
                      <td className="bu-match">{rowLabel(g)}</td>
                      <td className="bu-num">{g.odds ? `${g.odds.home.toFixed(2)} / ${g.odds.draw.toFixed(2)} / ${g.odds.away.toFixed(2)}` : "–"}</td>
                      <td className="bu-num">
                        {g.probs ? `${Math.round(g.probs.home * 100)} / ${Math.round(g.probs.draw * 100)} / ${Math.round(g.probs.away * 100)}` : "–"}
                      </td>
                      <td>
                        {st?.status === "saved" && <span className="pp-tag pp-tag-value">Saved</span>}
                        {st?.status === "saving" && <span className="pp-tag">Saving…</span>}
                        {st?.status === "pending" && <span className="pp-tag">Waiting</span>}
                        {st?.status === "failed" && <span className="pp-tag bu-tag-bad">Not saved</span>}
                        {!st && !bad && <span className="pp-tag">Ready</span>}
                        {!st && bad && <span className="pp-tag bu-tag-bad">Fix in Excel</span>}
                        {st?.message && <span className="bu-issue">{st.message}</span>}
                        {!st && g.errors.map((e) => <span key={e} className="bu-issue">{e}</span>)}
                        {!st && !bad && g.warnings.map((w) => <span key={w} className="bu-warn">{w}</span>)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {done && (
            <p className={done.failed ? "auth-alert auth-alert-error bu-alert" : "auth-alert auth-alert-success bu-alert"} role="status">
              {done.saved} game{done.saved === 1 ? "" : "s"} saved{done.failed ? `, ${done.failed} not saved. See the Status column.` : "."}
            </p>
          )}

          <div className="bu-actions">
            <label className="auth-checkbox">
              <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} disabled={uploading} />
              Publish games that have a prediction
            </label>
            <button type="button" className="auth-submit" onClick={upload} disabled={uploading || queue.length === 0}>
              {uploading
                ? "Uploading…"
                : alreadySaved > 0
                  ? `Retry ${queue.length} game${queue.length === 1 ? "" : "s"}`
                  : `Upload ${queue.length} game${queue.length === 1 ? "" : "s"}`}
            </button>
          </div>
          {invalid > 0 && !uploading && (
            <p className="pp-empty">Rows with errors are skipped. Fix them in Excel and upload that file again.</p>
          )}
        </>
      )}
    </section>
  );
}
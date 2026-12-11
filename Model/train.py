"""Train PitchOracle AI.  Run:  python train.py"""
import io
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import requests
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import accuracy_score, log_loss

from features import LABELS, TeamState

LEAGUES = {"E0": "Premier League", "SP1": "La Liga", "D1": "Bundesliga", "I1": "Serie A", "F1": "Ligue 1"}
SEASONS = ["1920", "2021", "2122", "2223", "2324", "2425", "2526", "2627"]
CORE = ["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG", "FTR"]
OPTIONAL = ["HST", "AST"]
HERE = Path(__file__).parent


def read_csv_bytes(raw: bytes, league: str) -> pd.DataFrame:
    df = pd.read_csv(io.BytesIO(raw), encoding="latin-1", on_bad_lines="skip")
    df = df.reindex(columns=CORE + OPTIONAL).dropna(subset=CORE)
    df["League"] = league
    return df


def load_data() -> pd.DataFrame:
    frames = []
    for s in SEASONS:                                   # 1) download from football-data.co.uk
        for code, name in LEAGUES.items():
            url = f"https://www.football-data.co.uk/mmz4281/{s}/{code}.csv"
            try:
                r = requests.get(url, timeout=30)
                r.raise_for_status()
                frames.append(read_csv_bytes(r.content, name))
                print(f"ok    {s} {code}")
            except Exception as e:
                print(f"skip  {s} {code}: {e}")
    for p in sorted((HERE / "data").glob("*.csv")):     # 2) any CSV you drop into Model/data/
        try:
            frames.append(read_csv_bytes(p.read_bytes(), p.stem))
            print(f"local {p.name}")
        except Exception as e:
            print(f"skip  {p.name}: {e}")
    if not frames:
        raise SystemExit("No data found. Check your internet or put CSVs in Model/data/")

    data = pd.concat(frames, ignore_index=True)
    data["Date"] = pd.to_datetime(data["Date"], dayfirst=True, format="mixed", errors="coerce")
    data = data[data["FTR"].isin(LABELS)].dropna(subset=["Date"])
    data = data.drop_duplicates(subset=["Date", "HomeTeam", "AwayTeam"])
    return data.sort_values("Date", kind="stable").reset_index(drop=True)


def build(data: pd.DataFrame):
    state = TeamState()
    X, y, dates = [], [], []
    for r in data.itertuples(index=False):
        X.append(state.features(r.HomeTeam, r.AwayTeam))   # features BEFORE the match
        y.append(LABELS.index(r.FTR))
        dates.append(r.Date)
        state.update(r.HomeTeam, r.AwayTeam, int(r.FTHG), int(r.FTAG), r.HST, r.AST, r.Date, r.League)
    return np.array(X), np.array(y), np.array(dates, dtype="datetime64[ns]"), state


def make_model():
    base = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.05, max_iter=200, l2_regularization=1.0)
    return CalibratedClassifierCV(base, method="sigmoid", cv=3)


def main():
    data = load_data()
    print(f"\n{len(data)} matches, {data['Date'].min().date()} -> {data['Date'].max().date()}")
    X, y, dates, state = build(data)

    warmup = min(300, len(y) // 5)                      # skip cold-start rows (Elo/form not warmed up yet)
    span = data["Date"].max() - data["Date"].min()
    cutoff = (data["Date"].max() - min(pd.Timedelta(days=365), span * 0.25)).to_datetime64()  # test = latest season
    idx = np.arange(len(y))
    train = (dates < cutoff) & (idx >= warmup)
    test = dates >= cutoff

    model = make_model().fit(X[train], y[train])
    proba = model.predict_proba(X[test])
    pred = proba.argmax(axis=1)
    priors = np.bincount(y[train], minlength=3) / train.sum()

    metrics = {
        "trained_on": int(train.sum()),
        "n_test": int(test.sum()),
        "test_from": str(pd.Timestamp(cutoff).date()),
        "accuracy": float(accuracy_score(y[test], pred)),
        "log_loss": float(log_loss(y[test], proba, labels=[0, 1, 2])),
        "baseline_home_accuracy": float((y[test] == 0).mean()),
        "baseline_log_loss": float(log_loss(y[test], np.tile(priors, (test.sum(), 1)), labels=[0, 1, 2])),
        "confidence": [],
    }
    conf = proba.max(axis=1)
    for t in (0.40, 0.50, 0.60, 0.70):
        m = conf >= t
        if m.sum():
            metrics["confidence"].append(
                {"threshold": t, "matches": int(m.sum()), "hit_rate": float(accuracy_score(y[test][m], pred[m]))})
    print(json.dumps(metrics, indent=2))

    final = make_model().fit(X[idx >= warmup], y[idx >= warmup])   # refit on everything for production
    latest = data["Date"].max()
    active = [{"name": t, "league": state.league[t]} for t, d in state.last_date.items()
              if (latest - d).days <= 365]
    active.sort(key=lambda t: (t["league"], t["name"]))

    joblib.dump({"model": final, "state": state, "metrics": metrics, "active": active}, HERE / "pitchoracle.joblib")
    print(f"\nSaved pitchoracle.joblib  ({len(active)} active teams)")


if __name__ == "__main__":
    main()
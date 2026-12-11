"""PitchOracle AI API.  Run:  uvicorn api:app --reload --port 8000"""
import random
from pathlib import Path

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from features import TeamState, prob_over_2_5  # noqa: F401  (TeamState must be importable to load the model)

MODEL_PATH = Path(__file__).parent / "pitchoracle.joblib"
if not MODEL_PATH.exists():
    raise RuntimeError("pitchoracle.joblib not found. Run `python train.py` first.")
BUNDLE = joblib.load(MODEL_PATH)
MODEL, STATE, METRICS, ACTIVE = BUNDLE["model"], BUNDLE["state"], BUNDLE["metrics"], BUNDLE["active"]

app = FastAPI(title="PitchOracle AI")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class Fixture(BaseModel):
    home: str
    away: str


class SlipRequest(BaseModel):
    fixtures: list[Fixture]


def label(code: str, home: str, away: str) -> str:
    return {"H": f"{home} to win", "D": "Draw", "A": f"{away} to win",
            "1X": f"{home} or Draw", "X2": f"{away} or Draw", "12": "No draw"}[code]


def predict_one(home: str, away: str) -> dict:
    if home == away:
        raise HTTPException(400, "Pick two different teams")
    for t in (home, away):
        if t not in STATE.elo:
            raise HTTPException(404, f"Unknown team: {t}")
    p = MODEL.predict_proba(np.array([STATE.features(home, away)]))[0]
    probs = {"H": float(p[0]), "D": float(p[1]), "A": float(p[2])}
    xh, xa = STATE.expected_goals(home, away)
    best = max(probs, key=probs.get)
    return {
        "home": home, "away": away, "probs": probs,
        "double_chance": {"1X": probs["H"] + probs["D"], "X2": probs["D"] + probs["A"], "12": probs["H"] + probs["A"]},
        "expected_goals": {"home": round(xh, 2), "away": round(xa, 2)},
        "over_2_5": float(prob_over_2_5(xh, xa)),
        "pick": label(best, home, away), "confidence": probs[best],
    }


def leg(pred: dict, code: str, prob: float) -> dict:
    return {"match": f"{pred['home']} vs {pred['away']}", "pick": label(code, pred["home"], pred["away"]),
            "prob": prob, "fair_odds": round(1 / prob, 2)}


def make_slip(name: str, description: str, legs: list[dict]) -> dict:
    combined = float(np.prod([l["prob"] for l in legs]))
    return {"name": name, "description": description, "legs": legs,
            "combined_prob": combined, "combined_fair_odds": round(1 / combined, 2)}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/teams")
def teams():
    return {"teams": ACTIVE}


@app.get("/metrics")
def metrics():
    return METRICS


@app.post("/predict")
def predict(f: Fixture):
    return predict_one(f.home, f.away)


@app.get("/sample-fixtures")
def sample_fixtures(n: int = 10):
    """Random same-league pairings, only for testing the UI (not real upcoming matches)."""
    by_league = {}
    for t in ACTIVE:
        by_league.setdefault(t["league"], []).append(t["name"])
    pairs = []
    for names in by_league.values():
        random.shuffle(names)
        pairs += [{"home": names[i], "away": names[i + 1]} for i in range(0, len(names) - 1, 2)]
    random.shuffle(pairs)
    return {"fixtures": pairs[:n]}


@app.post("/slips")
def slips(req: SlipRequest):
    if len(req.fixtures) < 5:
        raise HTTPException(400, "Add at least 5 fixtures (10 teams) to build slips")
    preds = [predict_one(f.home, f.away) for f in req.fixtures]

    safe = []       # best double-chance option per fixture
    straight = []   # best straight result per fixture
    for p in preds:
        code = max(p["double_chance"], key=p["double_chance"].get)
        safe.append(leg(p, code, p["double_chance"][code]))
        code = max(p["probs"], key=p["probs"].get)
        straight.append(leg(p, code, p["probs"][code]))
    safe.sort(key=lambda l: l["prob"], reverse=True)
    straight.sort(key=lambda l: l["prob"], reverse=True)

    return {"slips": [
        make_slip("Slip A: Safest", "The 3 highest-probability double-chance legs.", safe[:3]),
        make_slip("Slip B: Balanced", "The 3 most confident straight results.", straight[:3]),
        make_slip("Slip C: Long shot", "The 5 most confident straight results.", straight[:5]),
    ]}
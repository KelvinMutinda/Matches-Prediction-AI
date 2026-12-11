"""Shared feature engineering for PitchOracle AI (used by train.py and api.py)."""
import math

import numpy as np

LABELS = ["H", "D", "A"]  # home win, draw, away win
SHORT_N, LONG_N = 5, 10
K, HOME_ADV = 20, 60
DEFAULT = {"pts": 1.3, "gf": 1.3, "ga": 1.3, "sot": 4.0, "sota": 4.0}


def _num(x, default):
    try:
        x = float(x)
        return default if math.isnan(x) else x
    except (TypeError, ValueError):
        return default


def prob_over_2_5(xh: float, xa: float) -> float:
    """P(total goals >= 3) if total goals ~ Poisson(xh + xa)."""
    lam = max(xh + xa, 0.01)
    return 1 - math.exp(-lam) * (1 + lam + lam ** 2 / 2)


class TeamState:
    """Rolling Elo + recent form per team. Only ever sees matches played BEFORE the one being predicted."""

    def __init__(self):
        self.elo = {}
        self.recent = {}      # team -> list of dicts (most recent last)
        self.league = {}
        self.last_date = {}

    def get_elo(self, team):
        return self.elo.get(team, 1500.0)

    def _avg(self, team, n, venue=None):
        games = self.recent.get(team, [])
        if venue:
            games = [g for g in games if g["venue"] == venue]
        games = games[-n:]
        if not games:
            return dict(DEFAULT)
        return {k: float(np.mean([g[k] for g in games])) for k in DEFAULT}

    def expected_goals(self, home, away):
        h = self._avg(home, SHORT_N, "H")   # home side's home form
        a = self._avg(away, SHORT_N, "A")   # away side's away form
        return (h["gf"] + a["ga"]) / 2, (a["gf"] + h["ga"]) / 2

    def features(self, home, away):
        eh, ea = self.get_elo(home), self.get_elo(away)
        h5, a5 = self._avg(home, SHORT_N), self._avg(away, SHORT_N)
        h10, a10 = self._avg(home, LONG_N), self._avg(away, LONG_N)
        xh, xa = self.expected_goals(home, away)
        return [
            eh, ea, eh - ea + HOME_ADV,
            h5["pts"], h5["gf"], h5["ga"], h5["sot"], h5["sota"],
            a5["pts"], a5["gf"], a5["ga"], a5["sot"], a5["sota"],
            h5["pts"] - a5["pts"],
            h10["pts"], h10["gf"], h10["ga"],
            a10["pts"], a10["gf"], a10["ga"],
            xh, xa, xh - xa,
        ]

    def update(self, home, away, hg, ag, hst, ast, date, league):
        eh, ea = self.get_elo(home), self.get_elo(away)
        exp_h = 1 / (1 + 10 ** (-(eh + HOME_ADV - ea) / 400))
        score_h = 1.0 if hg > ag else 0.5 if hg == ag else 0.0
        self.elo[home] = eh + K * (score_h - exp_h)
        self.elo[away] = ea - K * (score_h - exp_h)

        hpts = 3 if hg > ag else 1 if hg == ag else 0
        apts = 3 if ag > hg else 1 if hg == ag else 0
        hst, ast = _num(hst, DEFAULT["sot"]), _num(ast, DEFAULT["sot"])
        self.recent.setdefault(home, []).append(
            {"venue": "H", "pts": hpts, "gf": hg, "ga": ag, "sot": hst, "sota": ast})
        self.recent.setdefault(away, []).append(
            {"venue": "A", "pts": apts, "gf": ag, "ga": hg, "sot": ast, "sota": hst})
        for t in (home, away):
            self.recent[t] = self.recent[t][-LONG_N * 2:]
            self.league[t] = league
            self.last_date[t] = date
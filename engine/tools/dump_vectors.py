"""Dump input/output test vectors from the Python reference engine for the TypeScript parity tests.

design/open-calendar-redesign.md §0 ("Engine language"): the Python engine stays the reference for
formulas, and the TS ports are checked against Python-generated vectors. This script only imports
callback.engine; it never modifies it.

Formulas that draw randomness are called with ScriptedRng, which returns recorded values, so each
TS port can take the same noise values as plain arguments.

    python engine/tools/dump_vectors.py      (from the repository root)
"""
from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from callback.engine.actor import performance, persona, reception, standing  # noqa: E402
from callback.engine.actor.attributes import Attributes  # noqa: E402
from callback.engine.actor.offers import age_mismatch_penalty, offer_probability  # noqa: E402
from callback.engine.awards import awards  # noqa: E402
from callback.engine.core.meters import Meter, StandingModel  # noqa: E402
from callback.engine.core.util import clamp, positive_part, sigmoid  # noqa: E402
from callback.engine.life import money  # noqa: E402

OUT = ROOT / "engine" / "test" / "vectors"
SEED = 20261120


class ScriptedRng:
    """Stands in for random.Random: hands back pre-drawn standard values and records them."""

    def __init__(self, gauss_z=(), uniforms=()):
        self.gauss_z = list(gauss_z)
        self.uniforms = list(uniforms)

    def gauss(self, mu, sigma):
        return mu + sigma * self.gauss_z.pop(0)

    def random(self):
        return self.uniforms.pop(0)

    def uniform(self, a, b):
        return a + (b - a) * self.uniforms.pop(0)


def write(name: str, cases: list[dict]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(cases, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{name}: {len(cases)} cases")


def util_cases(r: random.Random) -> list[dict]:
    cases = []
    for _ in range(60):
        x, lo = r.uniform(-200, 200), r.uniform(-50, 50)
        hi = lo + r.uniform(0, 100)
        cases.append({"fn": "clamp", "args": [x, lo, hi], "out": clamp(x, lo, hi)})
        y = r.uniform(-80, 80)
        cases.append({"fn": "sigmoid", "args": [y], "out": sigmoid(y)})
        cases.append({"fn": "positive_part", "args": [x], "out": positive_part(x)})
    return cases


def meter_cases(r: random.Random) -> list[dict]:
    cases = []
    for _ in range(40):
        start = {n: r.uniform(-10, 110) for n in standing.METER_NAMES}
        model = StandingModel(meters={n: Meter(n, v) for n, v in start.items()})
        ops = []
        for _ in range(6):
            if r.random() < 0.5:
                name, delta = r.choice(standing.METER_NAMES), r.uniform(-30, 30)
                model.add(name, delta)
                ops.append({"op": "add", "name": name, "delta": delta})
            else:
                factors = {n: r.uniform(0.5, 1.0) for n in standing.METER_NAMES}
                model.decay(factors)
                ops.append({"op": "decay", "factors": factors})
        weights = {n: r.uniform(-0.6, 0.7) for n in standing.METER_NAMES}
        cases.append({"start": start, "ops": ops, "weights": weights,
                      "out": model.as_dict(), "score": model.weighted_score(weights)})
    return cases


def standing_cases(r: random.Random) -> list[dict]:
    cases = []
    for _ in range(80):
        bw = r.choice([1.0, 0.55, 0.2, 0.0])
        credits = r.randint(0, 14)
        budget = math.exp(r.uniform(math.log(0.05), math.log(300)))
        roi, aud, critic, spot = r.uniform(0, 4), r.uniform(10, 95), r.uniform(10, 95), r.uniform(10, 95)
        meters = {"heat": r.uniform(0, 100), "prestige": r.uniform(0, 100),
                  "affection": r.uniform(0, 100), "notoriety": r.uniform(0, 100)}
        model = standing.new_standing_model(**meters)
        roi_norm = r.uniform(0, 100)
        cases.append({
            "bw": bw, "credits": credits, "budget": budget, "roi": roi, "audience": aud,
            "critic": critic, "spotlight": spot, "meters": meters, "roi_norm": roi_norm,
            "discovery": standing.discovery(credits), "reach": standing.reach(budget),
            "delta_heat": standing.delta_heat(bw, credits, budget, roi, aud),
            "delta_prestige": standing.delta_prestige(bw, credits, critic, spot),
            "delta_affection": standing.delta_affection(bw, credits, budget, aud),
            "star_power": standing.star_power(model), "standing_score": standing.standing_score(model),
            "bankability": standing.bankability(model, roi_norm), "quote": standing.quote(model, roi_norm),
        })
    return cases


def persona_cases(r: random.Random) -> list[dict]:
    cases = []
    for _ in range(40):
        p = persona.Persona(
            genre_affinity={g: r.uniform(0, 100) for g in persona.GENRES},
            archetype_affinity={a: r.uniform(0, 100) for a in persona.ARCHETYPES},
            consecutive_same_lane=r.randint(0, 8),
        )
        g, a = r.choice(persona.GENRES), r.choice(persona.ARCHETYPES)
        billing, aud = r.choice(list(persona.BILLING_WEIGHT)), r.uniform(0, 100)
        q = p.update(g, a, billing, aud)
        cases.append({
            "genre": p.genre_affinity, "archetype": p.archetype_affinity, "same_lane": p.consecutive_same_lane,
            "legibility": p.legibility(), "staleness": p.staleness_penalty(),
            "update": {"genre": g, "archetype": a, "billing": billing, "audience": aud},
            "after": {"genre": q.genre_affinity, "archetype": q.archetype_affinity, "same_lane": q.consecutive_same_lane},
            "reception_factor": persona.reception_factor(aud),
        })
    return cases


def offer_cases(r: random.Random) -> list[dict]:
    cases = []
    for _ in range(60):
        char_age, age = r.randint(8, 85), r.randint(18, 90)
        u, d = r.uniform(-20, 120), r.uniform(5, 95)
        cases.append({"char_age": char_age, "age": age, "age_penalty": age_mismatch_penalty(char_age, age),
                      "utility": u, "difficulty": d, "p_offer": offer_probability(u, d)})
    return cases


def performance_cases(r: random.Random) -> list[dict]:
    cases = []
    for _ in range(60):
        craft, instinct, presence = r.uniform(0, 100), r.uniform(0, 100), r.uniform(0, 100)
        fit, prep, chem = r.uniform(0, 100), r.uniform(0, 100), r.uniform(0, 100)
        command, skill, condition = r.uniform(0, 100), r.uniform(0, 100), r.uniform(20, 100)
        z, u_t, u_amt = r.gauss(0, 1), r.random(), r.random()
        res = performance.resolve_performance(
            Attributes(craft=craft, instinct=instinct, presence=presence), fit, prep, chem, command, skill,
            ScriptedRng([z], [u_t, u_amt]), condition=condition,
        )
        cases.append({"craft": craft, "instinct": instinct, "presence": presence, "fit": fit, "prep": prep,
                      "chemistry": chem, "command": command, "skill": skill, "condition": condition,
                      "z": z, "u_transcend": u_t, "u_amount": u_amt,
                      "performance": res.performance, "transcendent": res.transcendent})
    return cases


def reception_cases(r: random.Random) -> list[dict]:
    cases = []
    genres = ["drama", "horror", "comedy", "action", "thriller", "romance"]
    for _ in range(60):
        args = {"script": r.uniform(20, 95), "skill": r.uniform(20, 95), "craft": r.uniform(20, 95),
                "genre": r.choice(genres), "budget": math.exp(r.uniform(math.log(0.2), math.log(250))),
                "director_prestige": r.uniform(0, 100), "staleness": r.uniform(0, 12),
                "star_power": r.uniform(0, 100), "demand": r.uniform(10, 90)}
        z = [r.gauss(0, 1) for _ in range(4)]
        res = reception.resolve_reception(
            args["script"], args["skill"], args["craft"], args["genre"], args["budget"],
            args["director_prestige"], args["staleness"], args["star_power"], args["demand"], ScriptedRng(z),
        )
        cases.append({**args, "z": z, "quality": res.project_quality, "critic": res.film_critic_score,
                      "audience": res.audience_score, "opening": res.opening, "zeitgeist": res.zeitgeist,
                      "legs": res.legs, "gross": res.gross, "roi": res.roi, "marketing": res.marketing})
    return cases


def money_cases(r: random.Random) -> list[dict]:
    cases = []
    for _ in range(60):
        state = money.MoneyState(net_worth=r.uniform(-2, 40), peak_annual_income=r.uniform(0, 20),
                                 lifestyle_floor=r.uniform(0, 6))
        gross, windfall, u = r.uniform(0, 25), r.choice([0.0, r.uniform(0, 10)]), r.random()
        out = money.apply_year(state, gross, ScriptedRng([], [u]), windfall_income_millions=windfall)
        cases.append({"net_worth": state.net_worth, "peak": state.peak_annual_income, "floor": state.lifestyle_floor,
                      "gross": gross, "windfall": windfall, "u": u, "net_income": money.net_income(gross),
                      "out": {"net_worth": out.net_worth, "peak": out.peak_annual_income, "floor": out.lifestyle_floor}})
    return cases


def awards_cases(r: random.Random) -> list[dict]:
    cases = []
    for _ in range(50):
        a = [r.uniform(0, 100) for _ in range(4)] + [r.uniform(-10, 20), r.uniform(0, 18)]
        z = r.gauss(0, 1)
        buzz = awards.buzz_score(a[0], a[1], a[2], a[3], a[4], a[5], ScriptedRng([z]))
        ctx = awards.NarrativeContext(prior_nominations=r.randint(0, 6), prior_wins=r.randint(0, 2),
                                      transformation_flag=r.random() < 0.3, heat_years_below_25=r.randint(0, 6),
                                      age=r.randint(20, 85), is_first_nomination=r.random() < 0.3,
                                      tentpoles_last_3_years=r.randint(0, 3), credits_this_season=r.randint(1, 5))
        cases.append({"inputs": a, "z": z, "buzz": buzz, "ctx": vars(ctx), "narrative": awards.narrative_bonus(ctx)})
    return cases


def main() -> int:
    r = random.Random(SEED)
    write("util", util_cases(r))
    write("meters", meter_cases(r))
    write("standing", standing_cases(r))
    write("persona", persona_cases(r))
    write("offers", offer_cases(r))
    write("performance", performance_cases(r))
    write("reception", reception_cases(r))
    write("money", money_cases(r))
    write("awards", awards_cases(r))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

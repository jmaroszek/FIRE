"""The big either-or decisions, each tried every way on the same markets.

`levers` asks what would help most. This asks which version of one decision is best:
when to claim Social Security, Roth or traditional saving, and how much to convert.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

import numpy as np

from ..constants import LADDER_DEFAULT_END_AGE
from ..engine import SimResult, run
from ..sampling import sample_paths
from ..scenario import AccountType, Scenario, WaterfallStep, require_runnable
from .longevity import chance_alive, longevity_odds
from .distributions import lifetime_tax

Question = Literal["claiming", "saving", "converting"]

FIRST_CLAIM, LAST_CLAIM = 62, 70
COUPLE_CLAIMS = (62, 65, 67, 70)  # every pair of nine ages would take too long
# What heirs, or you later on, still owe on money that has never been taxed.
TAX_ON_UNTAXED = 0.22
# Differences smaller than these are noise, or not worth changing a plan for.
SAME_ODDS = 0.005
SAME_MONEY = 0.02


@dataclass(frozen=True)
class Option:
    id: str
    label: str
    scenario: Scenario


def _edited(scenario: Scenario, edit: Callable[[Scenario], None]) -> Scenario:
    s = scenario.model_copy(deep=True)
    edit(s)
    return s


def _has_benefit(ss) -> bool:
    return ss.benefit_mode == "estimated" or ss.monthly_at_fra > 0


def _claiming(scenario: Scenario) -> list[Option]:
    you, partner = scenario.social_security, scenario.partner
    age, partner_age = scenario.start_age, scenario.sim.start_year - partner.birth_year
    any_benefit = _has_benefit(you) or (partner.enabled and _has_benefit(partner.social_security))
    yours_open = any_benefit and age < you.claiming_age
    theirs_open = partner.enabled and any_benefit and partner_age < partner.social_security.claiming_age

    def ages(is_open: bool, now: int, planned: int, tried) -> list[int]:
        return sorted({a for a in tried if a >= now} | {planned, max(now, FIRST_CLAIM)}) if is_open else [planned]

    tried = COUPLE_CLAIMS if yours_open and theirs_open else range(FIRST_CLAIM, LAST_CLAIM + 1)
    out = []
    for mine in ages(yours_open, age, you.claiming_age, tried):
        for theirs in ages(theirs_open, partner_age, partner.social_security.claiming_age, tried):
            def edit(s: Scenario) -> None:
                s.social_security.claiming_age = mine
                s.partner.social_security.claiming_age = theirs
            parts = ([f"You at {mine}" if partner.enabled else f"Claim at {mine}"]
                     if yours_open else [])
            parts += [f"partner at {theirs}" if parts else f"Partner at {theirs}"] \
                if theirs_open else []
            out.append(Option(f"{mine}-{theirs}" if partner.enabled else str(mine),
                              ", ".join(parts), _edited(scenario, edit)))
    return out


def _saving(scenario: Scenario) -> list[Option]:
    kinds = (AccountType.trad_401k, AccountType.roth_401k)

    def steps(s: Scenario) -> list[WaterfallStep]:
        later = [seg for seg in s.waterfall_schedule if seg.start_age < s.retirement_age]
        return [step for part in [s.waterfall, *(seg.steps for seg in later)] for step in part]

    earns = scenario.income.gross_salary > 0 or (
        scenario.partner.enabled and scenario.partner.income.gross_salary > 0)
    used = {step.account for step in steps(scenario)} & set(kinds)
    if scenario.retirement_age <= scenario.start_age or not earns or not used:
        return []

    def all_in(kind: AccountType) -> Scenario:
        def edit(s: Scenario) -> None:
            for step in steps(s):
                if step.account in kinds:
                    step.account = kind
        return _edited(scenario, edit)

    out = [Option("traditional", "Traditional 401(k)", all_in(AccountType.trad_401k)),
           Option("roth", "Roth 401(k)", all_in(AccountType.roth_401k))]
    if len(used) == 2:
        out.append(Option("mixed", "Both, as planned", scenario))
    return out


def _converting(scenario: Scenario) -> list[Option]:
    rule = scenario.conversion_rule
    untaxed = any(a.type in (AccountType.trad_401k, AccountType.trad_ira) and a.balance > 0
                  for a in scenario.accounts) or scenario.retirement_age > scenario.start_age
    end = rule.end_age if rule.end_age is not None else LADDER_DEFAULT_END_AGE
    if not untaxed or max(scenario.start_age, scenario.retirement_age) > end:
        return []

    def fill(top: str, protect: bool) -> Scenario:
        def edit(s: Scenario) -> None:
            s.conversion_rule.kind = "fill_bracket"
            s.conversion_rule.bracket_top = top
            s.conversion_rule.protect_aca_subsidy = protect
        return _edited(scenario, edit)

    out = [Option("none", "No conversions",
                  _edited(scenario, lambda s: setattr(s.conversion_rule, "kind", "none")))]
    guard = rule.protect_aca_subsidy
    subsidized = scenario.aca.enabled and scenario.aca.subsidy_rules == "current_law"
    for top, label in (("std_deduction", "Convert what is tax-free"),
                       ("10", "Fill the 10% bracket"), ("12", "Fill the 12% bracket"),
                       ("22", "Fill the 22% bracket")):
        if subsidized and top != "std_deduction":
            out.append(Option(f"{top}-subsidy", f"{label}, but keep the health subsidy",
                              fill(top, True)))
            out.append(Option(top, label, fill(top, False)))
        else:
            out.append(Option(top, label, fill(top, guard)))
    return out


_OPTIONS = {"claiming": _claiming, "saving": _saving, "converting": _converting}


def left_behind(result: SimResult) -> np.ndarray:
    """What each path leaves, in today's dollars after tax, averaged over the ages you
    might die at. Judging only the last year would favor whatever pays off latest."""
    alive = np.array(longevity_odds(result)["alive"])
    dying = np.append(alive[:-1] - alive[1:], alive[-1])  # the rest reach the horizon
    untaxed = result.pools["trad"] + result.pools["hsa"]
    after_tax = (result.net_worth - TAX_ON_UNTAXED * untaxed) / result.cum_inflation
    return after_tax[:, 1:] @ dying


def _describe(option: Option, result: SimResult, current: bool) -> dict:
    return {"id": option.id, "label": option.label, "current": current,
            "success": result.success_rate,
            "outlasts_you": longevity_odds(result)["money_outlasts_you"],
            "left_behind": float(np.median(left_behind(result))),
            "lifetime_tax": lifetime_tax(result)["median_real"],
            "scenario": option.scenario.model_dump(mode="json")}


def _best(options: list[dict]) -> int:
    """The most money left among the options about as safe as the safest."""
    safest = max(o["outlasts_you"] for o in options)
    safe = [i for i, o in enumerate(options) if o["outlasts_you"] >= safest - SAME_ODDS]
    return max(safe, key=lambda i: options[i]["left_behind"])


def _with_a_first_death(scenario: Scenario) -> tuple[Scenario, dict | None]:
    """Waiting to claim matters most to whoever is left, so a couple's claiming ages can't be
    judged on a plan where both reach the last year. When the plan sets no first death, use
    the age each is as likely as not to reach, whichever comes first."""
    partner = scenario.partner
    if not partner.enabled or partner.first_death != "none":
        return scenario, None
    years = np.arange(120)

    def expected(now: int, table: str) -> int:
        return int(np.argmax(chance_alive(table, now, now + years) < 0.5))

    partner_age = scenario.sim.start_year - partner.birth_year
    yours = expected(scenario.start_age, scenario.profile.life_table)
    theirs = expected(partner_age, partner.life_table)
    who, age = ("you", scenario.start_age + yours) if yours <= theirs else (
        "partner", partner_age + theirs)

    def edit(s: Scenario) -> None:
        s.partner.first_death, s.partner.first_death_age = who, age
    return _edited(scenario, edit), {"who": who, "age": age}


def choice(scenario: Scenario, question: Question, n_paths: int = 1000) -> dict:
    """Every version of one decision. `options` is empty when the question does not apply.
    `matters` is False when the plan's own choice is about as good as the best.
    `first_death` is set when the comparison had to assume one."""
    require_runnable(scenario)
    options = _OPTIONS[question](scenario)
    if len(options) < 2:
        return {"question": question, "options": [], "best": None, "matters": False,
                "first_death": None}
    plan = _comparable(scenario)
    if not any(_comparable(o.scenario) == plan for o in options):
        options.append(Option("current", "Your plan now", scenario))
    paths = sample_paths(scenario, n_paths=n_paths)
    tried, first_death = [], None
    for o in options:
        judged = o.scenario
        if question == "claiming":
            judged, first_death = _with_a_first_death(o.scenario)
        tried.append(_describe(o, run(judged, paths=paths), _comparable(o.scenario) == plan))
    best = _best(tried)
    now = next(o for o in tried if o["current"])
    gain = tried[best]["left_behind"] - now["left_behind"]
    matters = (tried[best]["outlasts_you"] - now["outlasts_you"] > SAME_ODDS
               or gain > SAME_MONEY * max(abs(now["left_behind"]), 1.0))
    return {"question": question, "options": tried, "best": best, "matters": bool(matters),
            "first_death": first_death}


def _comparable(scenario: Scenario) -> dict:
    """The plan without settings that have no effect, so equal plans compare equal."""
    plan = scenario.model_dump()
    rule = plan["conversion_rule"]
    if rule["kind"] == "none":
        plan["conversion_rule"] = {"kind": "none"}
    else:
        rule.pop("annual_amount" if rule["kind"] == "fill_bracket" else "bracket_top")
        if rule.get("bracket_top") != "custom":
            rule.pop("custom_top")
        if not scenario.aca.enabled:
            rule.pop("protect_aca_subsidy")
    return plan

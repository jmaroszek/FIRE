"""The moves a person can actually make, ranked by how much each helps the plan.

The sensitivity chart asks which assumption matters. This asks which decision does.
Every lever is an ordinary edit to the plan, returned whole so the app can apply it.
"""

from __future__ import annotations

from collections.abc import Callable

from ..constants import PENALTY_FREE_AGE
from ..engine import SharedWorkingYears, run
from ..sampling import MarketPaths, sample_paths
from ..scenario import EventKind, ExpenseStream, IncomeStream, Scenario
from ..scenario.spending import RULE_OF_55_AGE

SPENDING_CUT = 0.10
RAISE = 0.10
PART_TIME_ANNUAL = 20_000.0
PART_TIME_YEARS = 5
STOCK_SHIFT = 0.10
EXTRA_PAYMENT = 0.50
LOW_COST_FUND = 0.0005
LATEST_CLAIM = 70
LATEST_RETIREMENT = 70


def _scale_spending(s: Scenario, factor: float, from_age: int, to_age: int) -> None:
    """Scale living expenses over ages [from_age, to_age], splitting any stream that
    is only partly inside. Medical costs and loan payments are not a choice, so they
    stay as they are."""
    out: list[ExpenseStream] = []
    for stream in s.expense_streams:
        start = stream.start_age if stream.start_age is not None else s.start_age
        end = stream.end_age if stream.end_age is not None else s.profile.horizon_age
        lo, hi = max(start, from_age), min(end, to_age)
        if stream.is_medical or lo > hi:
            out.append(stream)
            continue
        for a, b, f in ((start, lo - 1, 1.0), (lo, hi, factor), (hi + 1, end, 1.0)):
            if a > b:
                continue
            part = stream.model_copy(deep=True)
            whole = a == start and b == end
            if not whole:
                part.start_age, part.end_age = a, b
                part.starts_at_retirement &= a == start
                part.ends_at_retirement &= b == end
                if part.id:
                    part.id = f"{part.id}-{a}"
            part.annual = round(stream.annual * f, 2)
            out.append(part)
    s.expense_streams = out


def _candidates(scenario: Scenario, earliest: int | None, locked: bool) -> list[tuple[str, str, Scenario]]:
    """(id, label, edited plan) for each move that applies to this person. `earliest` is
    the first retirement age that works today, and `locked` whether money that cannot be
    reached yet is what holds it back."""
    out: list[tuple[str, str, Scenario]] = []
    age, retire, horizon = scenario.start_age, scenario.retirement_age, scenario.profile.horizon_age
    working = retire > age

    def add(key: str, label: str, edit: Callable[[Scenario], None]) -> None:
        s = scenario.model_copy(deep=True)
        edit(s)
        out.append((key, label, s))

    def set_field(obj: str, **values) -> Callable[[Scenario], None]:
        def edit(s: Scenario) -> None:
            for name, value in values.items():
                setattr(getattr(s, obj) if obj else s, name, value)
        return edit

    cut = f"{SPENDING_CUT:.0%}"
    if working:
        add("spend_less_now", f"Spend {cut} less until you retire",
            lambda s: _scale_spending(s, 1 - SPENDING_CUT, age, retire - 1))
        add("spend_less_later", f"Spend {cut} less in retirement",
            lambda s: _scale_spending(s, 1 - SPENDING_CUT, retire, horizon))
        if retire < LATEST_RETIREMENT:
            add("work_longer", "Work one more year", set_field("", retirement_age=retire + 1))
        partner = scenario.partner
        partner_age = scenario.sim.start_year - partner.birth_year
        partner_earns = partner.enabled and partner.income.gross_salary > 0
        if partner_earns and partner.retirement_age is not None \
                and partner_age < partner.retirement_age < LATEST_RETIREMENT:
            add("partner_works_longer", "Your partner works one more year",
                set_field("partner", retirement_age=partner.retirement_age + 1))
        if scenario.income.gross_salary > 0 or partner_earns:
            def earn_more(s: Scenario) -> None:
                s.income.gross_salary *= 1 + RAISE
                s.partner.income.gross_salary *= 1 + RAISE
                for event in s.events:
                    if event.kind is EventKind.regime_change and event.overrides \
                            and event.overrides.gross_salary is not None:
                        event.overrides.gross_salary *= 1 + RAISE
            add("earn_more", f"Earn {RAISE:.0%} more", earn_more)
        if retire < 65:
            add("part_time", f"Earn ${PART_TIME_ANNUAL:,.0f} a year part-time for your first "
                f"{PART_TIME_YEARS} years of retirement",
                lambda s: s.income_streams.append(IncomeStream(
                    name="Part-time work", annual=PART_TIME_ANNUAL, start_age=retire,
                    end_age=retire + PART_TIME_YEARS - 1, real_growth=0.0,
                    growth_mode="real", ss_covered=True)))
        loans = [i for i, loan in enumerate(scenario.liabilities)
                 if loan.balance > 0 and (loan.start_age is None or loan.start_age <= age)]
        if loans:
            costliest = max(loans, key=lambda i: scenario.liabilities[i].interest_rate)
            loan = scenario.liabilities[costliest]

            def pay_faster(s: Scenario) -> None:
                s.liabilities[costliest].annual_payment *= 1 + EXTRA_PAYMENT
            add("pay_debt_faster", f"Pay {EXTRA_PAYMENT:.0%} more each year on {loan.name}",
                pay_faster)
        policy = scenario.withdrawal_policy
        if (locked or retire < PENALTY_FREE_AGE) and policy.early_access == "none":
            if max(retire, earliest or 0) >= RULE_OF_55_AGE:
                add("rule_of_55", "Use the Rule of 55 to open your last 401(k) when you stop work",
                    set_field("withdrawal_policy", early_access="rule_of_55"))
            add("sepp", "Take 72(t) payments from a traditional IRA until 59½",
                set_field("withdrawal_policy", early_access="sepp"))
    else:
        add("spend_less", f"Spend {cut} less",
            lambda s: _scale_spending(s, 1 - SPENDING_CUT, age, horizon))

    ss = scenario.social_security
    has_benefit = ss.benefit_mode == "estimated" or ss.monthly_at_fra > 0
    if has_benefit and age < ss.claiming_age < LATEST_CLAIM:
        add("claim_later", f"Claim Social Security at {LATEST_CLAIM} instead of {ss.claiming_age}",
            set_field("social_security", claiming_age=LATEST_CLAIM))
    theirs = scenario.partner.social_security
    if scenario.partner.enabled \
            and (theirs.benefit_mode == "estimated" or theirs.monthly_at_fra > 0) \
            and scenario.sim.start_year - scenario.partner.birth_year \
            < theirs.claiming_age < LATEST_CLAIM:
        def partner_claims_later(s: Scenario) -> None:
            s.partner.social_security.claiming_age = LATEST_CLAIM
        add("partner_claims_later", f"Your partner claims Social Security at {LATEST_CLAIM} "
            f"instead of {theirs.claiming_age}", partner_claims_later)

    mix = scenario.allocation
    from_bonds = min(STOCK_SHIFT, mix.bonds)
    if from_bonds + min(STOCK_SHIFT - from_bonds, mix.cash) >= STOCK_SHIFT - 1e-9 \
            and not scenario.allocation_schedule:
        def more_stocks(s: Scenario) -> None:
            s.allocation = mix.model_copy(update={
                "stocks": round(mix.stocks + STOCK_SHIFT, 4),
                "bonds": round(mix.bonds - from_bonds, 4),
                "cash": round(mix.cash - (STOCK_SHIFT - from_bonds), 4)})
        add("more_stocks", f"Hold {STOCK_SHIFT:.0%} more in stocks", more_stocks)

    if scenario.market.expense_ratio >= LOW_COST_FUND * 4:
        add("lower_fees", f"Switch to funds that cost {LOW_COST_FUND:.2%} a year",
            set_field("market", expense_ratio=LOW_COST_FUND))
    return out


def earliest_retirement(scenario: Scenario, paths: MarketPaths,
                        guess: int | None = None,
                        shared: SharedWorkingYears | None = None) -> int | None:
    """The first age that meets the success target. None if working to
    LATEST_RETIREMENT does not. A `guess` that is nearly right saves most of the runs,
    and `shared` holds the working years of a run at the plan's own retirement age."""
    target = scenario.sim.success_threshold

    def works(age: int) -> bool:
        known = shared if age <= scenario.retirement_age else None
        return run(scenario, paths=paths, retirement_age=age, shared=known).success_rate >= target

    first, last = scenario.start_age, max(LATEST_RETIREMENT, scenario.start_age)
    # Widen from the guess until the answer is inside (lo - 1, hi], then bisect.
    lo, hi, step = first, last, 1
    if guess is not None and first <= guess < last:
        if works(guess):
            hi = guess
            while hi > first and works(max(hi - step, first)):
                hi, step = max(hi - step, first), step * 2
            lo = max(hi - step + 1, first)
        else:
            lo = guess + 1
            while lo + step <= last and not works(lo + step - 1):
                lo, step = lo + step, step * 2
            hi = min(lo + step - 1, last)
    if hi == last and not works(last):
        return None
    while lo < hi:
        mid = (lo + hi) // 2
        if works(mid):
            hi = mid
        else:
            lo = mid + 1
    return lo


def _held_back_by_locked_accounts(scenario: Scenario, paths: MarketPaths,
                                  earliest: int | None) -> bool:
    """Whether the year before the earliest date fails only because money is locked until
    59.5: spending could be met in enough futures, but by paying the penalty."""
    age = (earliest - 1) if earliest is not None else scenario.retirement_age
    if not scenario.start_age <= age < PENALTY_FREE_AGE:
        return False
    r = run(scenario, paths=paths, retirement_age=age)
    ran_dry = (r.shortfall > 1.0).any(axis=1) | ~r.legacy_met
    return bool(1.0 - ran_dry.mean() >= scenario.sim.success_threshold > r.success_rate)


def _measure(s: Scenario, paths: MarketPaths, guess: int | None) -> tuple[float, int | None]:
    """Success rate at the plan's own date and, while working, the earliest date."""
    if s.retirement_age <= s.start_age:
        return run(s, paths=paths).success_rate, None
    shared = SharedWorkingYears()
    success = run(s, paths=paths, shared=shared).success_rate
    return success, earliest_retirement(s, paths, guess, shared)


def standing(scenario: Scenario, n_paths: int = 1000) -> dict:
    """Where the plan stands before any move: what every move is compared with."""
    paths = sample_paths(scenario, n_paths=n_paths)
    success, earliest = _measure(scenario, paths, None)
    working = scenario.retirement_age > scenario.start_age
    return {"base_success": success, "base_earliest_age": earliest,
            "locked_savings": working and _held_back_by_locked_accounts(scenario, paths, earliest)}


def try_moves(scenario: Scenario, base: dict, n_paths: int = 1000,
              part: int = 0, parts: int = 1) -> list[dict]:
    """Each move's effect on the success rate and, while working, on the earliest
    retirement age that meets the target. All on the same market paths. `parts` splits
    the list, so several workers can share it."""
    paths = sample_paths(scenario, n_paths=n_paths)
    earliest = base["base_earliest_age"]
    moves = []
    for key, label, s in _candidates(scenario, earliest, base["locked_savings"])[part::parts]:
        success, age = _measure(s, paths, earliest)
        moves.append({"id": key, "label": label, "success": success,
                      "delta": success - base["base_success"],
                      "earliest_age": age, "scenario": s.model_dump(mode="json")})
    return moves


def ranked(base: dict, moves: list[dict]) -> dict:
    """Best first. Years count before points: far from retirement every success rate
    can still be zero."""
    never = LATEST_RETIREMENT + 1

    def order(move: dict) -> tuple[int, float, str]:
        return move["earliest_age"] or never, -move["delta"], move["id"]
    return {**base, "moves": sorted(moves, key=order)}


def levers(scenario: Scenario, n_paths: int = 1000) -> dict:
    base = standing(scenario, n_paths)
    return ranked(base, try_moves(scenario, base, n_paths))

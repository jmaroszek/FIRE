"""The moves a person can actually make, ranked by how much each helps the plan.

The sensitivity chart asks which assumption matters. This asks which decision does.
Every lever is an ordinary edit to the plan, returned whole so the app can apply it.
"""

from __future__ import annotations

from collections.abc import Callable

from ..engine import run
from ..sampling import MarketPaths, sample_paths
from ..scenario import EventKind, ExpenseStream, IncomeStream, Scenario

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
                if part.id:
                    part.id = f"{part.id}-{a}"
            part.annual = round(stream.annual * f, 2)
            out.append(part)
    s.expense_streams = out


def _candidates(scenario: Scenario) -> list[tuple[str, str, Scenario]]:
    """(id, label, edited plan) for each move that applies to this person."""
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
        if scenario.income.gross_salary > 0:
            def earn_more(s: Scenario) -> None:
                s.income.gross_salary *= 1 + RAISE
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
    else:
        add("spend_less", f"Spend {cut} less",
            lambda s: _scale_spending(s, 1 - SPENDING_CUT, age, horizon))

    ss = scenario.social_security
    has_benefit = ss.benefit_mode == "estimated" or ss.monthly_at_fra > 0
    if has_benefit and age < ss.claiming_age < LATEST_CLAIM:
        add("claim_later", f"Claim Social Security at {LATEST_CLAIM} instead of {ss.claiming_age}",
            set_field("social_security", claiming_age=LATEST_CLAIM))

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
                        guess: int | None = None) -> int | None:
    """The first age that meets the success target. None if working to
    LATEST_RETIREMENT does not. A `guess` that is nearly right saves most of the runs."""
    target = scenario.sim.success_threshold

    def works(age: int) -> bool:
        return run(scenario, paths=paths, retirement_age=age).success_rate >= target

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


def levers(scenario: Scenario, n_paths: int = 1000) -> dict:
    """Each move's effect on the success rate and, while working, on the earliest
    retirement age that meets the target. All on the same market paths."""
    paths = sample_paths(scenario, n_paths=n_paths)
    working = scenario.retirement_age > scenario.start_age

    def measure(s: Scenario, guess: int | None) -> tuple[float, int | None]:
        return (run(s, paths=paths).success_rate,
                earliest_retirement(s, paths, guess) if working else None)

    base, base_age = measure(scenario, None)
    moves = []
    for key, label, s in _candidates(scenario):
        success, age = measure(s, base_age)
        moves.append({"id": key, "label": label, "success": success, "delta": success - base,
                      "earliest_age": age, "scenario": s.model_dump(mode="json")})

    def years_sooner(move: dict) -> int:
        never = LATEST_RETIREMENT + 1
        return (base_age or never) - (move["earliest_age"] or never)

    # Years first: far from retirement every success rate can still be zero.
    moves.sort(key=lambda m: (years_sooner(m), m["delta"]), reverse=True)
    return {"base_success": base, "base_earliest_age": base_age, "moves": moves}

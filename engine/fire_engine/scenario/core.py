"""Profile, sim settings, the top-level Scenario, and the example factory."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, PrivateAttr

from .enums import SCHEMA_VERSION, AccountType
from .market import (
    Account, Allocation, AllocationSegment, InflationModel, MarketModel,
    PoolAllocationSegment, PoolAllocations,
)
from .income import Income, IncomeStream
from .expenses import ExpenseSection, ExpenseStream, Liability, LifePhase
from .spending import (
    ConversionRule, GuardrailRule, SpendingStrategy, WaterfallSegment, WaterfallStep,
    WithdrawalPolicy, default_waterfall,
)
from .health import ACAConfig, HSARule, IRMAAConfig, LTCConfig, SocialSecurity
from .housing import HousingConfig
from .partner import Partner
from .family import Child, CollegeSavings
from .relocation import Relocation
from .events import Event


class Profile(BaseModel):
    birth_year: int = 2000
    horizon_age: int = 90
    state_tax_rate: float = 0.05
    # Most states, Wisconsin included, exempt Social Security benefits.
    state_taxes_ss: bool = False
    # Whose death rates weigh the success rate by the odds of living that long.
    life_table: Literal["average", "male", "female"] = "average"


class SimSettings(BaseModel):
    n_paths: int = 2000
    seed: int = 42
    start_year: int = 2026
    success_threshold: float = 0.90
    coast_target_age: int = 60
    # Die-with-zero bequest floor (today's dollars). A path counts as a success
    # only if it funds all spending AND ends with at least this much real net
    # worth — a personal safety cushion or an intended inheritance/donation.
    # 0 (default) = pure die-with-zero: any non-negative ending is a success.
    legacy_target: float = 0.0


class Scenario(BaseModel):
    schema_version: int = SCHEMA_VERSION
    name: str = "Default"
    profile: Profile = Profile()
    accounts: list[Account] = Field(default_factory=list)
    allocation: Allocation = Allocation()
    # Optional age-keyed glidepath overriding `allocation` from each start_age.
    # Empty (default) = one static allocation for all years (back-compatible).
    allocation_schedule: list[AllocationSegment] = Field(default_factory=list)
    # Asset location: optional per-pool mixes overriding the global allocation
    # (e.g. bonds in the brokerage for the bridge, stocks in the Roth). All-None
    # (default) = every pool follows the global allocation (back-compatible).
    pool_allocations: PoolAllocations = Field(default_factory=PoolAllocations)
    # Age-keyed overrides of `pool_allocations` (each segment replaces the base
    # wholesale from its start_age). Empty = the base applies for all years.
    pool_allocation_schedule: list[PoolAllocationSegment] = Field(default_factory=list)
    market: MarketModel = MarketModel()
    inflation: InflationModel = InflationModel()
    income: Income = Income()
    # Additional income sources beyond the primary salary (side hustles, rental,
    # spouse). Empty = single-salary behavior (back-compatible).
    income_streams: list[IncomeStream] = Field(default_factory=list)
    retirement_age: int = 65
    expense_streams: list[ExpenseStream] = Field(default_factory=list)
    # Manual UI grouping for expense_streams. Sections are visual only; they do
    # not imply age ranges or change simulation math.
    expense_sections: list[ExpenseSection] = Field(default_factory=list)
    # Phases besides work and retirement, for the timeline only. None = the app's default.
    life_phases: list[LifePhase] | None = None
    # HSA-eligible out-of-pocket medical spending, kept in its own section rather
    # than mixed into the general expense table with a per-row checkbox. Always
    # essential medical; drives HSA utilization. The per-stream is_medical flag on
    # expense_streams is deprecated but still honored as a fallback for old data.
    medical_streams: list[ExpenseStream] = Field(default_factory=list)
    liabilities: list[Liability] = Field(default_factory=list)
    waterfall: list[WaterfallStep] = Field(default_factory=default_waterfall)
    # Optional age-keyed overrides of `waterfall` (e.g. divert from 401k to taxable
    # while saving for a house). Empty = the base waterfall applies for all years.
    waterfall_schedule: list[WaterfallSegment] = Field(default_factory=list)
    withdrawal_policy: WithdrawalPolicy = WithdrawalPolicy()
    conversion_rule: ConversionRule = ConversionRule()
    social_security: SocialSecurity = SocialSecurity()
    hsa: HSARule = HSARule()
    guardrails: GuardrailRule = GuardrailRule()
    spending_strategy: SpendingStrategy = SpendingStrategy()
    aca: ACAConfig = ACAConfig()
    irmaa: IRMAAConfig = IRMAAConfig()
    # Long-term / end-of-life care provision (off by default). When enabled it
    # adds a late-life essential, HSA-eligible medical expense over its window.
    ltc: LTCConfig = LTCConfig()
    # Primary residence (off by default). When enabled it derives the mortgage,
    # carrying costs, and an appreciating home asset from one today's-$ config;
    # the home equity rides a separate net-worth line and stays out of the
    # withdrawal / FIRE-success math.
    housing: HousingConfig = HousingConfig()
    # A spouse filing jointly (off by default: one person filing as single).
    partner: Partner = Field(default_factory=Partner)
    # Children, born or planned, and the college fund they share.
    children: list[Child] = Field(default_factory=list)
    college_savings: CollegeSavings = Field(default_factory=CollegeSavings)
    # Moves to a place with another state tax rate or cost of living.
    relocations: list[Relocation] = Field(default_factory=list)
    events: list[Event] = Field(default_factory=list)
    sim: SimSettings = SimSettings()

    # Set when a plan is moved to a later start but its dollars stay as they were.
    _tables_year: int | None = PrivateAttr(default=None)

    @property
    def tables_year(self) -> int:
        """The year whose published brackets and limits match this plan's dollars."""
        return self._tables_year if self._tables_year is not None else self.sim.start_year

    def keep_tax_tables_of(self, other: "Scenario") -> None:
        self._tables_year = other.tables_year

    @property
    def start_age(self) -> int:
        return self.sim.start_year - self.profile.birth_year

    @property
    def n_years(self) -> int:
        return self.profile.horizon_age - self.start_age + 1

    def retiring_at(self, age: int) -> "Scenario":
        """This plan with every range tied to retirement moved to `age`. The planned
        retirement age itself stays as it is."""
        def moved(item: BaseModel) -> BaseModel:
            ages = {}
            if item.starts_at_retirement:
                ages["start_age"] = age
            if getattr(item, "ends_at_retirement", False):
                ages["end_age"] = age - 1
            return item.model_copy(update=ages) if ages else item

        changed = {}
        for name in ("expense_streams", "medical_streams", "income_streams",
                     "allocation_schedule", "pool_allocation_schedule", "relocations"):
            before = getattr(self, name)
            after = [moved(item) for item in before]
            if any(a is not b for a, b in zip(after, before)):
                changed[name] = after
        return self.model_copy(update=changed) if changed else self

    def _move_values(self, age: int, name: str) -> list:
        moves = sorted((m for m in self.relocations if m.start_age <= age),
                       key=lambda m: m.start_age)
        return [v for m in moves if (v := getattr(m, name)) is not None]

    def state_tax_at(self, age: int) -> tuple[float, bool]:
        """State income tax rate, and whether the state taxes Social Security."""
        rate = [self.profile.state_tax_rate, *self._move_values(age, "state_tax_rate")][-1]
        taxes_ss = [self.profile.state_taxes_ss, *self._move_values(age, "state_taxes_ss")][-1]
        return rate, taxes_ss

    def price_level_at(self, age: int) -> float:
        """Everyday prices where you live at `age`, compared with where you live today."""
        return 1.0 + [0.0, *self._move_values(age, "spending_change")][-1]

    def event_year_index(self, event: Event) -> int:
        """Map an event to a 0-based simulation year index."""
        if event.age is not None:
            year = self.profile.birth_year + event.age
        elif event.year is not None:
            year = event.year
        else:
            raise ValueError(f"event {event.name!r} needs a year or an age")
        return year - self.sim.start_year


def require_runnable(scenario: Scenario) -> None:
    errors = validate_invariants(scenario)
    if errors:
        raise ValueError("invalid scenario: " + "; ".join(errors))


def validate_invariants(scenario: Scenario) -> list[str]:
    """Hard, engine-breaking input errors (empty list = safe to run).

    The backend mirror of the frontend's error-level checks (src/validate.ts):
    these are the cases where the simulation can't produce a meaningful result —
    a non-positive horizon yields zero years to simulate, an off-100% allocation
    silently mis-scales returns. ``run()`` raises ``ValueError`` on any of these
    so a malformed scenario (a hand-edited save, a stray API client) fails loudly
    with a readable message instead of crashing deep in the numerics.
    """
    # Only the truly unrunnable cases belong here — they crash the numerics or
    # silently mis-scale returns. "Retire past the horizon" is odd but the engine
    # handles it (you simply work the whole horizon), so it stays a frontend-only
    # advisory rather than a hard gate.
    errors: list[str] = []
    start_age = scenario.start_age
    if scenario.profile.horizon_age <= start_age:
        errors.append(
            f"horizon age ({scenario.profile.horizon_age}) must be after the "
            f"current age ({start_age}) — no years to simulate")
    a = scenario.allocation
    total = a.stocks + a.bonds + a.cash
    if abs(total - 1.0) > 1e-4:
        errors.append(f"allocation must sum to 1.0 (stocks+bonds+cash = {total:.4f})")
    if scenario.sim.n_paths < 1:
        errors.append(f"n_paths ({scenario.sim.n_paths}) must be at least 1")
    h = scenario.housing
    if h.enabled:
        # A non-positive term divides by zero in the amortization; an out-of-range
        # down payment yields a negative loan or a negative up-front outflow.
        if h.loan_term_years < 1:
            errors.append(
                f"housing loan term ({h.loan_term_years}) must be at least 1 year")
        if not 0.0 <= h.down_payment_pct <= 1.0:
            errors.append(
                f"housing down payment ({h.down_payment_pct:.2f}) must be a "
                f"fraction in [0, 1]")
    return errors


def example_scenario() -> Scenario:
    """A representative default scenario (used by GET /defaults and tests)."""
    essentials = "essential-needs"
    lifestyle = "lifestyle"
    return Scenario(
        name="Example",
        profile=Profile(birth_year=2000, horizon_age=90, state_tax_rate=0.05),
        accounts=[
            Account(type=AccountType.taxable, balance=45000, cost_basis=38000),
            Account(type=AccountType.trad_401k, balance=70000),
            Account(type=AccountType.roth_ira, balance=42000, roth_contribution_basis=32000),
            Account(type=AccountType.hsa, balance=14000),
            Account(type=AccountType.cash, balance=20000),
        ],
        allocation=Allocation(stocks=0.85, bonds=0.15, cash=0.0),
        allocation_schedule=[
            AllocationSegment(start_age=45, allocation=Allocation(stocks=0.75, bonds=0.20, cash=0.05)),
            AllocationSegment(start_age=60, allocation=Allocation(stocks=0.65, bonds=0.30, cash=0.05)),
        ],
        pool_allocations=PoolAllocations(
            roth=Allocation(stocks=1.0, bonds=0.0, cash=0.0),
        ),
        income=Income(gross_salary=110000, real_growth=0.03, growth_mode="nominal",
                      employer_match_pct=0.04, bonus=5000, bonus_vol=0.15),
        income_streams=[
            IncomeStream(name="Side project", annual=5000, start_age=26, end_age=40,
                         real_growth=0.0, growth_mode="real", vol=0.30,
                         ss_covered=True),
        ],
        retirement_age=50,
        expense_sections=[
            ExpenseSection(id=essentials, name="Essential Needs"),
            ExpenseSection(id=lifestyle, name="Lifestyle"),
        ],
        expense_streams=[
            ExpenseStream(id="housing-food-utilities", section_id=essentials,
                          name="Housing, food, and utilities", annual=36000,
                          essential=True),
            ExpenseStream(id="insurance-transportation", section_id=essentials,
                          name="Insurance and transportation", annual=9000,
                          essential=True),
            ExpenseStream(id="travel-hobbies", section_id=lifestyle,
                          name="Travel and hobbies", annual=12000),
        ],
        medical_streams=[
            ExpenseStream(name="Medical out-of-pocket", annual=1800,
                          extra_inflation=0.015, is_medical=True, essential=True),
        ],
        waterfall_schedule=[
            WaterfallSegment(
                start_age=40,
                steps=[
                    WaterfallStep(account=AccountType.trad_401k, kind="to_match"),
                    WaterfallStep(account=AccountType.hsa, kind="max"),
                    WaterfallStep(account=AccountType.roth_ira, kind="max"),
                    WaterfallStep(account=AccountType.taxable, kind="max"),
                ],
            ),
        ],
        withdrawal_policy=WithdrawalPolicy(mode="bracket_filled", bracket_top="12"),
        conversion_rule=ConversionRule(kind="fill_bracket", bracket_top="12"),
        social_security=SocialSecurity(benefit_mode="estimated", monthly_at_fra=2800,
                                       claiming_age=67, haircut=0.75,
                                       work_start_age=22, prior_avg_earnings=85000),
        hsa=HSARule(utilization=1.0, coverage="self_only", cash_buffer=2000),
        guardrails=GuardrailRule(enabled=True),
        aca=ACAConfig(enabled=True, benchmark_annual=10500, actual_annual=9500),
        sim=SimSettings(success_threshold=0.90, coast_target_age=60),
    )

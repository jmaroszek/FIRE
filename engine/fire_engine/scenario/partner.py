"""A second person in the plan: a spouse who files jointly."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

from .health import SocialSecurity
from .income import Income


class Partner(BaseModel):
    """The other half of a married couple. Off by default: one person, filing single.

    Money is shared. Balances are not split by owner, so rules that depend on age
    (59.5, required withdrawals, Rule of 55) follow the main person. Pay, payroll tax,
    contribution limits, Medicare and Social Security follow each person's own age."""

    enabled: bool = False
    birth_year: int = 2000
    # Pay, raises, bonus and employer match, just as for the main person. `bonus_vol`
    # is not used.
    income: Income = Field(default_factory=lambda: Income(real_growth=0.03))
    # Their own age at retirement. None = stops work in the same year as the main person.
    retirement_age: Optional[int] = None
    # `haircut` is not used: a benefit cut applies to both people alike, so the main
    # person's figure covers the household.
    social_security: SocialSecurity = Field(default_factory=lambda: SocialSecurity(
        benefit_mode="estimated", work_start_age=22))

    # The years after the first death. The survivor files as single, keeps the larger
    # Social Security benefit, and spends `survivor_spending` of the couple's budget.
    first_death: Literal["none", "you", "partner"] = "none"
    first_death_age: int = 85  # that person's own age in their last year
    survivor_spending: float = 0.8

    life_table: Literal["average", "male", "female"] = "average"

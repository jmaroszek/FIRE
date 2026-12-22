"""Children: what they cost, and money set aside for college."""

from __future__ import annotations

from pydantic import BaseModel, Field

ADULT_AGE = 18
CHILDCARE_END_AGE = 5  # kindergarten


class Child(BaseModel):
    """A child you have or plan to have. Costs are in today's dollars and come on top of
    the household budget, so they end by themselves when the child is grown.

    A child who lives with you also changes your taxes: the child tax credit, and head of
    household rates for one parent."""

    name: str = "Child"
    birth_year: int
    annual_cost: float = Field(default=0.0, ge=0.0)  # each year, birth through 17
    childcare_annual: float = Field(default=0.0, ge=0.0)  # on top, birth through 4
    college_annual: float = Field(default=0.0, ge=0.0)  # your share, per year of college
    college_years: int = Field(default=4, ge=0, le=6)  # from the year they turn 18


class CollegeSavings(BaseModel):
    """A 529 plan. It pays college costs first and nothing else, and it stays out of the
    money retirement can use. It moves from stocks to bonds as college gets close."""

    balance: float = Field(default=0.0, ge=0.0)
    contributed: float | None = None  # what was put in; None = the whole balance
    # Saved each year while you work, until the youngest child starts college.
    annual_contribution: float = Field(default=0.0, ge=0.0)

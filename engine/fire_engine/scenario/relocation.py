"""Moving somewhere with different taxes and prices."""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class Relocation(BaseModel):
    """A move that takes effect at an age and lasts until the next one. Selling or buying
    a home is set on Housing, not here."""

    name: str = "Move"
    start_age: int
    starts_at_retirement: bool = False  # start_age follows the retirement age being tried
    # None keeps the rate in force before the move.
    state_tax_rate: Optional[float] = Field(default=None, ge=0.0, le=0.2)
    state_taxes_ss: Optional[bool] = None
    # Everyday spending there compared with where you live today: -0.15 is 15% cheaper.
    # Medical costs, loans, children and the home's own costs do not change.
    spending_change: float = Field(default=0.0, ge=-0.9, le=5.0)

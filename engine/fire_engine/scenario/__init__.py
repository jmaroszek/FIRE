"""Scenario data model, split by concern. Public API unchanged: import
names straight from `fire_engine.scenario`."""

from .enums import (
    SCHEMA_VERSION,
    AccountType,
    TRAD_TYPES,
    ROTH_TYPES,
    WithdrawalSource,
    EventKind,
)
from .market import (
    Account,
    Allocation,
    AssetParams,
    MarketModel,
    InflationModel,
    AllocationSegment,
    PoolAllocations,
    PoolAllocationSegment,
)
from .income import (
    Income,
    IncomeStream,
)
from .expenses import (
    ExpenseSection,
    ExpenseStream,
    Liability,
)
from .spending import (
    GuardrailRule,
    TaxRegimeShock,
    SpendingStrategy,
    WaterfallStep,
    default_waterfall,
    WaterfallSegment,
    WithdrawalPolicy,
    ConversionRule,
)
from .health import (
    SocialSecurity,
    SS_CLAIMING_FACTORS,
    HSARule,
    ACAConfig,
    IRMAABracket,
    IRMAAConfig,
    LTCConfig,
)
from .housing import (
    HousingConfig,
)
from .events import (
    RegimeOverrides,
    Event,
)
from .partner import Partner
from .family import ADULT_AGE, CHILDCARE_END_AGE, Child, CollegeSavings
from .relocation import Relocation
from .core import (
    Profile,
    SimSettings,
    Scenario,
    example_scenario,
    require_runnable,
    validate_invariants,
)

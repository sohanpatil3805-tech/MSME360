"""Synthetic MSME demo dataset generator package (Phase 12)."""

from .generator import ScenarioSeedResult, SeedSummary, seed_demo_scenarios
from .scenarios import SCENARIO_KEYS, SCENARIO_SPECS, ScenarioSpec

__all__ = [
    "SCENARIO_KEYS",
    "SCENARIO_SPECS",
    "ScenarioSeedResult",
    "ScenarioSpec",
    "SeedSummary",
    "seed_demo_scenarios",
]

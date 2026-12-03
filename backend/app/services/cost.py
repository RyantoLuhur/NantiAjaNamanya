"""Process-wide cost accounting for search, link and model calls.

The competition reimburses at most RM150 per team, so every external call is
counted from process start. Counters are guarded by a lock because pipeline
steps may run on worker threads while roadmap generation runs on request threads.
"""

from __future__ import annotations

import threading
from dataclasses import asdict, dataclass
from typing import Any

from app.core.config import get_settings

_lock = threading.Lock()


@dataclass
class CostCounters:
    search_calls: int = 0
    youtube_calls: int = 0
    google_calls: int = 0
    web_search_calls: int = 0
    model_calls: int = 0
    model_input_tokens: int = 0
    model_output_tokens: int = 0

    def copy(self) -> "CostCounters":
        return CostCounters(**asdict(self))


_counters = CostCounters()


def reset() -> None:
    """Start a fresh accounting window."""
    global _counters
    with _lock:
        _counters = CostCounters()


def record_search(count: int = 1) -> None:
    with _lock:
        _counters.search_calls += max(0, int(count))


def record_youtube(count: int = 1) -> None:
    with _lock:
        _counters.youtube_calls += max(0, int(count))


def record_google(count: int = 1) -> None:
    with _lock:
        _counters.google_calls += max(0, int(count))


def record_web_search(count: int = 1) -> None:
    with _lock:
        _counters.web_search_calls += max(0, int(count))


def record_model(input_tokens: int = 0, output_tokens: int = 0) -> None:
    with _lock:
        _counters.model_calls += 1
        _counters.model_input_tokens += max(0, int(input_tokens or 0))
        _counters.model_output_tokens += max(0, int(output_tokens or 0))


def snapshot() -> CostCounters:
    with _lock:
        return _counters.copy()


def _cost_usd(counters: CostCounters, settings: Any) -> dict[str, float]:
    search = counters.search_calls * float(settings.search_cost_per_call_usd)
    links = (
        counters.youtube_calls * float(settings.youtube_cost_per_call_usd)
        + counters.google_calls * float(settings.google_cse_cost_per_call_usd)
        + counters.web_search_calls * float(settings.web_link_cost_per_call_usd)
    )
    model = (
        counters.model_input_tokens / 1000 * float(settings.llm_input_cost_per_1k_usd)
        + counters.model_output_tokens / 1000 * float(settings.llm_output_cost_per_1k_usd)
    )
    return {
        "search": round(search, 6),
        "links": round(links, 6),
        "model": round(model, 6),
        "total": round(search + links + model, 6),
    }


def budget_status() -> dict[str, Any]:
    """Return a JSON-serializable cost and RM150 budget snapshot."""
    settings = get_settings()
    counters = snapshot()
    costs = _cost_usd(counters, settings)
    budget_rm = float(settings.budget_rm)
    rate = float(settings.usd_to_rm) or 1.0
    spend_rm = round(costs["total"] * rate, 4)
    remaining = round(max(budget_rm - spend_rm, 0.0), 4)
    return {
        "searchCalls": counters.search_calls,
        "youtubeCalls": counters.youtube_calls,
        "googleCalls": counters.google_calls,
        "webSearchCalls": counters.web_search_calls,
        "modelCalls": counters.model_calls,
        "modelInputTokens": counters.model_input_tokens,
        "modelOutputTokens": counters.model_output_tokens,
        "currency": "USD",
        "budgetCurrency": "MYR",
        "searchCostUsd": costs["search"],
        "linkCostUsd": costs["links"],
        "modelCostUsd": costs["model"],
        "estimatedCostUsd": costs["total"],
        "usdToRm": rate,
        "budgetRm": budget_rm,
        "estimatedSpendRm": spend_rm,
        "remainingRm": remaining,
        "overBudget": spend_rm >= budget_rm,
        "nearBudget": not spend_rm >= budget_rm and remaining <= budget_rm * 0.1,
        "note": (
            "Counted from process start across search, YouTube, Google/web and model "
            "calls. Rates are configuration, not measured invoices."
        ),
    }


def can_spend(additional_usd: float = 0.0) -> bool:
    """True while estimated spend remains below the RM150 cap."""
    settings = get_settings()
    counters = snapshot()
    costs = _cost_usd(counters, settings)
    projected_rm = (costs["total"] + max(0.0, float(additional_usd))) * float(
        settings.usd_to_rm
    )
    return projected_rm < float(settings.budget_rm)


def budget_exceeded() -> bool:
    return not can_spend(0.0)

"""Explore run state container for LangGraph."""

from __future__ import annotations

from typing import Any, TypedDict


class ExploreState(TypedDict, total=False):
    """State passed through explore graph nodes."""
    
    # Input
    run_id: str
    user_id: str | None
    query: str
    location: str
    specialization: str | None
    mode: str  # "quick" or "deep"
    normalized_role: str
    
    # Clarification (if needed)
    needs_clarification: bool
    clarification_options: list[dict[str, str]]
    
    # Research phase
    plan: dict[str, Any]  # Research plan per dimension
    search_results: dict[str, list[dict]]  # Raw Tavily results per dimension
    page_texts: dict[str, dict[str, str]]  # Extracted text per dimension per URL
    
    # Fact extraction phase
    candidate_facts: dict[str, list[dict]]  # Raw candidate facts per dimension
    skill_demand: dict[str, Any]  # D3 skill ranking + counts
    facts: dict[str, list[dict]]  # Validated facts per dimension
    
    # Synthesis phase
    summaries: dict[str, str]  # Final summaries per dimension
    
    # Status
    dimension_status: dict[str, str]  # D1-D5 status (waiting, searching, extracting, validating, done, error, not_found)
    errors: list[str]
    
    # Retry logic
    retry_dimension: str | None
    retry_count: int
    max_retries: int
    
    # Completion
    done: bool

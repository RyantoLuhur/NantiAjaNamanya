"""LangGraph orchestrator: fixed PRD §8.5 flow, no supervisor package.

The graph is the orchestrator (a deterministic state machine). Agents are nodes,
not free-roaming supervisors. One branch covers full assessment vs reassessment
via the state, and the validator owns a single conditional retry.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

from langgraph.graph import END, START, StateGraph

from app.agents import nodes
from app.agents.memory import get_checkpointer
from app.agents.state import AgentState


def build_graph():
    graph = StateGraph(AgentState)

    graph.add_node("plan", nodes.plan_node)
    graph.add_node("profile", nodes.profile_node)
    graph.add_node("market", nodes.market_node)
    graph.add_node("curriculum", nodes.curriculum_node)
    graph.add_node("validator", nodes.validator_node)
    graph.add_node("retry", nodes.retry_node)
    graph.add_node("coach", nodes.coach_node)
    graph.add_node("finalize", nodes.finalize_node)

    graph.add_edge(START, "plan")
    graph.add_edge("plan", "profile")

    graph.add_conditional_edges(
        "profile",
        nodes.route_after_profile,
        {"market": "market", "finalize": "finalize"},
    )
    graph.add_conditional_edges(
        "market",
        nodes.route_after_market,
        {"curriculum": "curriculum", "validator": "validator", "finalize": "finalize"},
    )
    graph.add_conditional_edges(
        "curriculum",
        nodes.route_after_curriculum,
        {"validator": "validator", "finalize": "finalize"},
    )
    graph.add_conditional_edges(
        "validator",
        nodes.route_after_validator,
        {"retry": "retry", "coach": "coach", "finalize": "finalize"},
    )

    graph.add_conditional_edges(
        "retry",
        nodes.route_after_retry,
        {"market": "market", "curriculum": "curriculum"},
    )
    graph.add_edge("coach", "finalize")
    graph.add_edge("finalize", END)

    return graph.compile(checkpointer=get_checkpointer())


@lru_cache
def compiled_graph():
    return build_graph()


def initial_state(run_id: str) -> dict[str, Any]:
    return nodes._base_state(run_id)


def graph_config(run_id: str) -> dict[str, Any]:
    return {"configurable": {"thread_id": run_id}}

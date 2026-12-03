"""LangChain chat-model wiring and a small bounded tool loop.

The agents are optional: with no provider/key the graph falls back to the
deterministic services. When a model is configured, every agent still receives
Python-computed facts and returns a Pydantic schema.
"""

from __future__ import annotations

import json
from typing import Any, Sequence, TypeVar

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import (
    HumanMessage,
    SystemMessage,
    ToolMessage,
)
from langchain_core.tools import BaseTool
from pydantic import BaseModel

from app.core.config import get_settings

T = TypeVar("T", bound=BaseModel)


def llm_available() -> bool:
    settings = get_settings()
    return settings.llm_provider.lower() not in {"", "none", "off", "disabled"}


def get_chat_model() -> BaseChatModel | None:
    """Build the configured chat model, or ``None`` for the offline fallback."""
    settings = get_settings()
    provider = settings.llm_provider.strip().lower()
    if provider in {"", "none", "off", "disabled"}:
        return None

    if provider in {"google", "gemini", "google_genai", "google-genai"}:
        from langchain_google_genai import ChatGoogleGenerativeAI

        api_key = settings.llm_api_key
        kwargs: dict[str, Any] = {
            "model": settings.llm_model,
            "temperature": settings.llm_temperature,
        }
        if api_key:
            kwargs["google_api_key"] = api_key
        return ChatGoogleGenerativeAI(**kwargs)

    if provider in {"openai", "open-ai"}:
        try:
            from langchain_openai import ChatOpenAI
        except ImportError as exc:  # pragma: no cover - optional dependency
            raise RuntimeError(
                "Install langchain-openai to use the openai provider."
            ) from exc
        return ChatOpenAI(
            model=settings.llm_model,
            temperature=settings.llm_temperature,
            api_key=settings.llm_api_key,
        )

    raise RuntimeError(f"Unsupported LLM provider: {settings.llm_provider}")


def _to_json(value: Any) -> str:
    try:
        return json.dumps(value, default=str)[:6000]
    except Exception:  # noqa: BLE001
        return str(value)[:6000]


def _execute_tool(tools: dict[str, BaseTool], name: str, args: dict[str, Any]) -> Any:
    tool = tools.get(name)
    if tool is None:
        return {"error": f"Unknown tool: {name}"}
    try:
        return tool.invoke(args)
    except Exception as exc:  # noqa: BLE001 - report back to the model
        return {"error": f"{type(exc).__name__}: {exc}"}


def run_structured_agent(
    *,
    schema: type[T],
    system_prompt: str,
    user_prompt: str,
    tools: Sequence[BaseTool] = (),
    max_tool_rounds: int | None = None,
) -> T | None:
    """Invoke the model, optionally use tools, then parse a Pydantic output.

    Returns ``None`` on any failure so callers can keep their deterministic
    result instead of surfacing an LLM error.
    """
    model = get_chat_model()
    if model is None:
        return None

    settings = get_settings()
    rounds = max_tool_rounds if max_tool_rounds is not None else settings.llm_max_tool_rounds
    tool_map = {tool.name: tool for tool in tools}
    bound = model.bind_tools(tools) if tools else model

    messages: list[Any] = [SystemMessage(content=system_prompt), HumanMessage(content=user_prompt)]
    try:
        for _ in range(max(rounds, 1)):
            response = bound.invoke(messages)
            messages.append(response)
            tool_calls = getattr(response, "tool_calls", []) or []
            if not tool_calls:
                break
            for call in tool_calls:
                result = _execute_tool(tool_map, call.get("name", ""), call.get("args", {}))
                messages.append(
                    ToolMessage(
                        content=_to_json(result),
                        tool_call_id=call.get("id", ""),
                    )
                )

        messages.append(
            HumanMessage(
                content=(
                    "Return the final answer as the required JSON schema. "
                    "Use only the facts above; never invent numbers."
                )
            )
        )
        structured = model.with_structured_output(schema)
        return structured.invoke(messages)
    except Exception:  # noqa: BLE001 - the deterministic path is the safety net
        return None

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
from app.services import cost

T = TypeVar("T", bound=BaseModel)


def llm_available() -> bool:
    settings = get_settings()
    if settings.llm_provider.lower() in {"", "none", "off", "disabled"}:
        return False
    return not cost.budget_exceeded()


def get_chat_model(*, task: str = "coaching", model_override: str | None = None) -> BaseChatModel | None:
    """Build the configured chat model, or ``None`` for the offline fallback.

    Routine extraction uses ``settings.extraction_model`` (smaller/cheaper);
    coaching and synthesis use ``settings.llm_model``.
    """
    settings = get_settings()
    provider = settings.llm_provider.strip().lower()
    if provider in {"", "none", "off", "disabled"} or cost.budget_exceeded():
        return None

    chosen_model = (
        model_override
        or (
            settings.extraction_model
            if task == "extraction" and settings.extraction_model
            else settings.llm_model
        )
    )

    if provider in {"google", "gemini", "google_genai", "google-genai"}:
        from langchain_google_genai import ChatGoogleGenerativeAI

        api_key = settings.llm_api_key
        kwargs: dict[str, Any] = {
            "model": chosen_model,
            "temperature": settings.llm_temperature,
            "timeout": settings.llm_timeout_seconds,
            "max_retries": settings.llm_max_retries,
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
            model=chosen_model,
            temperature=settings.llm_temperature,
            timeout=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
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


def _record_usage(response: Any) -> None:
    meta = getattr(response, "usage_metadata", None) or {}
    if isinstance(meta, dict):
        in_tok = int(meta.get("input_tokens") or 0)
        out_tok = int(meta.get("output_tokens") or 0)
    else:
        in_tok = int(getattr(meta, "input_tokens", 0) or 0)
        out_tok = int(getattr(meta, "output_tokens", 0) or 0)
    cost.record_model(input_tokens=in_tok, output_tokens=out_tok)


def _invoke_structured(
    model: BaseChatModel,
    *,
    schema: type[T],
    system_prompt: str,
    user_prompt: str,
    tools: Sequence[BaseTool],
    rounds: int,
) -> T:
    messages: list[Any] = [SystemMessage(content=system_prompt), HumanMessage(content=user_prompt)]
    if tools and rounds > 0:
        tool_map = {tool.name: tool for tool in tools}
        bound = model.bind_tools(tools)
        for _ in range(rounds):
            response = bound.invoke(messages)
            _record_usage(response)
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
    out = structured.invoke(messages)
    cost.record_model()
    return out


def run_structured_agent(
    *,
    schema: type[T],
    system_prompt: str,
    user_prompt: str,
    tools: Sequence[BaseTool] = (),
    max_tool_rounds: int | None = None,
    task: str = "coaching",
) -> T | None:
    """Invoke the model, optionally use tools, then parse a Pydantic output.

    Returns ``None`` on any failure so callers can keep their deterministic
    result instead of surfacing an LLM error.
    """
    model = get_chat_model(task=task)
    if model is None:
        return None

    settings = get_settings()
    rounds = max_tool_rounds if max_tool_rounds is not None else settings.llm_max_tool_rounds
    try:
        return _invoke_structured(
            model,
            schema=schema,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            tools=tools,
            rounds=rounds,
        )
    except Exception:  # noqa: BLE001 - try fallback model once before deterministic safety net
        fallback_name = (settings.llm_fallback_model or "").strip()
        primary_name = (
            settings.extraction_model
            if task == "extraction" and settings.extraction_model
            else settings.llm_model
        )
        if fallback_name and fallback_name != primary_name:
            try:
                fallback_model = get_chat_model(task=task, model_override=fallback_name)
                if fallback_model is not None:
                    return _invoke_structured(
                        fallback_model,
                        schema=schema,
                        system_prompt=system_prompt,
                        user_prompt=user_prompt,
                        tools=tools,
                        rounds=rounds,
                    )
            except Exception:  # noqa: BLE001
                return None
        return None

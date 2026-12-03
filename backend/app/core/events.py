"""In-process event bus powering the Server-Sent Events (SSE) stream.

One worker only: the registry lives in memory, so a reload loses replay history.
Events are also persisted in run_events, which is what a multi-worker setup would
replay from instead.
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from typing import Any


@dataclass
class RunChannel:
    run_id: str
    history: list[dict[str, Any]] = field(default_factory=list)
    queue: asyncio.Queue[tuple[str, dict[str, Any] | None]] = field(
        default_factory=asyncio.Queue
    )
    closed: bool = False

    def publish(self, event: dict[str, Any]) -> None:
        if self.closed:
            return
        self.history.append(event)
        self.queue.put_nowait(("event", event))

    def close(self) -> None:
        if self.closed:
            return
        self.closed = True
        self.queue.put_nowait(("close", None))

    async def stream(self, last_event_id: int | None = None):
        """Yield SSE frames: replay, then live events, then a terminal frame."""
        last_seq = last_event_id or 0
        for event in self.history:
            seq = int(event["seq"])
            if seq <= last_seq:
                continue
            yield format_sse(event)
            last_seq = seq

        while True:
            if self.closed and self.queue.empty():
                break
            try:
                kind, event = await asyncio.wait_for(self.queue.get(), timeout=15)
            except asyncio.TimeoutError:
                yield ": keep-alive\n\n"
                continue
            if kind == "close":
                break
            if event is not None:
                seq = int(event["seq"])
                if seq <= last_seq:
                    continue
                yield format_sse(event)
                last_seq = seq

        yield "event: done\ndata: {}\n\n"


def format_sse(event: dict[str, Any]) -> str:
    payload = json.dumps(event, separators=(",", ":"), default=str)
    return f"id: {event['seq']}\nevent: progress\ndata: {payload}\n\n"


class RunRegistry:
    def __init__(self) -> None:
        self._channels: dict[str, RunChannel] = {}

    def create(self, run_id: str) -> RunChannel:
        channel = RunChannel(run_id=run_id)
        self._channels[run_id] = channel
        return channel

    def get(self, run_id: str) -> RunChannel | None:
        return self._channels.get(run_id)

    def drop(self, run_id: str) -> None:
        self._channels.pop(run_id, None)


registry = RunRegistry()

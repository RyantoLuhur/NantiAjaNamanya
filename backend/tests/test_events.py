import asyncio

from app.core.events import RunChannel


def test_run_channel_broadcasts_every_event_to_each_subscriber():
    channel = RunChannel("run-1")
    first: asyncio.Queue = asyncio.Queue()
    second: asyncio.Queue = asyncio.Queue()
    channel.subscribers.update({first, second})
    event = {"seq": 1, "stage": "profile"}
    channel.publish(event)
    assert first.get_nowait() == event
    assert second.get_nowait() == event
    assert len(channel.history) == 1

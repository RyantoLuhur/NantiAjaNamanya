"""Learning-link policy: YouTube + web, top five, no tiers, cache, fallback."""

from __future__ import annotations

from app.core.config import get_settings
from app.services import links


def _result(title, url, *, provider="Example", kind="article", source="Web search", duration=""):
    return {
        "title": title,
        "url": url,
        "provider": provider,
        "level": "",
        "cost": "free",
        "kind": kind,
        "source": source,
        "duration": duration,
    }


def _fake_results():
    return [
        _result("Python full course", "https://www.youtube.com/watch?v=abc123", provider="Learn Python", kind="video", source="YouTube", duration="1 h 20 min"),
        _result("Python official tutorial", "https://docs.python.org/3/tutorial/", provider="Python docs", kind="documentation"),
        _result("Python practice exercises", "https://www.practicepython.org/", provider="Practice Python", kind="practice"),
        _result("Real Python basics", "https://realpython.com/python-basics/", provider="Real Python"),
        _result("Python crash course notes", "https://example.edu/python-notes", provider="example.edu"),
        _result("Python video again", "https://youtu.be/abc123", provider="Learn Python", kind="video", source="YouTube"),
        _result("Unrelated cooking page", "https://example.com/cooking", provider="example.com"),
        _result("Broken link", "javascript:alert(1)", provider="bad"),
    ]


def _sandbox(tmp_path, monkeypatch):
    monkeypatch.setattr(links, "LINK_CACHE_DIR", tmp_path / "links")
    settings = get_settings()
    monkeypatch.setattr(settings, "youtube_api_key", "test-youtube", raising=False)
    monkeypatch.setattr(settings, "google_cse_api_key", None, raising=False)
    monkeypatch.setattr(settings, "google_cse_id", None, raising=False)
    monkeypatch.setattr(settings, "link_search_api_key", "test-web", raising=False)
    monkeypatch.setattr(settings, "search_api_key", None, raising=False)
    monkeypatch.setattr(settings, "link_cache_ttl_minutes", 720, raising=False)
    monkeypatch.setattr(settings, "check_links", False, raising=False)
    return settings


def test_finder_returns_top_five_with_a_source_mix_and_no_tier(tmp_path, monkeypatch):
    _sandbox(tmp_path, monkeypatch)
    monkeypatch.setattr(links, "_live_links", lambda settings, query, limit: _fake_results())

    found = links.find_learning_links("Python", level="Beginner", limit=9)

    assert len(found) == 5
    assert len({link["url"] for link in found}) == 5
    assert all("tier" not in link for link in found)
    assert all(link["lastChecked"] for link in found)
    assert any(link["source"] == "YouTube" and link["kind"] == "video" for link in found)
    assert any(link["source"] == "Web search" for link in found)
    assert any(link["duration"] for link in found)


def test_finder_rejects_irrelevant_invalid_and_duplicate_urls(tmp_path, monkeypatch):
    _sandbox(tmp_path, monkeypatch)
    monkeypatch.setattr(links, "_live_links", lambda settings, query, limit: _fake_results())

    found = links.find_learning_links("Python", topic="decorators", limit=5)

    urls = [link["url"] for link in found]
    assert "javascript:alert(1)" not in urls
    assert "https://example.com/cooking" not in urls
    assert urls.count("https://youtu.be/abc123") + urls.count(
        "https://www.youtube.com/watch?v=abc123"
    ) <= 1


def test_finder_caches_per_query(tmp_path, monkeypatch):
    _sandbox(tmp_path, monkeypatch)
    calls = {"count": 0}

    def fake_live(settings, query, limit):
        calls["count"] += 1
        return _fake_results()

    monkeypatch.setattr(links, "_live_links", fake_live)

    first = links.find_learning_links("Python", level="Beginner")
    second = links.find_learning_links("Python", level="Beginner")

    assert calls["count"] == 1
    assert first == second


def test_finder_falls_back_to_the_catalog_without_keys(tmp_path, monkeypatch):
    settings = _sandbox(tmp_path, monkeypatch)
    monkeypatch.setattr(settings, "youtube_api_key", None, raising=False)
    monkeypatch.setattr(settings, "link_search_api_key", None, raising=False)
    monkeypatch.setattr(settings, "search_api_key", None, raising=False)

    found = links.find_learning_links("Python", level="Beginner")

    assert found
    assert len(found) <= 5
    assert all(link["checked"] for link in found)
    assert all("tier" not in link for link in found)


def test_finder_shows_fewer_than_five_when_only_one_link_exists(tmp_path, monkeypatch):
    settings = _sandbox(tmp_path, monkeypatch)
    monkeypatch.setattr(settings, "youtube_api_key", None, raising=False)
    monkeypatch.setattr(settings, "link_search_api_key", None, raising=False)
    monkeypatch.setattr(settings, "search_api_key", None, raising=False)

    found = links.find_learning_links("Kubernetes", level="Beginner")

    assert len(found) == 1
    assert found[0]["url"] == "https://kubernetes.io/docs/tutorials/kubernetes-basics/"

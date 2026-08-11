from datetime import datetime

import httpx
import pytest

from hytrax_research.reach import AgentReachAdapter


def test_read_public_returns_hashed_evidence() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://r.jina.ai/https://example.com"
        return httpx.Response(200, text="# Example\nA public company page")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    evidence = AgentReachAdapter(client=client).read_public("https://example.com")
    assert evidence.source_type == "website"
    assert evidence.content_hash
    datetime.fromisoformat(evidence.captured_at)


def test_read_public_falls_back_when_reader_rejects() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "r.jina.ai":
            return httpx.Response(403)
        return httpx.Response(200, text="<html>Direct public page</html>")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    evidence = AgentReachAdapter(client=client).read_public("https://example.com")
    assert "Direct public page" in evidence.content


def test_private_targets_are_rejected() -> None:
    with pytest.raises(ValueError, match="Local hosts"):
        AgentReachAdapter(client=httpx.Client()).read_public("http://localhost:8080")

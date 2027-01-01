from unittest.mock import Mock

import pytest
from fastapi import Request

from acf.ratelimit import RateLimiter


@pytest.mark.parametrize("path", ["projects/id/reviews", "auth/demo-token", "repo/ask", "repo/wiki", "mcp"])
async def test_local_budget(path, monkeypatch):
    warning = Mock()
    monkeypatch.setattr("acf.ratelimit.log.warning", warning)
    limiter = RateLimiter("redis://localhost", 600, auth_per_minute=5)
    limiter._redis = Mock()
    limiter._redis.pipeline.side_effect = OSError()

    def request(route):
        return Request({"type": "http", "path": "/api/v1/" + route, "method": "POST", "headers": []})

    for _ in range(5):
        assert await limiter.check(request(path)) is None
    response = await limiter.check(request(path))
    assert response and response.status_code == 429
    assert await limiter.check(request("projects")) is None
    warning.assert_called_once()

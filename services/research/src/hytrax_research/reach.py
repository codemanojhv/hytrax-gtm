from __future__ import annotations

import hashlib
import json
import os
import socket
import subprocess
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from ipaddress import ip_address
from pathlib import Path
from typing import Callable
from urllib.parse import urljoin, urlparse

import httpx


@dataclass(frozen=True)
class ReachEvidence:
    source_url: str
    source_type: str
    captured_at: str
    content: str
    content_hash: str


Resolver = Callable[[str, int], list[tuple[object, object, object, object, tuple[str, int]]]]


def _validate_public_url(url: str, resolver: Resolver | None = None) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Only HTTP(S) URLs are supported")
    if parsed.username or parsed.password:
        raise ValueError("Credential-bearing URLs are not allowed")
    if parsed.hostname.lower() in {"localhost", "localhost.localdomain"}:
        raise ValueError("Local hosts are not valid research targets")
    try:
        resolve = resolver or (lambda host, port: socket.getaddrinfo(host, port, type=socket.SOCK_STREAM))
        addresses = {info[4][0] for info in resolve(parsed.hostname, parsed.port or 443)}
    except socket.gaierror as error:
        raise ValueError("Target hostname could not be resolved") from error
    if any(ip_address(address).is_private or ip_address(address).is_loopback or ip_address(address).is_link_local for address in addresses):
        raise ValueError("Private or local network targets are not allowed")


class AgentReachAdapter:
    """Typed boundary around Agent Reach and its upstream channel tools.

    Agent Reach itself is a capability installer/router. Public page reading
    uses its documented Jina Reader path. Authenticated social jobs are
    intentionally not executed by this server adapter; those belong to the
    signed local Reach Runner.
    """

    def __init__(
        self,
        executable: str | None = None,
        client: httpx.Client | None = None,
        resolver: Resolver | None = None,
    ) -> None:
        self.executable = executable or str(Path(os.environ.get("VIRTUAL_ENV", sys_prefix())) / "Scripts" / "agent-reach.exe")
        self.client = client or httpx.Client(timeout=httpx.Timeout(30.0, connect=5.0), follow_redirects=False)
        self.resolver = resolver

    def doctor(self) -> dict[str, object]:
        result = subprocess.run([self.executable, "doctor", "--json"], check=False, capture_output=True, text=True)
        if result.returncode not in {0, 1}:
            raise RuntimeError(result.stderr.strip() or "Agent Reach doctor failed")
        try:
            return json.loads(result.stdout)
        except json.JSONDecodeError:
            return {"raw": result.stdout, "exitCode": result.returncode}

    def read_public(self, url: str) -> ReachEvidence:
        _validate_public_url(url, self.resolver)
        response = self._get_with_public_redirects(
            f"https://r.jina.ai/{url}",
            validate_target=True,
        )
        if response.is_error:
            # Jina is the Agent Reach documented public-reader path, but it
            # can reject an otherwise public URL. Keep a bounded direct-fetch
            # fallback so one upstream reader outage does not drop a run.
            response = self._get_with_public_redirects(
                url,
                headers={"user-agent": "HytraxResearch/0.1 (+public-site-intelligence)"},
                validate_target=True,
            )
        response.raise_for_status()
        content = response.text[:5_000_000]
        return ReachEvidence(
            source_url=url,
            source_type="website",
            captured_at=datetime.now(timezone.utc).isoformat(),
            content=content,
            content_hash=hashlib.sha256(content.encode("utf-8")).hexdigest(),
        )

    def _get_with_public_redirects(
        self,
        url: str,
        *,
        headers: dict[str, str] | None = None,
        validate_target: bool = False,
    ) -> httpx.Response:
        current = url
        for _ in range(6):
            response = self.client.get(current, headers=headers, follow_redirects=False)
            if response.status_code not in {301, 302, 303, 307, 308}:
                if validate_target:
                    _validate_public_url(current, self.resolver)
                return response
            location = response.headers.get("location")
            if not location:
                return response
            current = urljoin(current, location)
            if validate_target:
                _validate_public_url(current, self.resolver)
        raise ValueError("Too many redirects while reading public evidence")


def sys_prefix() -> str:
    return str(Path(os.sys.executable).parent.parent)


def evidence_json(evidence: ReachEvidence) -> str:
    return json.dumps(asdict(evidence), ensure_ascii=False)

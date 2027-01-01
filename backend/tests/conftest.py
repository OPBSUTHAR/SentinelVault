"""Shared pytest fixtures for the SentinelVault backend test suite.

The suite is fully offline: SQLite lives in a temporary directory and the
Have I Been Pwned HTTP calls are replaced with a deterministic fake.
"""
from __future__ import annotations

import hashlib
import os
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Configure the app BEFORE importing app.config / app.db.
_TEST_DB_DIR = tempfile.mkdtemp(prefix="sentinelvault-tests-")
os.environ["DATABASE_PATH"] = str(Path(_TEST_DB_DIR) / "test.db")
os.environ["JWT_SECRET"] = "sentinelvault-test-secret-not-for-production"
os.environ["APP_ENV"] = "test"
os.environ["HIBP_API_KEY"] = ""
os.environ["PUBLIC_BASE_URL"] = "http://localhost:5176"

# Passwords the fake Pwned Passwords range endpoint reports as breached.
PWNED_PASSWORDS = {
    "password123": 12345,
    "netflix2019": 5400,
    "sbi@2019": 320,
    "paytm@123": 880,
    "hunter2hunter2": 45000,
}

STRONG_PASSWORD = "V!0let-GaRden-77#Orbit-2026"
ANOTHER_STRONG_PASSWORD = "C0balt-Lantern#92-Quartz!Tide"
ROTATED_STRONG_PASSWORD = "N3bula-Harbor$58-Flint@Vine"

TABLES = [
    "share_views",
    "shares",
    "emergency_requests",
    "emergency_contacts",
    "rotation_events",
    "alerts",
    "security_events",
    "breach_events",
    "vault_items",
    "sessions_meta",
    "users",
]


class FakeResponse:
    def __init__(self, status_code: int = 200, text: str = "", payload=None):
        self.status_code = status_code
        self.text = text
        self._payload = payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    def json(self):
        return self._payload


@pytest.fixture(autouse=True)
def fake_hibp(monkeypatch):
    """Deterministic, offline stand-in for Have I Been Pwned."""
    from app.services import breach

    calls = {"pwned": [], "email": []}
    pwned_by_prefix: dict[str, list[str]] = {}
    for password, count in PWNED_PASSWORDS.items():
        digest = hashlib.sha1(password.encode()).hexdigest().upper()
        pwned_by_prefix.setdefault(digest[:5], []).append(f"{digest[5:]}:{count}")

    def fake_get(url, headers=None, timeout=None):
        if "/range/" in url:
            calls["pwned"].append({"url": url, "headers": headers or {}})
            prefix = url.rsplit("/", 1)[-1].upper()
            lines = list(pwned_by_prefix.get(prefix, []))
            lines.append(f"{'0' * 35}:0")  # Add-Padding filler
            return FakeResponse(text="\n".join(lines))
        if "breachedaccount" in url:
            calls["email"].append({"url": url, "headers": headers or {}})
            return FakeResponse(payload=[{
                "Name": "ExampleBreach",
                "BreachDate": "2024-01-01",
                "PwnCount": 1_500_000,
                "DataClasses": ["Email addresses", "Passwords"],
            }])
        return FakeResponse(status_code=404, text="not found")

    monkeypatch.setattr(breach.httpx, "get", fake_get)
    return calls


@pytest.fixture(autouse=True)
def clean_db(fake_hibp):
    """Start every test with empty tables (schema is created on first use)."""
    from app import db

    db.get_db()
    for table in TABLES:
        db.execute(f"DELETE FROM {table}")
    yield


@pytest.fixture
def wipe_db():
    """Simulate a brand-new serverless instance (empty database)."""
    from app import db

    def _wipe():
        db.get_db()
        for table in TABLES:
            db.execute(f"DELETE FROM {table}")

    return _wipe


@pytest.fixture
def client():
    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def register(client):
    """Factory that registers a fresh, strong account and returns auth data."""
    counter = {"n": 0}

    def _register(email: str | None = None, password: str = STRONG_PASSWORD, display_name: str = "Test Intern"):
        counter["n"] += 1
        email = email or f"intern{counter['n']}@example.com"
        response = client.post(
            "/api/auth/register",
            json={"email": email, "password": password, "display_name": display_name},
        )
        assert response.status_code == 200, response.text
        data = response.json()
        data["email"] = email
        data["password"] = password
        data["headers"] = {
            "Authorization": f"Bearer {data['token']}",
            "X-SV-Key": data["master_key"],
        }
        return data

    return _register


@pytest.fixture
def auth(register):
    return register()


@pytest.fixture
def add_item(client):
    """Factory that creates a vault item through the REST API."""

    def _add(account, **fields):
        payload = {
            "category": "login",
            "title": "GitHub",
            "username": "octocat",
            "email": "",
            "password": "Qz7#kLmW2!pXe9Rt",
            "url": "",
            "notes": "",
            "totp_secret": "",
            "tags": [],
            "favorite": False,
        }
        payload.update(fields)
        response = client.post("/api/vault/items", json=payload, headers=account["headers"])
        assert response.status_code == 200, response.text
        return response.json()["item"]

    return _add

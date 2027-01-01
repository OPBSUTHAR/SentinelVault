"""Breach monitoring, health dashboard and vault service tests (offline via fake HIBP)."""
from __future__ import annotations

from app import db
from app.config import settings
from app.services import breach, health, vault as vault_service

USER = "user_unit"
KEY = b"\x11" * 32


def test_password_breach_check_uses_k_anonymity(fake_hibp):
    result = breach.check_password("password123")
    assert result == {
        "breached": True,
        "count": 12345,
        "available": True,
        "source": "hibp-k-anonymity",
    }
    # Only the 5-character SHA-1 prefix may ever leave the server.
    call = fake_hibp["pwned"][-1]
    assert call["url"].endswith("/range/CBFDA")  # SHA-1("password123")[:5]
    assert "password123" not in call["url"]
    assert call["headers"].get("Add-Padding") == "true"

    clean = breach.check_password("Qz7#kLmW2!pXe9Rt")
    assert clean["breached"] is False
    assert clean["count"] == 0
    assert clean["available"] is True


def test_password_breach_check_degrades_gracefully_when_offline(monkeypatch):
    from app.services import breach as breach_module

    def boom(*args, **kwargs):
        raise ConnectionError("network down")

    monkeypatch.setattr(breach_module.httpx, "get", boom)
    result = breach_module.check_password("password123")
    assert result["available"] is False
    assert result["breached"] is False
    assert result["count"] == 0
    assert "unavailable" in result["error"].lower()


def test_email_check_uses_reference_catalog_without_api_key(fake_hibp):
    result = breach.check_email("someone@example.com")
    assert result["available"] is False
    assert result["source"] == "reference_catalog"
    assert len(result["breaches"]) == 8
    assert fake_hibp["email"] == []  # no network call without a key

    original = settings.HIBP_API_KEY
    settings.HIBP_API_KEY = "test-key"
    try:
        live = breach.check_email("someone@example.com")
        assert live["available"] is True
        assert live["source"] == "hibp"
        assert live["breaches"][0]["name"] == "ExampleBreach"
        assert live["breaches"][0]["severity"] == "high"
        assert fake_hibp["email"][-1]["headers"].get("hibp-api-key") == "test-key"
    finally:
        settings.HIBP_API_KEY = original


def test_breach_impact_assessment_maps_affected_accounts():
    items = [
        {"id": "i1", "title": "LinkedIn", "username": "victim@example.com", "email": "victim@example.com"},
        {"id": "i2", "title": "GitHub", "username": "victim", "email": "victim@example.com"},
        {"id": "i3", "title": "Other", "username": "someone", "email": "other@example.com"},
    ]
    breaches = [
        {"name": "A", "severity": "medium", "data_classes": ["Email addresses"]},
        {"name": "B", "severity": "critical", "data_classes": ["Email addresses", "Passwords"]},
    ]
    impact = breach.assess_impact("victim@example.com", breaches, items)
    assert impact["breach_count"] == 2
    assert impact["max_severity"] == "critical"
    assert impact["password_exposed"] is True
    assert {a["item_id"] for a in impact["affected_accounts"]} == {"i1", "i2"}
    assert any("affected account" in r for r in impact["recommendations"])
    assert any("phishing" in r for r in impact["recommendations"])

    none = breach.assess_impact("clean@example.com", [], items)
    assert none["max_severity"] == "none"
    assert none["password_exposed"] is False
    assert none["affected_accounts"] == []
    assert any("No breaches" in r for r in none["recommendations"])


def test_vault_encrypts_items_and_hides_passwords_in_listings():
    created = vault_service.create_item(USER, KEY, {
        "title": "GitHub", "category": "login", "username": "octocat",
        "email": "octo@example.com", "password": "Qz7#kLmW2!pXe9Rt",
        "url": "https://github.com", "notes": "work", "tags": ["dev"],
    })
    assert created["password"] == "Qz7#kLmW2!pXe9Rt"
    assert created["strength_score"] >= 80

    row = db.query_one("SELECT ciphertext FROM vault_items WHERE id = ?", (created["id"],))
    assert "Qz7#kLmW2!pXe9Rt" not in row["ciphertext"]
    assert "GitHub" not in row["ciphertext"]

    listed = vault_service.list_items(USER, KEY)
    assert listed[0]["password"] is None
    assert listed[0]["has_password"] is True
    assert listed[0]["title"] == "GitHub"

    fetched = vault_service.get_item(USER, KEY, created["id"])
    assert fetched["password"] == "Qz7#kLmW2!pXe9Rt"

    # A different master key cannot decrypt the item.
    try:
        vault_service.get_item(USER, b"\x22" * 32, created["id"])
        raise AssertionError("decryption with the wrong key should fail")
    except Exception:
        pass


def test_update_keeps_password_when_blank_and_resets_breach_on_change():
    item = vault_service.create_item(USER, KEY, {
        "title": "Bank", "username": "me", "password": "password123",
    })
    db.execute("UPDATE vault_items SET breached_count = 12345 WHERE id = ?", (item["id"],))

    renamed = vault_service.update_item(USER, KEY, item["id"], {"title": "Bank 2", "username": "me"})
    assert renamed["password"] == "password123"
    assert renamed["breached_count"] == 12345  # password unchanged -> breach flag kept

    changed = vault_service.update_item(USER, KEY, item["id"], {"title": "Bank 2", "username": "me", "password": "Qz7#kLmW2!pXe9Rt"})
    assert changed["password"] == "Qz7#kLmW2!pXe9Rt"
    assert changed["breached_count"] is None
    assert changed["strength_score"] >= 80


def test_auto_rotation_replaces_passwords_and_logs_event():
    item = vault_service.create_item(USER, KEY, {"title": "Old", "username": "me", "password": "password123"})
    result = vault_service.rotate_items(USER, KEY, [item["id"]], "paranoid")
    assert result["count"] == 1
    assert result["policy"] == "paranoid"
    rotated = result["rotated"][0]
    assert rotated["id"] == item["id"]
    assert rotated["title"] == "Old"
    assert rotated["old_score"] <= 10
    assert rotated["new_score"] >= 80
    assert len(rotated["new_password"]) == 24
    assert rotated["new_password"] != "password123"
    stored = vault_service.get_item(USER, KEY, item["id"])
    assert stored["password"] == rotated["new_password"]
    events = db.query("SELECT * FROM rotation_events WHERE user_id = ?", (USER,))
    assert len(events) == 1

    missing = vault_service.rotate_items(USER, KEY, ["item_missing"], "strong")
    assert missing["count"] == 0


def test_health_dashboard_detects_reuse_weakness_breaches_and_staleness():
    strong = "Qz7#kLmW2!pXe9Rt"
    ids = {}
    for title, password in [
        ("A", strong), ("B", strong), ("C", "password123"),
        ("D", "qwerty123"), ("E", "qwerty123"), ("F", "V!0let-GaRden-77#Orbit"),
    ]:
        ids[title] = vault_service.create_item(USER, KEY, {"title": title, "username": "me", "password": password})["id"]

    db.execute("UPDATE vault_items SET breached_count = 12345 WHERE id = ?", (ids["C"],))
    db.execute(
        "UPDATE vault_items SET password_updated_at = ?, updated_at = ? WHERE id = ?",
        ("2020-01-01T00:00:00+00:00", "2020-01-01T00:00:00+00:00", ids["F"]),
    )

    report = health.compute(USER, KEY)
    assert report["total"] == 6
    assert report["reused_count"] == 4          # A, B and D, E
    assert report["weak_count"] == 3            # C, D, E
    assert report["breached_count"] == 1        # C
    assert report["stale_count"] == 1           # F
    assert report["overall_score"] < report["avg_strength"]
    assert report["grade"] in {"A", "B", "C", "D", "F"}
    assert sum(report["distribution"].values()) == 6
    assert report["overall_score"] <= 100

    by_title = {item["title"]: item for item in report["items"]}
    assert by_title["A"]["reused"] is True
    assert "Reused across multiple accounts" in by_title["A"]["issues"]
    assert any("Found in a data breach (12,345 occurrences) — change it now" in issue for issue in by_title["C"]["issues"])
    assert by_title["F"]["age_days"] > 365
    assert any("Not changed in" in issue for issue in by_title["F"]["issues"])

    # "Change now" = breached or reused with a weak score.
    assert {entry["title"] for entry in report["change_now"]} == {"C", "D", "E"}
    assert any("3 account(s) need changing now" in action for action in report["top_actions"])

    empty = health.compute("user_with_no_items", KEY)
    assert empty["total"] == 0
    assert empty["overall_score"] == 0
    assert empty["top_actions"] == ["Vault looks healthy — keep it up!"]

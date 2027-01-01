"""End-to-end REST API tests covering the SentinelVault user flow and edge cases."""
from __future__ import annotations

from conftest import (
    ANOTHER_STRONG_PASSWORD,
    ROTATED_STRONG_PASSWORD,
    STRONG_PASSWORD,
)


def _recovery_key_shape(key: str) -> None:
    groups = key.split("-")
    assert len(groups) == 7
    assert all(len(g) == 8 for g in groups[:-1])
    assert len(groups[-1]) == 4


def _payload(**overrides):
    payload = {
        "category": "login",
        "title": "GitHub",
        "username": "octocat",
        "email": "octo@example.com",
        "password": "Qz7#kLmW2!pXe9Rt",
        "url": "https://github.com",
        "notes": "work account",
        "totp_secret": "",
        "tags": ["dev"],
        "favorite": True,
    }
    payload.update(overrides)
    return payload


def test_ping_and_registration_validation(client):
    assert client.get("/api/ping").json()["status"] == "ok"
    assert client.get("/api/health").status_code == 404  # no undocumented route

    short = client.post("/api/auth/register", json={"email": "a@b.com", "password": "short"})
    assert short.status_code == 400
    assert "at least 10" in short.json()["detail"]

    weak = client.post("/api/auth/register", json={"email": "a@b.com", "password": "password123"})
    assert weak.status_code == 400
    assert "too weak" in weak.json()["detail"]

    bad_email = client.post("/api/auth/register", json={"email": "not-an-email", "password": STRONG_PASSWORD})
    assert bad_email.status_code == 400

    ok = client.post("/api/auth/register", json={
        "email": "intern@example.com", "password": STRONG_PASSWORD, "display_name": "Om Prakash Suthar",
    })
    assert ok.status_code == 200, ok.text
    data = ok.json()
    _recovery_key_shape(data["recovery_key"])
    assert data["token"] and data["master_key"]
    assert data["user"]["email"] == "intern@example.com"
    assert data["user"]["display_name"] == "Om Prakash Suthar"
    assert data["user"]["has_recovery"] is True
    assert "recovery key" in data["recovery_note"].lower()
    assert data["user_seed"]["email"] == "intern@example.com"
    assert data["user_seed"]["kdf_salt"] and data["user_seed"]["verifier"]
    assert "recovery_wrapped_key" in data["user_seed"]

    duplicate = client.post("/api/auth/register", json={"email": "INTERN@example.com", "password": STRONG_PASSWORD})
    assert duplicate.status_code == 409


def test_login_unlock_lock_and_me(client, register):
    acct = register()

    wrong = client.post("/api/auth/login", json={"email": acct["email"], "password": "WrongPassword!2026"})
    assert wrong.status_code == 401
    assert wrong.json()["detail"] == "Invalid email or password"

    unknown = client.post("/api/auth/login", json={"email": "ghost@example.com", "password": STRONG_PASSWORD})
    assert unknown.status_code == 409
    assert unknown.json()["detail"] == "account_not_synced"

    good = client.post("/api/auth/login", json={"email": acct["email"].upper(), "password": STRONG_PASSWORD})
    assert good.status_code == 200
    login_data = good.json()
    assert login_data["master_key"] == acct["master_key"]
    assert login_data["user"]["email"] == acct["email"]
    assert login_data["user_seed"]["email"] == acct["email"]

    me = client.get("/api/auth/me", headers=acct["headers"])
    assert me.status_code == 200 and me.json()["unlocked"] is True
    jwt_only = {"Authorization": acct["headers"]["Authorization"]}
    assert client.get("/api/auth/me", headers=jwt_only).json()["unlocked"] is False

    unlock_wrong = client.post("/api/auth/unlock", json={"password": "WrongPassword!2026"}, headers=jwt_only)
    assert unlock_wrong.status_code == 401
    unlock_ok = client.post("/api/auth/unlock", json={"password": STRONG_PASSWORD}, headers=jwt_only)
    assert unlock_ok.status_code == 200
    assert unlock_ok.json()["ok"] is True
    assert unlock_ok.json()["master_key"] == acct["master_key"]

    lock = client.post("/api/auth/lock", headers=acct["headers"])
    assert lock.json() == {"ok": True, "locked": True}

    assert client.get("/api/vault/items").status_code == 401
    locked = client.get("/api/vault/items", headers=jwt_only)
    assert locked.status_code == 401
    assert "locked" in locked.json()["detail"].lower()
    bad_key = client.get("/api/vault/items", headers={**jwt_only, "X-SV-Key": "not-base64!!"})
    assert bad_key.status_code == 401


def test_vault_crud_single_and_bulk_rotation(client, auth):
    missing_title = client.post("/api/vault/items", json={"title": "   "}, headers=auth["headers"])
    assert missing_title.status_code == 400

    created = client.post("/api/vault/items", json=_payload(), headers=auth["headers"])
    assert created.status_code == 200, created.text
    item = created.json()["item"]
    assert item["id"].startswith("item_")
    assert item["title"] == "GitHub"
    assert item["password"] == "Qz7#kLmW2!pXe9Rt"
    assert item["tags"] == ["dev"]
    assert item["favorite"] is True
    assert item["strength_score"] >= 80

    listed = client.get("/api/vault/items", headers=auth["headers"]).json()["items"]
    assert len(listed) == 1
    assert listed[0]["password"] is None
    assert listed[0]["has_password"] is True

    detail = client.get(f"/api/vault/items/{item['id']}", headers=auth["headers"])
    assert detail.status_code == 200
    assert detail.json()["item"]["password"] == "Qz7#kLmW2!pXe9Rt"

    updated = client.put(
        f"/api/vault/items/{item['id']}",
        json=_payload(title="GitHub Updated", password="", favorite=False),
        headers=auth["headers"],
    )
    assert updated.status_code == 200
    updated_item = updated.json()["item"]
    assert updated_item["title"] == "GitHub Updated"
    assert updated_item["password"] == "Qz7#kLmW2!pXe9Rt"  # blank password keeps the old one
    assert updated_item["favorite"] is False

    assert client.get("/api/vault/items/item_missing", headers=auth["headers"]).status_code == 404
    assert client.put("/api/vault/items/item_missing", json=_payload(), headers=auth["headers"]).status_code == 404

    weak_item = client.post(
        "/api/vault/items",
        json=_payload(title="Bank", username="me", password="password123", favorite=False),
        headers=auth["headers"],
    ).json()["item"]

    rotated_one = client.post(
        f"/api/vault/items/{weak_item['id']}/rotate",
        json={"policy": "paranoid"},
        headers=auth["headers"],
    )
    assert rotated_one.status_code == 200
    rotated = rotated_one.json()["rotated"][0]
    assert len(rotated["new_password"]) == 24
    assert rotated["new_score"] >= 80
    assert client.get(f"/api/vault/items/{weak_item['id']}", headers=auth["headers"]).json()["item"]["password"] == rotated["new_password"]

    assert client.post("/api/vault/items/item_missing/rotate", json={"policy": "strong"}, headers=auth["headers"]).status_code == 404
    assert client.post("/api/vault/rotate", json={"item_ids": [], "policy": "strong"}, headers=auth["headers"]).status_code == 400
    bulk_missing = client.post("/api/vault/rotate", json={"item_ids": ["item_missing"], "policy": "strong"}, headers=auth["headers"])
    assert bulk_missing.status_code == 200 and bulk_missing.json()["count"] == 0

    deleted = client.delete(f"/api/vault/items/{item['id']}", headers=auth["headers"])
    assert deleted.status_code == 200 and deleted.json() == {"ok": True}
    assert client.get(f"/api/vault/items/{item['id']}", headers=auth["headers"]).status_code == 404
    assert client.delete(f"/api/vault/items/{item['id']}", headers=auth["headers"]).status_code == 404


def test_tools_generate_strength_phishing_and_totp(client):
    strength_report = client.post("/api/tools/strength", json={"password": "password123"}).json()["report"]
    assert strength_report["score"] <= 10
    assert "common_password" in {p["type"] for p in strength_report["patterns"]}

    strong_report = client.post("/api/tools/strength", json={"password": "Qz7#kLmW2!pXe9Rt"}).json()["report"]
    assert strong_report["score"] >= 80 and strong_report["rating"] == "strong"

    policies = client.get("/api/tools/policies").json()["policies"]
    assert set(policies) == {"basic", "strong", "paranoid", "pin", "passphrase"}

    for policy, length in [("basic", 12), ("strong", 16), ("paranoid", 24), ("pin", 6)]:
        response = client.post("/api/tools/generate", json={"policy": policy})
        assert response.status_code == 200
        data = response.json()
        assert data["policy"] == policy and data["kind"] == "password"
        assert len(data["password"]) == length
        if policy == "pin":
            assert data["password"].isdigit()

    custom = client.post("/api/tools/generate", json={
        "length": 20, "upper": True, "lower": True, "digits": True,
        "symbols": False, "avoid_ambiguous": True,
    }).json()
    assert custom["kind"] == "password" and "policy" not in custom
    assert len(custom["password"]) == 20
    assert custom["password"].isalnum()
    assert not (set(custom["password"]) & set("Il1O0o"))

    phrase = client.post("/api/tools/generate", json={"kind": "passphrase", "words": 5}).json()
    assert phrase["kind"] == "passphrase"
    assert len(phrase["password"].split("-")) == 6  # 5 words + 2-digit number

    phishing = client.post("/api/tools/phishing", json={"url": "http://paypal-login-secure.xyz/verify"}).json()["result"]
    assert phishing["verdict"] in {"malicious", "suspicious"}
    assert phishing["findings"]

    totp = client.post("/api/tools/totp/generate").json()
    assert len(totp["secret"]) == 32
    assert totp["uri"].startswith("otpauth://totp/")
    code_response = client.post("/api/tools/totp/code", json={"secret": totp["secret"]}).json()
    code = code_response["code"]
    assert len(code) == 6 and 1 <= code_response["seconds_left"] <= 30
    assert client.post("/api/tools/totp/verify", json={"secret": totp["secret"], "code": code}).json()["valid"] is True
    wrong = "000000" if code != "000000" else "111111"
    assert client.post("/api/tools/totp/verify", json={"secret": totp["secret"], "code": wrong}).json()["valid"] is False

    qr = client.post("/api/tools/totp/qr", json={"secret": totp["secret"], "account": "intern@example.com"})
    assert qr.status_code == 200
    assert qr.headers["content-type"].startswith("image/png")
    assert qr.headers["x-totp-secret"] == totp["secret"]
    assert qr.content.startswith(b"\x89PNG\r\n\x1a\n")
    assert client.post("/api/tools/totp/code", json={"secret": ""}).status_code == 400


def test_breach_health_and_auto_rotate_user_flow(client, register, add_item):
    """Mirrors the spec's user flow: 3 reused accounts -> breach check -> Auto-rotate all 3."""
    acct = register()
    items = [
        add_item(acct, title=title, username="omprakash", password="password123")
        for title in ("Netflix", "Steam", "Robinhood")
    ]
    ids = [item["id"] for item in items]

    before = client.get("/api/vault/health", headers=acct["headers"]).json()["health"]
    assert before["total"] == 3
    assert before["reused_count"] == 3
    assert before["breached_count"] == 0
    assert before["weak_count"] == 3

    check = client.post("/api/security/check-password", json={"password": "password123"}, headers=acct["headers"])
    assert check.status_code == 200
    result = check.json()["result"]
    assert result["breached"] is True
    assert result["count"] == 12345
    assert result["available"] is True
    assert result["source"] == "hibp-k-anonymity"

    health = client.get("/api/vault/health", headers=acct["headers"]).json()["health"]
    assert health["total"] == 3
    assert health["breached_count"] == 3
    assert health["reused_count"] == 3
    assert len(health["change_now"]) == 3
    for entry in health["change_now"]:
        assert any("Found in a data breach (12,345 occurrences) — change it now" in issue for issue in entry["issues"])
    all_issues = [issue for item in health["items"] for issue in item["issues"]]
    assert "Reused across multiple accounts" in all_issues
    assert "Weak password" in all_issues

    dash_before = client.get("/api/dashboard", headers=acct["headers"]).json()
    assert dash_before["unlocked"] is True
    assert dash_before["items"] == 3
    assert len(dash_before["change_now"]) == 3
    assert dash_before["health"]["breached_count"] == 3

    rotate = client.post("/api/vault/rotate", json={"item_ids": ids, "policy": "strong"}, headers=acct["headers"])
    assert rotate.status_code == 200
    rotated = rotate.json()
    assert rotated["count"] == 3
    assert rotated["policy"] == "strong"
    new_passwords = [entry["new_password"] for entry in rotated["rotated"]]
    assert len(set(new_passwords)) == 3
    assert all(len(password) == 16 for password in new_passwords)
    assert "password123" not in new_passwords

    for entry in rotated["rotated"]:
        detail = client.get(f"/api/vault/items/{entry['id']}", headers=acct["headers"]).json()["item"]
        assert detail["password"] == entry["new_password"]
        assert detail["strength_score"] >= 80
        assert detail["breached_count"] is None

    after = client.get("/api/vault/health", headers=acct["headers"]).json()["health"]
    assert after["breached_count"] == 0
    assert after["reused_count"] == 0
    assert after["weak_count"] == 0
    assert after["change_now"] == []
    assert after["overall_score"] > health["overall_score"]
    assert client.get("/api/dashboard", headers=acct["headers"]).json()["change_now"] == []

    dashboard_locked = client.get(
        "/api/dashboard",
        headers={"Authorization": acct["headers"]["Authorization"]},
    ).json()
    assert dashboard_locked["unlocked"] is False
    assert dashboard_locked["items"] == 0
    assert dashboard_locked["health"] is None


def test_demo_seed_and_rotate_all_flagged_accounts(client, register):
    acct = register()
    seeded = client.post("/api/vault/seed-demo", headers=acct["headers"])
    assert seeded.status_code == 200
    assert seeded.json()["created"] == 14
    again = client.post("/api/vault/seed-demo", headers=acct["headers"])
    assert again.status_code == 200 and again.json()["created"] == 0

    health = client.get("/api/vault/health", headers=acct["headers"]).json()["health"]
    assert health["total"] == 14
    assert health["breached_count"] == 5
    expected_change_now = {"Netflix", "Steam", "SBI Bank", "Paytm", "Robinhood"}
    assert {entry["title"] for entry in health["change_now"]} == expected_change_now
    assert health["reused_count"] == 2  # Amazon + HDFC share a strong password

    ids = [entry["id"] for entry in health["change_now"]]
    rotate = client.post("/api/vault/rotate", json={"item_ids": ids, "policy": "strong"}, headers=acct["headers"])
    assert rotate.status_code == 200 and rotate.json()["count"] == 5

    after = client.get("/api/vault/health", headers=acct["headers"]).json()["health"]
    assert after["total"] == 14
    assert after["breached_count"] == 0
    assert after["change_now"] == []
    assert after["reused_count"] == 2
    assert after["overall_score"] > health["overall_score"]


def test_shares_endpoints(client, auth, add_item):
    item = add_item(auth, title="GitHub", username="octocat")
    created = client.post("/api/shares", json={
        "item_id": item["id"], "label": "For friend", "expires_in_hours": 24,
        "max_views": 1, "include_password": True,
    }, headers=auth["headers"])
    assert created.status_code == 200
    share = created.json()["share"]
    assert share["url"].endswith(f"/share/{share['token']}")
    assert share["max_views"] == 1 and share["label"] == "For friend"

    view = client.get(f"/api/shares/view/{share['token']}")
    assert view.status_code == 200
    body = view.json()
    assert body["ok"] is True
    assert body["item"]["password"] == item["password"]
    assert body["item"]["username"] == "octocat"
    assert body["remaining_views"] == 0
    assert body["label"] == "For friend"

    second_view = client.get(f"/api/shares/view/{share['token']}")
    assert second_view.status_code == 410
    assert "view limit" in second_view.json()["detail"].lower()

    listing = client.get("/api/shares", headers=auth["headers"]).json()["shares"]
    assert len(listing) == 1
    assert listing[0]["active"] is False and listing[0]["views"] == 1

    second_share = client.post("/api/shares", json={"item_id": item["id"], "max_views": 5}, headers=auth["headers"]).json()["share"]
    assert client.delete(f"/api/shares/{second_share['id']}", headers=auth["headers"]).status_code == 200
    revoked = client.get(f"/api/shares/view/{second_share['token']}")
    assert revoked.status_code == 410
    assert "revoked" in revoked.json()["detail"].lower()

    no_pw = client.post("/api/shares", json={
        "item_id": item["id"], "max_views": 3, "include_password": False,
    }, headers=auth["headers"]).json()["share"]
    view_no_pw = client.get(f"/api/shares/view/{no_pw['token']}").json()
    assert view_no_pw["item"]["password"] == ""
    assert view_no_pw["item"]["title"] == "GitHub"

    assert client.post("/api/shares", json={"item_id": "item_missing"}, headers=auth["headers"]).status_code == 404
    assert client.delete("/api/shares/share_missing", headers=auth["headers"]).status_code == 404
    assert client.get("/api/shares/view/bad-token").status_code == 400
    assert client.delete(f"/api/shares/{share['id']}", headers=auth["headers"]).status_code == 200


def test_emergency_endpoints_release_bundle_and_deny(client, auth, add_item):
    item = add_item(auth, title="GitHub", username="octocat")
    bad_contact = client.post("/api/emergency/contacts", json={"name": "", "email": "bad"}, headers=auth["headers"])
    assert bad_contact.status_code == 400
    contact = client.post("/api/emergency/contacts", json={
        "name": "Priya", "email": "priya@example.com", "phone": "999", "relationship": "sister",
    }, headers=auth["headers"]).json()["contact"]
    contacts = client.get("/api/emergency/contacts", headers=auth["headers"]).json()["contacts"]
    assert len(contacts) == 1 and contacts[0]["email"] == "priya@example.com"

    request = client.post("/api/emergency/request", json={
        "email": "priya@example.com", "message": "Need access",
    }).json()
    assert request["ok"] is True
    assert request["token"].startswith(request["request_id"] + ".")

    pending = client.get(f"/api/emergency/check/{request['token']}").json()
    assert pending["status"] == "pending" and "bundle" not in pending

    requests = client.get("/api/emergency/requests", headers=auth["headers"]).json()["requests"]
    assert len(requests) == 1
    assert requests[0]["status"] == "pending"
    assert requests[0]["contact_name"] == "Priya"

    jwt_only = {"Authorization": auth["headers"]["Authorization"]}
    locked = client.post(
        f"/api/emergency/requests/{request['request_id']}/decide",
        json={"approve": True},
        headers=jwt_only,
    )
    assert locked.status_code == 401
    assert "unlocked" in locked.json()["detail"].lower()

    approved = client.post(
        f"/api/emergency/requests/{request['request_id']}/decide",
        json={"approve": True},
        headers=auth["headers"],
    )
    assert approved.status_code == 200
    approved_body = approved.json()
    assert approved_body["status"] == "approved"
    assert approved_body["items_included"] == 1
    # The owner UI shows this preview modal after approving.
    assert isinstance(approved_body["bundle"], list)
    assert approved_body["bundle"][0]["password"] == item["password"]

    released = client.get(f"/api/emergency/check/{request['token']}").json()
    assert released["status"] == "approved"
    assert len(released["bundle"]) == 1
    assert released["bundle"][0]["title"] == "GitHub"
    assert released["bundle"][0]["password"] == item["password"]

    again = client.post(
        f"/api/emergency/requests/{request['request_id']}/decide",
        json={"approve": True},
        headers=auth["headers"],
    )
    assert again.status_code == 409

    second = client.post("/api/emergency/request", json={"email": "priya@example.com"}).json()
    denied = client.post(
        f"/api/emergency/requests/{second['request_id']}/decide",
        json={"approve": False},
        headers=jwt_only,
    )
    assert denied.status_code == 200 and denied.json()["status"] == "denied"
    checked_denied = client.get(f"/api/emergency/check/{second['token']}").json()
    assert checked_denied["status"] == "denied" and "bundle" not in checked_denied

    assert client.post("/api/emergency/request", json={"email": "nobody@example.com"}).status_code == 404
    assert client.get("/api/emergency/check/bad-token").status_code == 400
    assert client.delete(f"/api/emergency/contacts/{contact['id']}", headers=auth["headers"]).status_code == 200
    assert client.delete(f"/api/emergency/contacts/{contact['id']}", headers=auth["headers"]).status_code == 404


def test_security_alerts_events_and_summary(client, register):
    acct = register()
    for _ in range(5):
        response = client.post("/api/auth/login", json={"email": acct["email"], "password": "WrongPassword!2026"})
        assert response.status_code == 401

    alerts_response = client.get("/api/security/alerts", headers=acct["headers"])
    assert alerts_response.status_code == 200
    alerts_data = alerts_response.json()
    alerts = {alert["kind"]: alert for alert in alerts_data["alerts"]}
    assert "brute_force" in alerts
    assert alerts["brute_force"]["severity"] == "critical"
    assert alerts["brute_force"]["read"] is False
    unread = alerts_data["unread"]
    assert unread >= 1

    good = client.post("/api/auth/login", json={"email": acct["email"], "password": STRONG_PASSWORD})
    assert good.status_code == 200
    alerts_after = client.get("/api/security/alerts", headers=acct["headers"]).json()
    kinds = {alert["kind"] for alert in alerts_after["alerts"]}
    assert "success_after_fails" in kinds

    events = client.get("/api/security/events?limit=10", headers=acct["headers"]).json()["events"]
    assert any(event["event_type"] == "login_failed" for event in events)
    assert any(event["event_type"] == "login_success" for event in events)

    summary = client.get("/api/security/summary", headers=acct["headers"]).json()
    assert summary["recent_failures"] >= 5
    assert summary["events_tracked"] >= 7  # register + 5 failures + 1 success
    assert summary["unread_alerts"] == alerts_after["unread"]

    marked = client.post(f"/api/security/alerts/{alerts['brute_force']['id']}/read", headers=acct["headers"])
    assert marked.status_code == 200
    assert marked.json()["unread"] == summary["unread_alerts"] - 1
    unread_only = client.get("/api/security/alerts?unread_only=true", headers=acct["headers"]).json()["alerts"]
    assert unread_only and all(alert["read"] is False for alert in unread_only)
    assert client.post("/api/security/alerts/alert_missing/read", headers=acct["headers"]).status_code == 404

    dashboard = client.get("/api/dashboard", headers=acct["headers"]).json()
    assert dashboard["recent_alerts"] and dashboard["recent_events"]
    assert dashboard["unread_alerts"] == marked.json()["unread"]


def test_change_password_and_recovery_reencrypt_the_vault(client, auth, add_item):
    weak_item = add_item(auth, title="Netflix", username="omprakash", password="password123")
    strong_item = add_item(auth, title="GitHub", username="octocat", password="Qz7#kLmW2!pXe9Rt")

    changed = client.post("/api/auth/change-password", json={
        "current_password": STRONG_PASSWORD, "new_password": ANOTHER_STRONG_PASSWORD,
    }, headers=auth["headers"])
    assert changed.status_code == 200, changed.text
    change = changed.json()
    assert change["ok"] is True and change["reencrypted_items"] == 2
    _recovery_key_shape(change["recovery_key"])
    assert change["recovery_key"] != auth["recovery_key"]
    assert change["master_key"] != auth["master_key"]

    assert client.post("/api/auth/login", json={"email": auth["email"], "password": STRONG_PASSWORD}).status_code == 401
    relogin = client.post("/api/auth/login", json={"email": auth["email"], "password": ANOTHER_STRONG_PASSWORD})
    assert relogin.status_code == 200 and relogin.json()["master_key"] == change["master_key"]
    headers2 = {"Authorization": f"Bearer {relogin.json()['token']}", "X-SV-Key": change["master_key"]}
    assert len(client.get("/api/vault/items", headers=headers2).json()["items"]) == 2
    assert client.get(f"/api/vault/items/{weak_item['id']}", headers=headers2).json()["item"]["password"] == "password123"
    assert client.get(f"/api/vault/items/{strong_item['id']}", headers=headers2).json()["item"]["password"] == "Qz7#kLmW2!pXe9Rt"

    old_key = client.post("/api/auth/recovery", json={
        "email": auth["email"], "recovery_key": auth["recovery_key"], "new_password": ROTATED_STRONG_PASSWORD,
    })
    assert old_key.status_code == 400  # recovery key was rotated with the password change

    recovered = client.post("/api/auth/recovery", json={
        "email": auth["email"], "recovery_key": change["recovery_key"], "new_password": ROTATED_STRONG_PASSWORD,
    })
    assert recovered.status_code == 200, recovered.text
    recovery = recovered.json()
    assert recovery["ok"] is True and recovery["reencrypted_items"] == 2
    _recovery_key_shape(recovery["recovery_key"])
    assert recovery["recovery_key"] != change["recovery_key"]
    assert recovery["master_key"] != change["master_key"]

    assert client.post("/api/auth/login", json={"email": auth["email"], "password": ANOTHER_STRONG_PASSWORD}).status_code == 401
    relogin2 = client.post("/api/auth/login", json={"email": auth["email"], "password": ROTATED_STRONG_PASSWORD})
    assert relogin2.status_code == 200 and relogin2.json()["master_key"] == recovery["master_key"]
    headers3 = {"Authorization": f"Bearer {relogin2.json()['token']}", "X-SV-Key": recovery["master_key"]}
    assert client.get(f"/api/vault/items/{weak_item['id']}", headers=headers3).json()["item"]["password"] == "password123"
    assert client.get(f"/api/vault/items/{strong_item['id']}", headers=headers3).json()["item"]["password"] == "Qz7#kLmW2!pXe9Rt"

    unknown_email = client.post("/api/auth/recovery", json={
        "email": "ghost@example.com", "recovery_key": recovery["recovery_key"], "new_password": ANOTHER_STRONG_PASSWORD,
    })
    assert unknown_email.status_code == 409 and unknown_email.json()["detail"] == "account_not_synced"
    wrong_key = client.post("/api/auth/recovery", json={
        "email": auth["email"], "recovery_key": "AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA",
        "new_password": ANOTHER_STRONG_PASSWORD,
    })
    assert wrong_key.status_code == 400


def test_sync_backup_restore_recreates_account_on_fresh_instance(client, register, add_item, wipe_db):
    acct = register()
    item = add_item(acct, title="GitHub", username="octocat", password="Qz7#kLmW2!pXe9Rt")
    backup_response = client.get("/api/sync/backup", headers={"Authorization": acct["headers"]["Authorization"]})
    assert backup_response.status_code == 200
    backup = backup_response.json()
    assert backup["ok"] is True
    bundle = backup["bundle"]
    assert bundle["version"] == 1 and bundle["email"] == acct["email"]
    assert isinstance(bundle["user"]["kdf_salt"], str)
    assert bundle["user"]["verifier"]
    assert any(row["id"] == item["id"] for row in bundle["vault_items"])
    assert {"vault_items", "shares", "emergency_contacts", "emergency_requests"} <= set(bundle)

    # Simulate a brand new serverless instance (empty SQLite file).
    wipe_db()
    gone = client.post("/api/auth/login", json={"email": acct["email"], "password": STRONG_PASSWORD})
    assert gone.status_code == 409
    assert gone.json()["detail"] == "account_not_synced"
    stale_backup = client.get("/api/sync/backup", headers={"Authorization": acct["headers"]["Authorization"]})
    assert stale_backup.status_code == 409
    assert stale_backup.json()["detail"] == "account_not_synced"

    restored = client.post("/api/sync/restore", json=bundle)
    assert restored.status_code == 200, restored.text
    restored_data = restored.json()
    assert restored_data["ok"] is True and restored_data["created"] is True
    assert restored_data["restored"]["vault_items"] == 1

    relogin = client.post("/api/auth/login", json={"email": acct["email"], "password": STRONG_PASSWORD})
    assert relogin.status_code == 200
    assert relogin.json()["master_key"] == acct["master_key"]
    headers = {"Authorization": f"Bearer {relogin.json()['token']}", "X-SV-Key": relogin.json()["master_key"]}
    listed = client.get("/api/vault/items", headers=headers).json()["items"]
    assert [row["id"] for row in listed] == [item["id"]]
    detail = client.get(f"/api/vault/items/{item['id']}", headers=headers).json()["item"]
    assert detail["password"] == "Qz7#kLmW2!pXe9Rt"

    assert client.post("/api/sync/restore", json={"not": "a bundle"}).status_code == 400


def test_sync_restore_keeps_newer_items_and_blocks_foreign_accounts(client, register, add_item):
    acct = register()
    item = add_item(acct, title="GitHub", username="octocat", password="Qz7#kLmW2!pXe9Rt")
    old_bundle = client.get("/api/sync/backup", headers=acct["headers"]).json()["bundle"]

    # Backup first, then rotate the password on the live instance.
    updated = client.put(
        f"/api/vault/items/{item['id']}",
        json=_payload(title="GitHub", username="octocat", password=ROTATED_STRONG_PASSWORD),
        headers=acct["headers"],
    )
    assert updated.status_code == 200
    assert updated.json()["item"]["password"] == ROTATED_STRONG_PASSWORD

    # Without the owner's JWT an existing account is never overwritten.
    anonymous = client.post("/api/sync/restore", json=old_bundle)
    assert anonymous.status_code == 409
    assert "already exists" in anonymous.json()["detail"].lower()

    # Restoring the older backup (authenticated as the owner) must not downgrade newer ciphertext.
    merged = client.post("/api/sync/restore", json=old_bundle, headers={"Authorization": acct["headers"]["Authorization"]})
    assert merged.status_code == 200
    assert merged.json()["restored"]["vault_items"] == 0
    detail = client.get(f"/api/vault/items/{item['id']}", headers=acct["headers"]).json()["item"]
    assert detail["password"] == ROTATED_STRONG_PASSWORD

    # A different signed-in user cannot take over an existing account via restore.
    other = register()
    conflict = client.post(
        "/api/sync/restore",
        json=old_bundle,
        headers={"Authorization": other["headers"]["Authorization"]},
    )
    assert conflict.status_code == 409
    assert "already exists" in conflict.json()["detail"].lower()


def test_vault_custom_fields_and_password_history(client, auth, add_item):
    custom_fields = [
        {"label": "Recovery email", "value": "backup@example.com"},
        {"label": "Branch", "value": "Jaipur"},
    ]
    created = add_item(
        auth,
        title="Snapchat",
        username="omprakash",
        password="OldPassword!2026",
        custom_fields=custom_fields,
    )
    assert created["custom_fields"] == custom_fields
    assert created["password_history"] == []

    listed = client.get("/api/vault/items", headers=auth["headers"]).json()["items"]
    row = next(item for item in listed if item["id"] == created["id"])
    # Secrets and custom values stay out of the list payload — counts only.
    assert row["custom_fields"] is None and row["custom_fields_count"] == 2
    assert row["password"] is None and row["has_password"] is True
    assert row["password_history"] is None and row["password_history_count"] == 0

    detail = client.get(f"/api/vault/items/{created['id']}", headers=auth["headers"]).json()["item"]
    assert detail["custom_fields"] == custom_fields
    assert detail["password"] == "OldPassword!2026"

    # Changing the password records the previous secret and score; client cannot inject history.
    changed = client.put(
        f"/api/vault/items/{created['id']}",
        json=_payload(
            title="Snapchat",
            username="omprakash",
            password=ANOTHER_STRONG_PASSWORD,
            custom_fields=custom_fields,
            password_history=[{"password": "forged", "score": 99}],
        ),
        headers=auth["headers"],
    )
    assert changed.status_code == 200, changed.text
    updated = changed.json()["item"]
    assert updated["password"] == ANOTHER_STRONG_PASSWORD
    assert updated["custom_fields"] == custom_fields
    assert len(updated["password_history"]) == 1
    assert updated["password_history"][0]["password"] == "OldPassword!2026"
    assert isinstance(updated["password_history"][0]["score"], int)
    assert updated["password_history"][0]["changed_at"]

    listed = client.get("/api/vault/items", headers=auth["headers"]).json()["items"]
    row = next(item for item in listed if item["id"] == created["id"])
    assert row["password_history_count"] == 1
    assert row["password_history"] is None

    # Saving with a blank password keeps the current password and history intact.
    blank = client.put(
        f"/api/vault/items/{created['id']}",
        json=_payload(
            title="Snapchat",
            username="omprakash",
            password="",
            custom_fields=custom_fields,
        ),
        headers=auth["headers"],
    )
    assert blank.status_code == 200
    blank_item = blank.json()["item"]
    assert blank_item["password"] == ANOTHER_STRONG_PASSWORD
    assert len(blank_item["password_history"]) == 1

    # History is capped to the 10 most recent previous passwords.
    for index in range(12):
        client.put(
            f"/api/vault/items/{created['id']}",
            json=_payload(
                title="Snapchat",
                username="omprakash",
                password=f"History-Rotation-{index:02d}!Aa",
                custom_fields=custom_fields,
            ),
            headers=auth["headers"],
        )
    capped = client.get(f"/api/vault/items/{created['id']}", headers=auth["headers"]).json()["item"]
    assert len(capped["password_history"]) == 10
    assert capped["password_history"][-1]["password"] == "History-Rotation-10!Aa"


def test_vault_favorite_toggle_endpoint(client, auth, add_item):
    item = add_item(auth, favorite=False)
    assert item["favorite"] is False

    marked = client.post(
        f"/api/vault/items/{item['id']}/favorite",
        json={"favorite": True},
        headers=auth["headers"],
    )
    assert marked.status_code == 200
    assert marked.json() == {"ok": True, "favorite": True}
    assert client.get(f"/api/vault/items/{item['id']}", headers=auth["headers"]).json()["item"]["favorite"] is True

    unmarked = client.post(
        f"/api/vault/items/{item['id']}/favorite",
        json={"favorite": False},
        headers=auth["headers"],
    )
    assert unmarked.status_code == 200
    listed = client.get("/api/vault/items", headers=auth["headers"]).json()["items"]
    assert next(row for row in listed if row["id"] == item["id"])["favorite"] is False

    missing = client.post("/api/vault/items/item_missing/favorite", json={"favorite": True}, headers=auth["headers"])
    assert missing.status_code == 404
    # The favorite action still requires an unlocked vault master key.
    locked = client.post(
        f"/api/vault/items/{item['id']}/favorite",
        json={"favorite": True},
        headers={"Authorization": auth["headers"]["Authorization"]},
    )
    assert locked.status_code == 401

"""Secure sharing and emergency access service tests."""
from __future__ import annotations

from app import db
from app.services import emergency, sharing, vault as vault_service

USER = "user_flow"
KEY = b"\x33" * 32


def _make_item(title="GitHub", password="Qz7#kLmW2!pXe9Rt", username="octocat"):
    return vault_service.create_item(USER, KEY, {
        "title": title,
        "username": username,
        "email": "octo@example.com",
        "password": password,
        "url": "https://github.com",
        "notes": "work account",
    })


def test_share_token_is_required_to_decrypt_and_is_view_limited():
    item = _make_item()
    share = sharing.create_share(USER, KEY, item["id"], label="For friend", expires_in_hours=24, max_views=2)
    assert share["id"].startswith("share_")
    assert share["token"].startswith(share["id"] + ".")
    assert share["url"] == f"http://localhost:5176/share/{share['token']}"
    assert share["max_views"] == 2

    first = sharing.view_share(share["token"], "203.0.113.5", "TestBrowser")
    assert first["ok"] is True
    assert first["label"] == "For friend"
    assert first["item"]["password"] == "Qz7#kLmW2!pXe9Rt"
    assert first["item"]["username"] == "octocat"
    assert first["remaining_views"] == 1

    second = sharing.view_share(share["token"])
    assert second["ok"] is True
    assert second["remaining_views"] == 0

    third = sharing.view_share(share["token"])
    assert third["ok"] is False
    assert third["status"] == 410
    assert "view limit" in third["error"].lower()

    listing = sharing.list_shares(USER)
    assert len(listing) == 1
    assert listing[0]["views"] == 2
    assert listing[0]["active"] is False
    assert db.query("SELECT * FROM share_views WHERE share_id = ?", (share["id"],))[0]["ip"] == "203.0.113.5"
    assert len(db.query("SELECT * FROM share_views WHERE share_id = ?", (share["id"],))) == 2


def test_share_rejects_tampered_tokens_and_revocation():
    item = _make_item()
    share = sharing.create_share(USER, KEY, item["id"], max_views=5)

    wrong_secret = sharing.view_share(f"{share['id']}.not-the-secret")
    assert wrong_secret["ok"] is False
    assert wrong_secret["status"] == 403

    missing = sharing.view_share("share_doesnotexist.whatever")
    assert missing["ok"] is False
    assert missing["status"] == 404

    malformed = sharing.view_share("not-a-token")
    assert malformed["ok"] is False
    assert malformed["status"] == 400

    assert sharing.revoke_share("someone_else", share["id"]) is False
    assert sharing.revoke_share(USER, share["id"]) is True
    revoked = sharing.view_share(share["token"])
    assert revoked["ok"] is False
    assert revoked["status"] == 410
    assert "revoked" in revoked["error"].lower()
    assert sharing.list_shares(USER)[0]["revoked"] is True


def test_expired_share_is_rejected_and_password_can_be_omitted():
    item = _make_item()
    share = sharing.create_share(USER, KEY, item["id"], expires_in_hours=1, max_views=5)
    db.execute("UPDATE shares SET expires_at = ? WHERE id = ?", ("2000-01-01T00:00:00+00:00", share["id"]))
    expired = sharing.view_share(share["token"])
    assert expired["ok"] is False
    assert expired["status"] == 410
    assert "expired" in expired["error"].lower()

    no_password = sharing.create_share(USER, KEY, item["id"], max_views=3, include_password=False)
    viewed = sharing.view_share(no_password["token"])
    assert viewed["ok"] is True
    assert viewed["item"]["password"] == ""
    assert viewed["item"]["title"] == "GitHub"

    assert sharing.create_share(USER, KEY, "item_missing") is None


def test_emergency_request_requires_approved_owner_with_unlocked_vault():
    item = _make_item()
    contact = emergency.add_contact(USER, "Priya", "Priya@Example.com", "9999999999", "sister")
    assert contact["email"] == "priya@example.com"
    assert len(emergency.list_contacts(USER)) == 1

    assert emergency.create_request("nobody@example.com")["status"] == 404
    request = emergency.create_request("priya@example.com", "Please help")
    assert request["ok"] is True
    assert request["request_id"].startswith("emreq_")
    assert request["token"].startswith(request["request_id"] + ".")
    token = request["token"]
    request_id = request["request_id"]

    pending = emergency.check_request(token)
    assert pending["ok"] is True
    assert pending["status"] == "pending"
    assert "bundle" not in pending
    assert emergency.check_request(f"{request_id}.wrong-secret")["ok"] is False
    assert emergency.check_request("garbage")["status"] == 400

    # Approving with a locked vault (no master key) must be refused.
    locked = emergency.decide_request(USER, request_id, True, None)
    assert locked["ok"] is False
    assert locked["status"] == 401
    assert emergency.check_request(token)["status"] == "pending"

    other_user = emergency.decide_request("someone_else", request_id, True, KEY)
    assert other_user["ok"] is False and other_user["status"] == 404

    approved = emergency.decide_request(USER, request_id, True, KEY)
    assert approved["ok"] is True
    assert approved["status"] == "approved"
    assert approved["items_included"] == 1
    # The owner's response includes a preview of the released snapshot.
    assert approved["bundle"][0]["title"] == "GitHub"
    assert approved["bundle"][0]["password"] == "Qz7#kLmW2!pXe9Rt"

    again = emergency.decide_request(USER, request_id, True, KEY)
    assert again["ok"] is False and again["status"] == 409

    released = emergency.check_request(token)
    assert released["status"] == "approved"
    assert len(released["bundle"]) == 1
    assert released["bundle"][0]["password"] == "Qz7#kLmW2!pXe9Rt"
    assert released["bundle"][0]["email"] == "octo@example.com"

    requests = emergency.list_requests(USER)
    assert len(requests) == 1
    assert requests[0]["status"] == "approved"
    assert requests[0]["contact_email"] == "priya@example.com"
    assert requests[0]["contact_name"] == "Priya"


def test_emergency_request_can_be_denied_and_contacts_removed():
    emergency.add_contact(USER, "Lawyer", "lawyer@example.com")
    request = emergency.create_request("lawyer@example.com")
    denied = emergency.decide_request(USER, request["request_id"], False, None)
    assert denied["ok"] is True
    assert denied["status"] == "denied"
    checked = emergency.check_request(request["token"])
    assert checked["status"] == "denied"
    assert "bundle" not in checked

    again = emergency.decide_request(USER, request["request_id"], True, KEY)
    assert again["ok"] is False and again["status"] == 409

    assert emergency.decide_request(USER, "emreq_missing", True, KEY)["status"] == 404
    contact = emergency.list_contacts(USER)[0]
    assert emergency.remove_contact("someone_else", contact["id"]) is False
    assert emergency.remove_contact(USER, contact["id"]) is True
    assert emergency.list_contacts(USER) == []
    assert emergency.create_request("lawyer@example.com")["status"] == 404

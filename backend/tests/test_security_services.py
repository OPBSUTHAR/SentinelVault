"""Login anomaly detection and phishing URL heuristic tests."""
from __future__ import annotations

from datetime import datetime

from app.services import anomaly, phishing


def test_first_login_is_the_baseline_and_repeat_logins_are_quiet():
    assert anomaly.record_login("user_anom", True, "192.168.1.20", "BrowserA")["alerts_created"] == 0
    assert anomaly.record_login("user_anom", True, "192.168.1.20", "BrowserA")["alerts_created"] == 0
    assert anomaly.list_alerts("user_anom") == []
    events = anomaly.list_events("user_anom")
    assert len(events) == 2
    assert all(e["event_type"] == "login_success" for e in events)


def test_new_device_and_new_network_raise_alerts():
    anomaly.record_login("user_anom", True, "192.168.1.20", "BrowserA")
    result = anomaly.record_login("user_anom", True, "192.168.1.20", "BrowserB")
    assert result["alerts_created"] == 1
    result = anomaly.record_login("user_anom", True, "10.20.30.40", "BrowserB")
    assert result["alerts_created"] == 1
    kinds = {a["kind"]: a for a in anomaly.list_alerts("user_anom")}
    assert set(kinds) == {"new_device", "new_location"}
    assert kinds["new_device"]["severity"] == "warning"
    assert kinds["new_location"]["severity"] == "warning"


def test_repeated_failures_trigger_brute_force_and_success_after_failures():
    results = []
    for _ in range(5):
        results.append(anomaly.record_login("user_brute", False, "203.0.113.9", "BrowserA"))
    # The 5th failure pushes the 10-minute failure count to 5 -> critical alert.
    assert [r["alerts_created"] for r in results] == [0, 0, 0, 0, 1]
    alerts = {a["kind"]: a for a in anomaly.list_alerts("user_brute")}
    assert "brute_force" in alerts
    assert alerts["brute_force"]["severity"] == "critical"
    assert "5 failed attempts" in alerts["brute_force"]["message"]

    success = anomaly.record_login("user_brute", True, "203.0.113.9", "BrowserA")
    assert success["alerts_created"] >= 1
    kinds = [a["kind"] for a in anomaly.list_alerts("user_brute")]
    assert "success_after_fails" in kinds

    unread_before = anomaly.unread_count("user_brute")
    target = anomaly.list_alerts("user_brute", unread_only=True)[0]
    assert anomaly.mark_alert_read("user_brute", target["id"]) is True
    assert anomaly.unread_count("user_brute") == unread_before - 1
    assert len(anomaly.list_alerts("user_brute", unread_only=True)) == unread_before - 1
    assert anomaly.mark_alert_read("user_brute", "alert_missing") is False


def test_unusual_sign_in_hour_is_detected(monkeypatch):
    class FixedDateTime(datetime):
        fixed_hour = 12

        @classmethod
        def now(cls, tz=None):
            return cls(2026, 1, 1, cls.fixed_hour, 0, 0, tzinfo=tz)

    monkeypatch.setattr(anomaly, "datetime", FixedDateTime)
    for _ in range(6):
        anomaly.record_login("user_hours", True, "198.51.100.7", "BrowserA")
    assert anomaly.list_alerts("user_hours") == []

    FixedDateTime.fixed_hour = 2
    result = anomaly.record_login("user_hours", True, "198.51.100.7", "BrowserA")
    assert result["alerts_created"] == 1
    alerts = anomaly.list_alerts("user_hours")
    assert alerts[0]["kind"] == "unusual_time"
    assert alerts[0]["severity"] == "low"


def test_phishing_analyzer_marks_obvious_imitations_as_malicious():
    result = phishing.analyze_url("http://paypal-login-secure.xyz/verify?id=1")
    assert result["valid"] is True
    assert result["verdict"] == "malicious"
    assert result["score"] >= 60
    ids = {f["id"] for f in result["findings"]}
    assert {"brand_mismatch", "suspicious_tld", "many_hyphens", "no_https", "lure_words"} <= ids


def test_phishing_analyzer_official_domain_is_safe():
    result = phishing.analyze_url("https://www.paypal.com/signin")
    assert result["valid"] is True
    assert result["verdict"] == "safe" or result["verdict"] == "likely_safe"
    assert result["score"] < 30
    assert all(f["id"] != "brand_mismatch" for f in result["findings"])


def test_phishing_analyzer_detects_ip_punycode_shorteners_and_redirects():
    ip = phishing.analyze_url("http://192.168.10.5/login")
    assert any(f["id"] == "ip_host" and f["severity"] == "critical" for f in ip["findings"])
    assert ip["verdict"] in {"suspicious", "malicious"}

    puny = phishing.analyze_url("https://xn--pypal-4ve.com/account")
    assert any(f["id"] == "punycode" for f in puny["findings"])

    short = phishing.analyze_url("https://bit.ly/abc123")
    assert any(f["id"] == "shortener" for f in short["findings"])

    redirect = phishing.analyze_url("https://example.com/go?url=https://evil.example/login")
    assert any(f["id"] == "redirect_param" for f in redirect["findings"])

    download = phishing.analyze_url("https://files.example.com/setup.exe")
    assert any(f["id"] == "download" for f in download["findings"])


def test_phishing_analyzer_handles_invalid_and_schemeless_input():
    empty = phishing.analyze_url("   ")
    assert empty["valid"] is False
    assert empty["verdict"] == "invalid"
    assert empty["findings"] == []

    schemeless = phishing.analyze_url("example.com")
    assert schemeless["valid"] is True
    assert schemeless["url"] == "example.com"
    # Scored as http (no HTTPS) because the scheme was missing.
    assert any(f["id"] == "no_https" for f in schemeless["findings"])


def test_phishing_score_is_capped_at_100():
    result = phishing.analyze_url("http://paypal@login-verify-account-1234.sbi-secure.tk/verify/update.php?url=http://x")
    assert result["score"] <= 100
    assert result["verdict"] == "malicious"

"""Password generator and strength/pattern analyzer tests."""
from __future__ import annotations

import re

from app.services import generator, strength


def test_policies_cover_required_categories():
    assert set(generator.POLICIES) == {"basic", "strong", "paranoid", "pin", "passphrase"}
    assert generator.POLICIES["basic"]["length"] == 12
    assert generator.POLICIES["strong"]["length"] == 16
    assert generator.POLICIES["paranoid"]["length"] == 24
    assert generator.POLICIES["pin"]["length"] == 6
    assert generator.POLICIES["pin"]["digits"] and not generator.POLICIES["pin"]["upper"]
    assert generator.POLICIES["passphrase"]["words"] == 4


def test_generate_includes_every_requested_character_class():
    for _ in range(10):
        pw = generator.generate(length=16, upper=True, lower=True, digits=True, symbols=True)
        assert len(pw) == 16
        assert any(c.isupper() for c in pw)
        assert any(c.islower() for c in pw)
        assert any(c.isdigit() for c in pw)
        assert any(c in generator.SYMBOLS for c in pw)


def test_generate_avoids_ambiguous_characters_when_requested():
    for _ in range(25):
        pw = generator.generate(length=32, avoid_ambiguous=True)
        assert not (set(pw) & generator.AMBIGUOUS)


def test_generate_clamps_length_and_respects_selected_classes():
    assert len(generator.generate(length=1, upper=False, lower=True, digits=False, symbols=False)) == 4
    assert len(generator.generate(length=500)) == 128
    pin = generator.generate(length=8, upper=False, lower=False, digits=True, symbols=False)
    assert len(pin) == 8 and pin.isdigit()
    letters = generator.generate(length=32, upper=False, lower=True, digits=False, symbols=False)
    assert len(letters) == 32 and letters.isalpha() and letters.islower()
    upper = generator.generate(length=10, upper=True, lower=False, digits=False, symbols=False)
    assert upper.isalpha() and upper.isupper()


def test_passphrase_shape_and_clamping():
    phrase = generator.passphrase(words=4)
    parts = phrase.split("-")
    assert len(parts) == 5  # four words + two-digit number
    assert all(p[0].isupper() and p[1:].islower() for p in parts[:4])
    assert re.fullmatch(r"\d{2}", parts[-1])
    assert len(generator.passphrase(words=1).split("-")) == 4  # clamped to 3 words + number
    assert len(generator.passphrase(words=50).split("-")) == 9  # clamped to 8 words + number


def test_generate_with_policy_and_fallback():
    pin = generator.generate_with_policy("pin")
    assert len(pin) == 6 and pin.isdigit()
    paranoid = generator.generate_with_policy("paranoid")
    assert len(paranoid) == 24
    basic = generator.generate_with_policy("basic")
    assert len(basic) == 12
    assert any(c.isupper() for c in basic) and any(c.islower() for c in basic) and any(c.isdigit() for c in basic)
    assert not any(c in generator.SYMBOLS for c in basic)
    strong = generator.generate_with_policy("strong")
    assert len(strong) == 16
    fallback = generator.generate_with_policy("does-not-exist")
    assert len(fallback) == 16  # unknown policy falls back to "strong"
    phrase = generator.generate_with_policy("passphrase")
    assert len(phrase.split("-")) == 5


def test_generated_passwords_are_unique():
    batch = [generator.generate_with_policy("strong") for _ in range(50)]
    assert len(set(batch)) == 50


def test_strength_analyzer_contract_for_a_strong_password():
    report = strength.analyze("Qz7#kLmW2!pXe9Rt")
    expected_keys = {
        "score", "rating", "entropy_bits", "length", "charset_classes",
        "patterns", "feedback", "crack_times", "estimated_guesses_log10",
    }
    assert expected_keys <= set(report)
    assert report["length"] == 16
    assert report["charset_classes"] == 4
    assert report["score"] >= 80
    assert report["rating"] == "strong"
    assert isinstance(report["patterns"], list)
    assert isinstance(report["feedback"], list) and len(report["feedback"]) <= 4
    assert set(report["crack_times"]) == {
        "online_throttled", "online_unthrottled", "offline_slow_hash", "offline_fast_hash",
    }
    assert 0 <= report["score"] <= 100


def test_strength_analyzer_flags_common_and_weak_passwords():
    common = strength.analyze("password123")
    assert common["score"] <= 10
    assert common["rating"] in ("very weak", "weak")
    assert any(p["type"] == "common_password" for p in common["patterns"])
    assert common["feedback"]

    pin = strength.analyze("482913")
    assert pin["rating"] in ("very weak", "weak")
    assert any(p["type"] == "single_charset" for p in pin["patterns"])
    assert pin["score"] <= 45

    keyboard = strength.analyze("qwertyuiop")
    assert any(p["type"] == "keyboard" for p in keyboard["patterns"])

    repeated = strength.analyze("abcabcabcabcabc")
    assert any(p["type"] == "repeat" for p in repeated["patterns"])

    dated = strength.analyze("Summer@2024!")
    assert any(p["type"] == "date" for p in dated["patterns"])


def test_strength_analyzer_penalises_personal_information():
    with_hint = strength.analyze("johnsmith123", ["johnsmith"])
    without_hint = strength.analyze("johnsmith123")
    assert any(p["type"] == "personal_info" for p in with_hint["patterns"])
    assert with_hint["score"] < without_hint["score"]
    assert any("personal" in f.lower() for f in with_hint["feedback"])


def test_strength_analyzer_handles_empty_input():
    empty = strength.analyze("")
    assert empty["score"] == 0
    assert empty["rating"] == "very weak"
    assert empty["length"] == 0
    assert empty["patterns"] == []
    assert any("enter a password" in f.lower() for f in empty["feedback"])

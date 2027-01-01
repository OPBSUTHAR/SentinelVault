"""Cryptographic engine tests (Argon2id, AES-GCM, recovery key, TOTP, HIBP hashing)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import os
import time

import pytest

from app.crypto import engine


def test_argon2id_master_key_is_deterministic_and_salted():
    salt = engine.generate_salt()
    assert len(salt) == engine.SALT_LEN
    k1 = engine.derive_master_key("correct horse battery staple", salt)
    k2 = engine.derive_master_key("correct horse battery staple", salt)
    k3 = engine.derive_master_key("correct horse battery staple", engine.generate_salt())
    assert len(k1) == 32
    assert k1 == k2
    assert k1 != k3


def test_verifier_proves_key_knowledge():
    key = bytes(range(32))
    verifier = engine.compute_verifier(key)
    expected = hmac.new(key, b"sentinelvault:auth-verifier", hashlib.sha256).hexdigest()
    assert verifier == expected
    assert engine.verify_master_key(key, verifier)
    assert not engine.verify_master_key(bytes(32), verifier)


def test_hkdf_subkeys_are_domain_separated():
    master_key = b"\x07" * 32
    a = engine.derive_subkey(master_key, b"sentinelvault:vault-items")
    b = engine.derive_subkey(master_key, b"sentinelvault:other")
    assert len(a) == 32 and len(b) == 32
    assert a != b
    assert a == engine.derive_subkey(master_key, b"sentinelvault:vault-items")


def test_aes_gcm_roundtrip_uses_fresh_nonces_and_binds_aad():
    key = os.urandom(32)
    token1 = engine.encrypt(key, b"top secret", aad=b"item-1")
    token2 = engine.encrypt(key, b"top secret", aad=b"item-1")
    assert token1 != token2  # random 96-bit nonce every time
    assert engine.decrypt(key, token1, aad=b"item-1") == b"top secret"
    assert engine.decrypt(key, token2, aad=b"item-1") == b"top secret"

    with pytest.raises(Exception):
        engine.decrypt(key, token1, aad=b"item-2")
    with pytest.raises(Exception):
        engine.decrypt(os.urandom(32), token1, aad=b"item-1")
    raw = bytearray(base64.b64decode(token1))
    raw[-1] ^= 0xFF
    with pytest.raises(Exception):
        engine.decrypt(key, base64.b64encode(bytes(raw)).decode(), aad=b"item-1")


def test_decrypt_rejects_truncated_tokens():
    with pytest.raises(ValueError):
        engine.decrypt(os.urandom(32), base64.b64encode(b"short").decode())


def test_recovery_key_format_and_key_wrapping():
    recovery = engine.generate_recovery_key()
    groups = recovery.split("-")
    assert len(groups) == 7
    assert all(len(g) == 8 for g in groups[:-1])
    assert len(groups[-1]) == 4
    assert set(recovery.replace("-", "")) <= set("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")

    master_key = os.urandom(32)
    wrapped = engine.wrap_master_key(recovery, master_key)
    assert wrapped != base64.b64encode(master_key).decode()
    assert engine.unwrap_master_key(recovery, wrapped) == master_key
    # Keys are normalised (case/separators) before decoding.
    assert engine.unwrap_master_key(recovery.lower().replace("-", " "), wrapped) == master_key
    with pytest.raises(Exception):
        engine.unwrap_master_key(engine.generate_recovery_key(), wrapped)


def test_sha1_prefix_suffix_matches_hibp_contract():
    prefix, suffix = engine.sha1_prefix_suffix("password")
    digest = hashlib.sha1(b"password").hexdigest().upper()
    assert len(prefix) == 5
    assert prefix + suffix == digest
    assert prefix == "5BAA6"


def test_totp_matches_rfc6238_vector_and_verify_window(monkeypatch):
    secret = base64.b32encode(b"12345678901234567890").decode("ascii").rstrip("=")
    assert engine.totp_code(secret, at_time=59) == "287082"

    now = 1_700_000_000.0
    monkeypatch.setattr(engine.time, "time", lambda: now)
    current = engine.totp_code(secret, at_time=now)
    assert len(current) == 6 and current.isdigit()
    assert engine.totp_verify(secret, current)
    previous = engine.totp_code(secret, at_time=now - 30)
    next_code = engine.totp_code(secret, at_time=now + 30)
    assert engine.totp_verify(secret, previous)
    assert engine.totp_verify(secret, next_code)
    stale = engine.totp_code(secret, at_time=now - 90)
    assert not engine.totp_verify(secret, stale)
    wrong = "000000" if current != "000000" else "111111"
    assert not engine.totp_verify(secret, wrong)


def test_totp_secret_generation_and_otpauth_uri():
    secret = engine.totp_generate_secret()
    assert len(secret) == 32
    assert "=" not in secret
    uri = engine.totp_uri(secret, "alice@example.com")
    assert uri.startswith("otpauth://totp/SentinelVault%3Aalice%40example.com?secret=")
    assert f"secret={secret}" in uri
    assert "issuer=SentinelVault" in uri
    assert "digits=6" in uri and "period=30" in uri
    assert 1 <= engine.totp_seconds_left() <= 30


def test_share_keys_are_derived_from_the_full_token():
    token = "share_abc.secret-part"
    key = engine.share_key_from_token(token)
    assert len(key) == 32
    assert key == engine.share_key_from_token(token)
    assert key != engine.share_key_from_token("share_abc.other-secret")
    assert len(engine.generate_share_token()) >= 32

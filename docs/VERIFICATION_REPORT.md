# SentinelVault — Verification Report

| Field | Value |
| --- | --- |
| **Project** | SentinelVault — AI-powered password manager with security monitoring and breach detection |
| **Repository** | https://github.com/OPBSUTHAR/SentinelVault |
| **Base commit reviewed** | `e44979a` (`fix(auth): clear account_not_synced error for cross-instance login/recovery`) on `main` |
| **Verification date** | 1 January 2027 |
| **Verified by** | Omprakash Suthar ([@OPBSUTHAR](https://github.com/OPBSUTHAR)) |
| **Live demo checked** | https://sentinelvault-pearl.vercel.app |

Companion document: [DEVELOPER_NOTES.md](./DEVELOPER_NOTES.md).

---

## 1. Verification method

1. **Static review** of every backend module, frontend page/API client, browser extension file, deployment config and README.
2. **Automated backend tests** — added an offline pytest suite (`backend/tests/`) using a temporary SQLite database and a deterministic fake Have I Been Pwned transport. Run on Python 3.12.15. The suite was later extended to **57 tests** for vault custom fields, password history and favourite toggling.
3. **Frontend checks** — TypeScript type-check (`npx tsc --noEmit`) and production bundling (`npm run build`).
4. **Live checks** — real HTTP requests to the HIBP Pwned Passwords range API and the deployed Vercel `/api/ping`.
5. **Gap closure** — bugs found during review were fixed (Section 5), and remaining gaps are stated plainly (Section 6).

Nothing below relies on the old README claim of a “58-check smoke test” (no test files existed in the repository before this review).

---

## 2. Specification verification matrix

| # | Requirement | Status | Evidence / notes |
| --- | --- | --- | --- |
| 1 | **Password generation** — strong, unique passwords | ✅ Implemented | `backend/app/services/generator.py` uses Python `secrets` (CSPRNG), guarantees one character from each selected class, shuffles via Fisher–Yates, clamps length 4–128, avoids ambiguous characters on request. Policies: `basic` (12), `strong` (16, all classes), `paranoid` (24, all classes), `pin` (6 digits), `passphrase` (4 words + 2 digits), plus custom options. Tests: `tests/test_generator_strength.py`. |
| 1a | **Generator voice feedback** (requested add-on) — speak strength and policy category | ✅ Implemented | `frontend/src/pages/GeneratorPage.tsx`: Web Speech API (`speechSynthesis` + `SpeechSynthesisUtterance`). Speaks policy category (`basic`/`strong`/`paranoid`/`PIN`/`custom`/`passphrase`) and strength rating + score, e.g. *“Generated a new paranoid policy password. Strength: strong, 100 out of 100.”* Mute toggle persisted in `localStorage` (`sv_voice`), cancels previous speech, ignores stale async generations (`genSeq`), stops on unmount, degrades silently when unsupported. Build verified. |
| 2 | **Auto-fill** — fills passwords on websites/apps | 🟡 Partial | `extension/` (Manifest V3, Chrome/Edge) signs in, lists vault items, fetches a decrypted item on demand and fills username/email + password into web login forms via `content.js` native value setters. **Web only** — native desktop/mobile apps are not auto-filled (copy/reveal is available in the vault). |
| 3 | **Breach detection** — “This password was found in a data breach — change it now” | ✅ Implemented | `backend/app/services/breach.py` uses the HIBP Pwned Passwords range API with k-anonymity (only the 5-character SHA-1 prefix is sent, `Add-Padding: true`, suffix matched locally). `frontend/src/pages/BreachPage.tsx` line 56 displays “This password was found in a data breach - change it now”; `backend/app/services/health.py` line 59 adds “Found in a data breach (N occurrences) - change it now” to flagged items. `POST /api/security/check-password` updates matching vault items. Tests: `tests/test_breach_health.py`, `tests/test_api_flow.py`. |
| 3a | **Email / account breach monitoring** | ✅ Implemented with caveat | `POST /api/security/check-email` calls the HIBP breached-account API when `HIBP_API_KEY` is configured. Without a key (default/local/live demo) it returns a built-in **reference catalog** of 8 major breaches (`source: reference_catalog`, `available: false`) instead of live account results. |
| 4 | **Password health** — scores strength across all accounts | ✅ Implemented | `backend/app/services/health.py`: overall 0–100 score, A–F grade, average strength, reuse detection by password hash, weak count (score < 50), breached count, stale count (> 365 days), distribution, per-account issues, “change these now” list and top actions. Surfaced by `GET /api/vault/health` and `GET /api/dashboard`; UI in `DashboardPage.tsx`. Tests: `tests/test_breach_health.py`. |
| 5 | **Auto-rotation** — suggests and automates password changes | ✅ Implemented | `POST /api/vault/items/{id}/rotate` and `POST /api/vault/rotate` (`backend/app/services/vault.py::rotate_items`) generate a policy-compliant secret, re-encrypt the item, reset breach flags, recompute strength and log a `rotation_events` audit row. Dashboard shows flagged accounts and an **“Auto-rotate all N passwords”** action, returning the new passwords once for confirmation. Tests: `tests/test_breach_health.py`, `tests/test_api_flow.py`. |
| 6 | **Secure sharing** — with trusted contacts | ✅ Implemented | `backend/app/services/sharing.py`: token `{share_id}.{secret}`; AES-256-GCM snapshot key derived from the full token (server stores only ciphertext). Configurable expiry (1 h–30 d), max views (1–50), optional password omission, revocation and per-view logging. UI: `SharingPage.tsx` + public `PublicSharePage.tsx`. Tests: `tests/test_sharing_emergency.py`, `tests/test_api_flow.py`. |
| 7 | **2FA integration** — manage two-factor authentication codes | ✅ Implemented | In-house RFC 6238 TOTP (HMAC-SHA1, 30 s, 6 digits, ±1 step verification) in `backend/app/crypto/engine.py`, verified against the RFC 6238 test vector `287082`. Endpoints under `/api/tools/totp/*` and `/api/vault/items/{id}/totp`; QR PNG via `qrcode`; live code + countdown in `VaultPage.tsx`. Uses standard `otpauth://` URIs, so any TOTP authenticator app can enrol the same secret. Tests: `tests/test_crypto.py`, `tests/test_api_flow.py`. |
| 8 | **Emergency access** — designated contacts | ✅ Implemented | `backend/app/services/emergency.py`: owner registers contacts; contact requests access and receives a tracking token; owner approves (vault must be unlocked) or denies; approval encrypts a vault snapshot under a key derived from the request token; contact checks status and views the released bundle via public `PublicEmergencyPage.tsx`. Approval response now also returns a `bundle` preview for the owner modal. Tests: `tests/test_sharing_emergency.py`, `tests/test_api_flow.py`. |
| 9 | **AI feature: password pattern analysis** | ✅ Implemented (heuristic) | `backend/app/services/strength.py`: zxcvbn-style offline analyzer — common passwords (leet-aware), dictionary words, keyboard/alpha/numeric sequences, repeats, dates/years, single charset, personal-info hints; returns score/rating/entropy/patterns/feedback/crack-time estimates. Deterministic rules, **not** a trained ML/LLM model. |
| 9a | **AI feature: breach impact assessment** | ✅ Implemented (heuristic) | `breach.assess_impact` maps a breached email to affected vault accounts, maximum severity, whether passwords were exposed, and prioritized recommendations. Returned by `/security/check-email`. |
| 9b | **AI feature: login behavior anomaly detection** | ✅ Implemented (rules) | `backend/app/services/anomaly.py`: new device fingerprint, new /16 IP subnet, unusual sign-in hour, brute-force burst (5 failures in 10 minutes), success after failures. Alerts persisted, listed, marked read, summarized. Tests: `tests/test_security_services.py`, `tests/test_api_flow.py`. |
| 9c | **AI feature: phishing site detection** | ✅ Implemented (heuristic) | `backend/app/services/phishing.py`: explainable URL heuristics — raw IP host, punycode, brand-name mismatch, suspicious TLDs, shorteners, free hosting, hyphen/digit abuse, deep subdomains, `@` trick, lure keywords, missing HTTPS, download links, redirect params. Score 0–100 + verdict + findings. Tests: `tests/test_security_services.py`. |
| 10 | **User flow** — save password → strength check → email breach alert → “3 accounts need changing” → Auto-rotate all 3 | ✅ Implemented | Mirrored end-to-end in `tests/test_api_flow.py::test_breach_health_and_auto_rotate_user_flow`: three accounts share `password123` → `/security/check-password` finds 12,345 occurrences → health reports 3 breached/reused accounts → `POST /vault/rotate` replaces all 3 with unique 16-char passwords → health shows 0 breached/reused/weak. Demo seed (`/vault/seed-demo`, 14 accounts) exercises the same flow in the UI. |
| 11 | **Technical architecture** — Vault → Encryption Engine → Auto-fill → Breach Monitor → Health Dashboard | ✅ Matches | Vault: `/vault/*` + `VaultPage.tsx`/`GeneratorPage.tsx`; Encryption Engine: `app/crypto/engine.py` + `services/vault.py`; Auto-fill: `extension/`; Breach Monitor: `services/breach.py`; Health Dashboard: `services/health.py` + `DashboardPage.tsx`. Full diagram in [DEVELOPER_NOTES.md](./DEVELOPER_NOTES.md). |
| 12 | **Edge case: master password loss → recovery key** | ✅ Implemented | `app/crypto/engine.py` generates a 256-bit recovery key (base32 grouped, shown once) that wraps the master key with AES-256-GCM. `POST /api/auth/recovery` unwraps the old key, re-encrypts every item under a new master key and issues a new recovery key. `POST /api/auth/change-password` does the same. Tests confirm old passwords and old recovery keys stop working (`tests/test_api_flow.py`). |
| 13 | **Edge case: cross-device sync → end-to-end encrypted sync** | 🟡 Implemented with design caveat | Browser keeps an **encrypted** backup bundle of ciphertexts/metadata in `localStorage` (`sv_backup`), refreshed through `/sync/backup` and re-seeded to fresh serverless instances through `/sync/restore`; a `409 account_not_synced` triggers automatic restore-and-retry (`frontend/src/api.ts`). Merge rules keep newer items and never overwrite server-side share counters. Caveat: this is client-carried sync designed for stateless Vercel, not a multi-device live-sync service with conflict-free push notifications; the derived key still has to be transmitted per request under the current server-side KDF model (Section 6). |
| 14 | **Edge case: enterprise deployment → AD/LDAP integration** | ❌ Not implemented | No LDAP/Active Directory, SAML, OIDC, SCIM or organisation/tenant concept exists in the codebase. Accounts are individual email + master-password accounts. This is the largest unimplemented specification item. |

**Legend:** ✅ implemented and verified · 🟡 partial or implemented with a stated design caveat · ❌ not implemented.

---

## 3. Automated test results

Command (from `backend/`, Python 3.12.15 venv with `requirements.txt` installed):

```powershell
python -m pytest tests -q --disable-warnings
```

Result:

```text
.........................................................                [100%]
57 passed, 118 warnings in 5.12s
```

*(Initial verification run: 55 passed, 92 warnings in 4.67s; the two new vault tests bring the current suite to 57.)*

| Test file | Tests | Coverage |
| --- | ---: | --- |
| `backend/tests/test_crypto.py` | 10 | Argon2id determinism/salting, HMAC verifier, HKDF domain separation, AES-256-GCM round-trip/fresh nonces/AAD binding/tamper & truncation rejection, recovery-key format + wrap/unwrap + normalisation + wrong-key rejection, SHA-1 prefix/suffix, RFC 6238 TOTP vector and ±1 window, TOTP secret/URI, share-key derivation |
| `backend/tests/test_generator_strength.py` | 11 | Policy presets, character-class guarantees, ambiguous-character exclusion, length clamping, passphrase shape/clamping, fallback policy, uniqueness, strength report contract, common/weak/keyboard/repeat/date detection, personal-info penalty, empty input |
| `backend/tests/test_breach_health.py` | 8 | k-anonymity prefix-only request + padding header, offline degradation, email catalog/live-with-key, impact assessment, encrypted vault storage + list password hiding + wrong-key failure, update keeps password/breach flag when blank and resets breach on change, rotation audit event, health scoring (reuse/weak/breach/stale/change-now/empty) |
| `backend/tests/test_security_services.py` | 9 | Login baseline, new-device/network alerts, brute-force and success-after-failures, unusual-hour detection, phishing malicious/safe/IP/punycode/shortener/redirect/download/invalid cases, score cap |
| `backend/tests/test_sharing_emergency.py` | 5 | Share view limits, wrong/unknown/malformed token handling, revocation, expiry, password omission, missing item; emergency pending/approval/denial, locked-vault refusal, ownership checks, bundle release, contact removal |
| `backend/tests/test_api_flow.py` | 14 | Ping, registration validation, login/unlock/lock, vault CRUD, tools (generate/strength/phishing/TOTP/QR), full three-account breach → auto-rotate flow, demo seed + bulk rotation, share endpoints, emergency endpoints incl. approval preview, security alerts/summary, change-password + recovery re-encryption, sync backup/restore on wiped DB, newer-wins merge, foreign/anonymous account protection, vault custom fields/password history (incl. list stripping, blank update preservation, 10-item cap) and favourite toggle endpoint |
| **Total** | **57** | All passed; suite is fully offline (fake HIBP transport + temporary SQLite database). |

The warnings are non-fatal dependency/deprecation warnings (for example `python-jose`/`datetime.utcnow` usage in dependencies); they do not fail the suite.

---

## 4. Frontend, live and deployment checks

### Frontend

Run from `frontend/`:

```powershell
npx tsc --noEmit
npm run build
```

- `tsc --noEmit`: **passed** with no type errors.
- `npm run build` (Vite 5.4.21): **passed** — 1658 modules transformed; output `index.html` 0.61 kB, CSS bundle 9.12 kB (gzip 2.74 kB), main JS bundle 316.92 kB (gzip ~98.1 kB).
- `dist/` is gitignored and is not committed.

### Live checks (1 January 2027)

| Check | Result |
| --- | --- |
| HIBP Pwned Passwords range endpoint, prefix `5BAA6` (`password`) | HTTP 200; SHA-1 of `password` reported **52,373,976** occurrences |
| Deployed API health: `GET https://sentinelvault-pearl.vercel.app/api/ping` | HTTP 200 `{"status":"ok","app":"SentinelVault","time":"2027-01-01T07:39:05.064125+00:00"}` |

### Deployment configuration reviewed

- `vercel.json` builds `frontend/` and exposes `index.py` as a serverless Python function including `backend/**` and `frontend/dist/**`.
- `index.py` sets `DATABASE_PATH` to an ephemeral `/tmp` SQLite file, configures CORS for the Vercel URL, and provides a demo fallback `JWT_SECRET` — acceptable for a demo, **must be overridden** for a real deployment.
- **Note:** the live URL serves the currently deployed commit. The fixes and voice feature committed after this review become visible on the live site once Vercel deploys the updated `main` branch.

---

## 5. Fixes applied during verification

| # | Issue found | Fix applied | Where | Verification |
| --- | --- | --- | --- | --- |
| 1 | Generator had no voice feedback | Added Web Speech API speech after each generation, speaking policy category + strength/score; persistent voice toggle; cancellation/sequencing/unmount cleanup; graceful fallback when unsupported | `frontend/src/pages/GeneratorPage.tsx` | `tsc --noEmit`, `vite build` |
| 2 | `EmergencyApi.request` expected positional `(email, message)` but both pages call it with `{ email, message }` — TypeScript error and 422 at runtime | Changed API client to accept `{ email: string; message?: string }` | `frontend/src/api.ts` | `tsc --noEmit`; emergency API tests pass |
| 3 | Emergency approval response lacked the `bundle` field that `EmergencyPage` checks to open its preview modal | Approval now returns `bundle: snapshot` (owner preview; contact still decrypts via request token) | `backend/app/services/emergency.py` | `tests/test_sharing_emergency.py`, `tests/test_api_flow.py` |
| 4 | Empty password received the positive feedback “Good password — no obvious patterns detected.” | Empty input now returns “Enter a password to analyze.” | `backend/app/services/strength.py` | `tests/test_generator_strength.py::test_strength_analyzer_handles_empty_input` |
| 5 | Duplicate `sync as sync_service` import in API module | Removed duplicate line | `backend/app/api.py` | 55 tests pass |
| 6 | `tsc --noEmit` failed on `import.meta.env` (`Property 'env' does not exist on type 'ImportMeta'`) | Added `/// <reference types="vite/client" />` in `vite-env.d.ts` | `frontend/src/vite-env.d.ts` | `tsc --noEmit` clean |
| 7 | Login page claimed “Zero-knowledge: your master password never leaves this device”, but the current architecture sends it to the API for Argon2id derivation | Replaced with accurate copy: “Your master password is never stored — only a random salt and an HMAC verifier derived through Argon2id.” | `frontend/src/pages/LoginPage.tsx` | Copy review; see Section 6 |
| 8 | README contained an unbacked “58-check smoke test” claim, stale HIBP counts, and missing limitations | Added real test commands/results, docs links, live-check numbers and an honest limitations list | `README.md` | Manual review |

---

## 6. Gaps, limitations and honest caveats

1. **Enterprise AD/LDAP not implemented.** No directory integration, SSO, SAML/OIDC, SCIM provisioning, admin console or organisation-wide policy. Each account is an isolated email + master-password account.
2. **“AI” is heuristic, not ML.** Password pattern analysis, breach impact assessment, login anomaly detection and phishing detection are deterministic rule/heuristic engines. No trained model, LLM or inference API is bundled. They are explainable, offline and tested — but should not be marketed as machine learning.
3. **Zero-knowledge / KDF nuance.** The server never stores the master password, the derived master key, or plaintext vault data. However, in the current architecture the master password is sent over TLS to `/api/auth/register|login|unlock|recovery` for Argon2id derivation, and the derived 32-byte key is returned to the client and sent back per request in `X-SV-Key`. The server therefore processes both in memory while serving a request. True client-side zero-knowledge (browser WebCrypto/WASM Argon2id + client-side AES-GCM) is future work. README and UI copy were corrected to say this accurately.
4. **Auto-fill is web-only.** The MV3 extension works on Chrome/Edge login pages; native desktop and mobile apps are not auto-filled.
5. **Email breach lookup needs a paid HIBP API key.** Without `HIBP_API_KEY`, `/security/check-email` returns a static reference catalog rather than live per-account results. Password range checks are free and were verified live.
6. **Emergency request token is stored server-side** (`services/emergency.py` documents this tradeoff) so the server can encrypt the bundle at approval time. A stronger design would wrap the bundle key with the contact's public key (e.g. X25519) so the server cannot decrypt it.
7. **Stateless cross-device sync is backup-based.** The encrypted bundle lives in browser `localStorage`; a new device obtains it only via login/restore on the same account/instance (or re-registering and seeding from a backup). There is no live push sync between devices, and each Vercel serverless instance has an ephemeral SQLite database (`/tmp`).
8. **No rate limiting, account lockout, WebAuthn/passkeys, audit export, breach-notification email delivery, or password-history controls.** Login anomaly rules raise in-app alerts only.
9. **Vercel demo hardening.** `index.py` ships a fallback demo `JWT_SECRET` and stores SQLite in `/tmp`; a production deployment must set a strong secret and use persistent managed storage.
10. **Test coverage boundaries.** Automated tests cover the Python backend and services; frontend verification is TypeScript type-checking + production build. There is no committed browser E2E test suite (Playwright/Cypress) or extension automated test, and the generator’s speech synthesis itself cannot be asserted in headless build checks. The live Vercel deployment was verified via `/api/ping` and the public HIBP endpoint; the full deployed UI flow was not re-driven automatically.

---

## 7. Files changed or added in this verification pass

**Modified**

- `README.md` — voice feature, documentation links, verified test/check results, corrected live-demo wording, honest limitations.
- `backend/app/api.py` — removed duplicate import.
- `backend/app/services/emergency.py` — approval returns `bundle` preview.
- `backend/app/services/strength.py` — empty-password feedback fix.
- `frontend/src/api.ts` — `EmergencyApi.request` payload signature fix.
- `frontend/src/pages/GeneratorPage.tsx` — voice feedback implementation.
- `frontend/src/pages/LoginPage.tsx` — accurate security copy.

**Added**

- `frontend/src/vite-env.d.ts` — Vite client types for `import.meta.env`.
- `backend/tests/conftest.py`
- `backend/tests/test_crypto.py`
- `backend/tests/test_generator_strength.py`
- `backend/tests/test_breach_health.py`
- `backend/tests/test_security_services.py`
- `backend/tests/test_sharing_emergency.py`
- `backend/tests/test_api_flow.py`
- `docs/DEVELOPER_NOTES.md`
- `docs/VERIFICATION_REPORT.md` (this file)

No `node_modules/`, `dist/`, `.env`, or database files are committed.

---

## 8. How to reproduce this verification

```powershell
# Backend tests (Python 3.12 with backend/requirements.txt installed)
cd D:\vscode\SentinelVault\backend
python -m pytest tests -q        # 57 passed

# Frontend type-check and production build
cd D:\vscode\SentinelVault\frontend
npm install
npx tsc --noEmit
npm run build

# Live checks
# - GET https://sentinelvault-pearl.vercel.app/api/ping
# - GET https://api.pwnedpasswords.com/range/5BAA6 with header Add-Padding: true
```

---

*© 2026 **Omprakash Suthar ([@OPBSUTHAR](https://github.com/OPBSUTHAR))** — Intern at WebEnoid (19 July 2026 – 05 September 2026).*

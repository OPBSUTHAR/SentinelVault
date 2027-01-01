# SentinelVault — Developer Notes & Overview

**WebEnoid Internship Submission**

| Field | Details |
| --- | --- |
| **Intern Name** | Om Prakash Suthar (GitHub: [@OPBSUTHAR](https://github.com/OPBSUTHAR)) |
| **Program** | WebEnoid Internship |
| **Duration** | 19 July 2026 – 05 September 2026 |
| **Rating** | 5.0 |
| **Project** | SentinelVault — AI-Powered Password Manager & Breach Monitor |
| **Repository** | https://github.com/OPBSUTHAR/SentinelVault |
| **Live Demo** | https://sentinelvault-pearl.vercel.app |
| **Documentation Date** | 1 January 2027 |

> Companion document: [VERIFICATION_REPORT.md](./VERIFICATION_REPORT.md) — requirement-by-requirement verification matrix, test evidence, fixes applied during review, and known gaps.

---

## PROJECT OVERVIEW

**SentinelVault** is a full-stack password manager with continuous security monitoring and breach detection. It combines a React + TypeScript dashboard, a FastAPI backend, and a Manifest V3 browser extension (Chrome/Edge) for auto-fill.

Users unlock a personal vault with a master password. Vault items (logins, cards, notes, identities) are encrypted with **AES-256-GCM** using keys derived from the master password through **Argon2id**. Around the vault, the application adds:

- a CSPRNG password and passphrase generator with policy presets and **spoken voice feedback**;
- breach monitoring using the **Have I Been Pwned (HIBP) Pwned Passwords** range API with k-anonymity;
- a password-health dashboard (strength, reuse, aging, breach status) with one-click **auto-rotation**;
- time-limited, view-limited **secure sharing** links;
- **TOTP 2FA** management (secrets, QR codes, live 6-digit codes);
- **emergency access** for trusted contacts;
- login **anomaly detection** and phishing URL analysis;
- a recovery-key system for master password loss;
- client-carried **encrypted backup sync** so the stateless serverless deployment on Vercel works across cold starts and instances.

The application is live at **https://sentinelvault-pearl.vercel.app**.

---

## OBJECTIVE

The objective was to deliver a working, end-to-end password manager that satisfies the product specification:

1. Generate strong, unique passwords and passphrases with clear policy categories.
2. Auto-fill saved credentials on login pages through a browser extension.
3. Detect breached passwords and tell the user clearly: *“This password was found in a data breach — change it now.”*
4. Score password health across every saved account.
5. Suggest and automate password rotation (single item and bulk “Auto-rotate”).
6. Share secrets securely with expiry, view limits and revocation.
7. Manage two-factor authentication codes.
8. Grant time-boxed emergency access to designated contacts.
9. Add security intelligence: password pattern analysis, breach impact assessment, login behavior anomaly detection, and phishing site detection.
10. Handle the specified edge cases: recovery key for master password loss, encrypted cross-device sync, and enterprise deployment.

A further objective of the final review pass was to **honestly verify** every claim, close gaps found in the code, add a real automated test suite, and document the results — including what is heuristic rather than machine-learning and what is not yet implemented.

---

## TECH STACK

| Layer | Technologies | Purpose |
| --- | --- | --- |
| **Frontend** | React 18, TypeScript, Vite 5, React Router 6, Zustand, Axios, Lucide React, custom CSS | SPA dashboard: vault, generator, breach monitor, health, security, sharing, emergency, settings |
| **Voice feedback** | Web Speech API (`window.speechSynthesis`, `SpeechSynthesisUtterance`) | Reads each generated password’s policy category and strength aloud |
| **Backend** | Python 3.12, FastAPI 0.115, Uvicorn 0.34, Pydantic 2.9 | REST API under `/api`, OpenAPI docs at `/api/docs` |
| **Cryptography** | `cryptography` 43 (AES-256-GCM, HKDF-SHA256), `argon2-cffi` 23 (Argon2id), Python `hmac`/`hashlib` | Key derivation, encryption, verifier, TOTP, HIBP hashing |
| **Auth** | `python-jose` (HS256 JWT), per-request `X-SV-Key` master-key header | Stateless authentication that survives serverless instances |
| **Storage** | SQLite in WAL mode (`sqlite3`) | Users, encrypted vault items, shares, alerts, emergency requests, sync metadata |
| **External APIs** | HIBP Pwned Passwords range API (free, k-anonymity); HIBP breached-account API (optional paid key) via `httpx` | Breach detection and account impact assessment |
| **2FA** | In-house RFC 6238 TOTP (HMAC-SHA1, 30 s, 6 digits), `qrcode` + Pillow | Generate secrets, `otpauth://` URIs, QR PNGs and live codes |
| **Browser extension** | Manifest V3, vanilla JS, `chrome.storage.local` / `chrome.storage.session`, content script | Credential auto-fill and copy on web login pages |
| **Testing & QA** | pytest 8.3 (57 tests), `tsc --noEmit`, `vite build` | Offline deterministic backend tests, TypeScript check, production build |
| **Deployment** | Vercel serverless Python function (`index.py`) + static SPA | Single-origin deployment; FastAPI serves the built React app |

---

## KEY FEATURES

| Feature | What is implemented | Key files |
| --- | --- | --- |
| **Password generation** | CSPRNG (`secrets`) passwords and passphrases. Policies: `basic` (12 chars, letters + digits), `strong` (16 chars, all classes), `paranoid` (24 chars, all classes), `pin` (6 digits), `passphrase` (4 words + number), plus custom length/character-class/avoid-ambiguous options. Guarantees one character per selected class and shuffles with Fisher–Yates. | `backend/app/services/generator.py`, `backend/app/api.py` (`/tools/generate`, `/tools/policies`), `frontend/src/pages/GeneratorPage.tsx` |
| **Generator voice feedback** | Every generation reads aloud the **policy category** and **strength**, e.g. “Generated a new paranoid policy password. Strength: strong, 100 out of 100.” Handles password, passphrase, basic, strong, paranoid, PIN and custom; toggle persists in `localStorage` (`sv_voice`); previous speech is cancelled; only the latest async generation speaks; silently degrades if speech synthesis is unsupported. | `frontend/src/pages/GeneratorPage.tsx` |
| **Strength & pattern analysis** | zxcvbn-style offline analyzer: common-password lists (leet-aware), dictionary words, keyboard/alpha/numeric sequences, repeats, dates/years, single character class, personal-info hints. Returns 0–100 score, rating (`very weak` → `strong`), entropy, detected patterns, feedback, crack-time estimates. | `backend/app/services/strength.py`, `POST /api/tools/strength` |
| **Password health dashboard** | Vault-wide score with grade (A–F), average strength, reuse detection by password hash, weak count, breached count, stale (365+ days) count, distribution, per-item issues, “change these now” list, and top actions. | `backend/app/services/health.py`, `GET /api/vault/health`, `GET /api/dashboard`, `frontend/src/pages/DashboardPage.tsx` |
| **Breach detection** | Pwned Passwords range API: only the 5-character SHA-1 prefix leaves the app; suffix is matched locally. Clear message *“Found in a data breach (N occurrences) — change it now.”* Checking a password updates matching vault items. Account/email lookup uses HIBP API when `HIBP_API_KEY` is configured, otherwise a reference catalog of major breaches. | `backend/app/services/breach.py`, `POST /api/security/check-password`, `POST /api/security/check-email`, `frontend/src/pages/BreachPage.tsx` |
| **Breach impact assessment** | Maps a breached email to affected vault accounts, maximum severity, whether passwords were exposed, and prioritized recommendations. | `breach.assess_impact`, returned by `/security/check-email` |
| **Auto-rotation** | Rotate a single item or many at once (`POST /vault/items/{id}/rotate`, `POST /vault/rotate`). New secrets follow the chosen policy, re-encrypt the item, reset breach flags and record a `rotation_events` audit row. Dashboard offers **“Auto-rotate all N passwords”** and shows the new passwords once. | `backend/app/services/vault.py` (`rotate_items`), `frontend/src/pages/DashboardPage.tsx`, `VaultPage.tsx` |
| **Secure sharing** | Share token `{share_id}.{secret}`; AES-256-GCM key derived from the full token via SHA-256, so only the link holder can decrypt. Configurable expiry (1 h–30 d), view limit (1–50), optional password omission, revocation, and view logging. | `backend/app/services/sharing.py`, `frontend/src/pages/SharingPage.tsx`, `PublicSharePage.tsx` |
| **2FA integration** | Per-item TOTP secret, generate secret/`otpauth://` URI, QR code PNG, live code with countdown; in-house RFC 6238 implementation (verified against the RFC 6238 test vector). | `backend/app/crypto/engine.py`, `backend/app/api.py` (`/tools/totp/*`, `/vault/items/{id}/totp`), `VaultPage.tsx` |
| **Emergency access** | Owner registers contacts; contact starts a request and receives a tracking token; owner approves (vault must be unlocked) or denies; approval encrypts a snapshot under a key derived from the request token; contact checks status and views the released bundle. | `backend/app/services/emergency.py`, `frontend/src/pages/EmergencyPage.tsx`, `PublicEmergencyPage.tsx` |
| **Recovery key** | 256-bit random recovery key (base32, grouped, shown once) wraps the master key with AES-256-GCM. Recovery unwraps the old master key, re-encrypts the vault under a new master key, and rotates the recovery key. Changing the master password does the same. | `backend/app/crypto/engine.py` (`wrap_master_key`, `unwrap_master_key`), `backend/app/api.py` (`/auth/change-password`, `/auth/recovery`) |
| **Cross-device encrypted sync** | Browser keeps an encrypted backup bundle (`localStorage` `sv_backup`) refreshed via `/sync/backup`; `/sync/restore` re-seeds any fresh serverless instance. On `409 account_not_synced`, the Axios interceptor restores the backup and retries. Merge rules keep newer vault items and never overwrite server-authoritative share counters. | `backend/app/services/sync.py`, `frontend/src/api.ts` |
| **Login anomaly detection** | Rule-based behavioral monitoring: new device fingerprint, new /16 IP subnet, unusual sign-in hour, brute-force burst (5 failures in 10 minutes), and success after repeated failures. Alerts feed the dashboard and security page. | `backend/app/services/anomaly.py`, `frontend/src/pages/SecurityPage.tsx` |
| **Phishing site detection** | Explainable URL analyzer: raw IP hosts, punycode, brand-name mismatch in registrable domain, suspicious TLDs, shorteners, free hosting, hyphen/digit abuse, deep subdomains, `@` trick, lure keywords, missing HTTPS, executable/archive downloads, open-redirect parameters. Returns score, verdict (`safe` / `likely_safe` / `suspicious` / `malicious`) and findings. | `backend/app/services/phishing.py`, `POST /api/tools/phishing` |
| **Browser auto-fill** | MV3 extension signs in against the API, lists vault items, fetches a decrypted item only on Fill, and injects username/email and password into page inputs using native value setters. Master key stored in `chrome.storage.session`, locked explicitly. | `extension/manifest.json`, `popup.html`, `popup.js`, `content.js` |
| **TOTP / recovery / crypto engine** | Argon2id (t=3, 64 MiB, p=2, 32-byte key), HMAC-SHA256 verifier, HKDF-SHA256 domain-separated subkeys, AES-256-GCM with AAD binding, RFC 6238 TOTP, HIBP SHA-1 helpers. | `backend/app/crypto/engine.py` |

> **Note on “AI”:** The AI-labelled features are implemented as deterministic, explainable heuristic/rule engines (zxcvbn-style scoring, security rules, statistical URL heuristics). No LLM or trained machine-learning model is bundled.

---

## ARCHITECTURE

### High-level diagram

```
┌──────────────────────────────── Client ─────────────────────────────────┐
│  React SPA (Vite + TypeScript)          │  MV3 Browser Extension        │
│  Vault · Generator · Breach · Health    │  popup.js + content.js        │
│  Security · Sharing · Emergency ·       │  Auto-fill on web login forms │
│  Settings                               │                               │
└───────────────────┬─────────────────────┴───────────────────────────────┘
                    │  HTTPS  /api  (Authorization: Bearer JWT)
                    │               (X-SV-Key: base64 master key while unlocked)
┌───────────────────▼─────────────────────────────────────────────────────┐
│                         FastAPI application                             │
│  app/api.py — routes: auth · vault · tools · security · shares ·        │
│               emergency · sync · dashboard · ping                       │
│                                                                         │
│  ┌────────────────────┐   ┌─────────────────────────┐   ┌────────────┐ │
│  │ Encryption Engine  │   │ Service Layer           │   │ SQLite WAL │ │
│  │ Argon2id · HKDF ·  │   │ generator · strength ·  │   │ users      │ │
│  │ AES-256-GCM ·      │   │ breach · health ·       │   │ vault_items│ │
│  │ recovery wrap ·    │   │ sharing · emergency ·   │   │ shares     │ │
│  │ TOTP RFC 6238      │   │ anomaly · phishing ·    │   │ alerts ... │ │
│  └────────────────────┘   │ sync                    │   └────────────┘ │
│                           └─────────────────────────┘                   │
└─────────────────────────────────────────────────────────────────────────┘
External: HIBP Pwned Passwords range API (free, k-anonymity)
          HIBP breached-account API (optional HIBP_API_KEY)
```

The specification’s architecture — **Vault → Encryption Engine → Auto-fill → Breach Monitor → Health Dashboard** — maps to:

1. **Vault** — encrypted `vault_items` exposed through `/vault/*` and `VaultPage.tsx` (plus `GeneratorPage.tsx` for creation).
2. **Encryption Engine** — `app/crypto/engine.py` + `app/services/vault.py`: every item is encrypted/decrypted through this layer; keys are domain-separated subkeys of the master key.
3. **Auto-fill** — `extension/`: browser extension fetches the decrypted item on demand and fills web forms.
4. **Breach Monitor** — `app/services/breach.py`: HIBP k-anonymity checks; updates item breach counts; feeds alerts.
5. **Health Dashboard** — `app/services/health.py` + `DashboardPage.tsx`: aggregates strength, reuse, breach and aging into a score, grade, action list and auto-rotation control.

### Key hierarchy

```
master_password ──Argon2id(salt 16B, t=3, m=64 MiB, p=2)──▶ 32-byte master_key
master_key ──HMAC-SHA256("sentinelvault:auth-verifier")──▶ verifier stored in DB
master_key ──AES-256-GCM under recovery_key──────────────▶ recovery_wrapped_key stored in DB
master_key ──HKDF-SHA256(info = purpose)──────────────────▶ per-purpose subkeys
    ├─ info "sentinelvault:vault-items"     → AES-256-GCM for vault item payloads (AAD = item id)
    ├─ info "sentinelvault:emergency-bundle"→ AES-256-GCM for emergency snapshots (AAD = request id)
    ├─ share token → SHA-256("sentinelvault:share:" + token) → AES-256-GCM share snapshots
    └─ recovery key → AES-256-GCM wrapping of the master key
```

Stored server-side: random salt, verifier, wrapped master key, ciphertexts. Not stored: master password, master key, plaintext vault data.

### Stateless auth and serverless sync

- Login returns a signed JWT (`sub`, `sid`, `iat`, `exp`, default 60 min) and the derived master key. The browser keeps the master key in memory / `sessionStorage` and sends it per request in `X-SV-Key`.
- The server uses the key only transiently to encrypt/decrypt during that request; no server session or master-key store is required.
- On Vercel each function instance has ephemeral `/tmp` SQLite. The browser keeps a client-carried backup bundle of ciphertexts and metadata in `localStorage` (`sv_backup`) and re-seeds unknown instances through `/sync/restore`. A `409 account_not_synced` triggers an automatic restore-and-retry.

---

## MY ROLE & IMPLEMENTATION HIGHLIGHTS

**Role:** Solo full-stack developer — architecture, cryptography, backend APIs, services, React dashboard, browser extension, tests, documentation and deployment. GitHub: **[@OPBSUTHAR](https://github.com/OPBSUTHAR)**.

### Implementation highlights

1. **Cryptographic engine** — Built the key hierarchy end to end: Argon2id derivation, HMAC verifier, HKDF domain-separated subkeys, AES-256-GCM with random 96-bit nonces and AAD binding, and recovery-key wrapping/unwrapping with key normalization (`backend/app/crypto/engine.py`).
2. **Recovery key system** — Register/change-password/recovery all mint a new 256-bit recovery key; recovery unwraps the master key, re-encrypts every item under the new master key and rotates the recovery key. Verified by automated tests that confirm old passwords and old recovery keys stop working.
3. **Stateless serverless design** — Replaced server session dependence with a signed JWT plus per-request master-key header, and added a client-carried encrypted backup sync service with merge rules. This is what allows the single Vercel function to work across cold starts and regions.
4. **Privacy-preserving breach detection** — Implemented HIBP Pwned Passwords k-anonymity (only 5-char SHA-1 prefix, `Add-Padding: true`), local suffix matching, graceful offline degradation, email breach lookup with catalog fallback, and breach impact assessment mapped onto the user’s vault accounts.
5. **Password health and auto-rotation** — Designed the health formula combining average strength with reuse, breach and staleness penalties; built per-item issue explanations and one-click rotation for single items or all flagged accounts. The dashboard flow mirrors the product spec (3 reused accounts → breach check → Auto-rotate all 3 → clean health report).
6. **Secure sharing** — Token format `{share_id}.{secret}` lets the server locate the share while the AES-GCM key is derived solely from the full token; wrong tokens fail authentication. Added expiry, view limits, optional password omission, revocation and view logs.
7. **Emergency access** — Contacts request access; owner approves while unlocked; snapshot encrypted under a key derived from the request token; contact tracks status and views the released bundle. Fixed the approval response so the owner UI can show the released-bundle preview.
8. **In-house TOTP 2FA** — Implemented RFC 6238 TOTP from stdlib primitives (HMAC-SHA1, 30-second period, 6 digits, ±1 step verification window), QR generation and live-code UI.
9. **Login anomaly detection** — Per-user behavioral rules: device fingerprint, /16 network, sign-in hour, brute-force bursts and success-after-failures, with a persisted alert feed and read states.
10. **Phishing URL analyzer** — Explainable heuristic scoring with per-finding severities and verdict thresholds; no external API required.
11. **Generator voice feedback** — Added Web Speech API feedback to the generator: speaks the password’s policy category and strength rating/score, with a remembered mute toggle, request sequencing so only the latest generation speaks, cancellation of overlapping speech and cleanup when leaving the page.
12. **Testing and fixes during review** — Added an offline pytest suite (55 tests at first review, now 57 including vault custom fields, password history and favourite toggle), ran TypeScript type-checking and production build, fixed the emergency request form API mismatch and related issues (see [VERIFICATION_REPORT.md](./VERIFICATION_REPORT.md)).
13. **Final UX and security hardening** - Added a mandatory 105-second inactivity auto-logout (shared deadline across tabs; on expiry shows a circular 5-to-1 session-termination clock with audio tones, then locks the vault, clears keys and returns to login with a re-login notice), generator saves named passwords to the vault and keeps a recent-generated list, vault stats/filters/sorting/favourites/bulk actions/custom fields/password history, live refresh polling on dashboard/security/sharing/vault, command palette (`Ctrl/⌘+K`), `g` page shortcuts, shortcut help (`?`), live API latency chip, mobile drawer, pointer spotlight and a 404 page. Added an About page section explaining that the WebEnoid brief “AI Password” is delivered as **SentinelVault**.

---

## TESTING & VERIFICATION

### Automated backend test suite

Added under `backend/tests/` (57 tests, fully offline; HIBP calls replaced by a deterministic fake and SQLite runs in a temporary file):

```powershell
cd backend
python -m pytest tests -q
# 57 passed in 5.12s
```

| Test file | Tests | What it verifies |
| --- | --- | --- |
| `test_crypto.py` | 10 | Argon2id determinism/salting, verifier, HKDF separation, AES-256-GCM round trips/nonces/AAD/tamper rejection, recovery key format & wrapping, SHA-1 prefix/suffix, RFC 6238 TOTP vector & verify window, `otpauth://` URI, share-key derivation |
| `test_generator_strength.py` | 11 | Policy presets, character-class guarantees, ambiguous-character exclusion, length clamping, passphrase shape, fallback policy, uniqueness, strength contract, common/weak/pattern detection, personal-info penalty, empty input |
| `test_breach_health.py` | 8 | k-anonymity prefix-only request & padding header, offline degradation, email lookup with/without API key, impact assessment, encrypted vault storage & password hiding, update semantics, auto-rotation, health scoring (reuse, weak, breach, stale, change-now) |
| `test_security_services.py` | 9 | Login baseline, new device/network alerts, brute-force and success-after-failures, unusual-hour detection, phishing malicious/safe/IP/punycode/shortener/redirect/download/invalid inputs, score cap |
| `test_sharing_emergency.py` | 5 | View limits, wrong-token failure, revocation, expiry, password omission; emergency pending/approval/denial, locked-vault refusal, bundle release, ownership checks |
| `test_api_flow.py` | 14 | Registration validation, login/unlock/lock, vault CRUD, tools (generate/strength/phishing/TOTP/QR), the full 3-account breach → Auto-rotate user flow, demo seed + bulk rotation, shares endpoints, emergency endpoints, security alerts/summary, change-password & recovery re-encryption, encrypted sync backup/restore, newer-wins merge, foreign-account protection, custom fields + password history (list stripping, blank update preservation, 10-item cap) and favourite toggle |

### Frontend verification

```powershell
cd frontend
npx tsc --noEmit     # passes (no type errors)
npm run build        # Vite production build succeeds
```

### Live checks (1 January 2027)

- HIBP range API: `HTTP 200`, `password` SHA-1 prefix (`5BAA6`) response contained `52,373,976` occurrences.
- Live demo: `GET https://sentinelvault-pearl.vercel.app/api/ping` → `200 {"status":"ok","app":"SentinelVault", ...}`.

Full matrix, commands, evidence and limitations: **[docs/VERIFICATION_REPORT.md](./VERIFICATION_REPORT.md)**.

---

## DEPLOYMENT

- **Platform:** Vercel, configured in `vercel.json`.
- **Backend:** `index.py` is the serverless entrypoint. It sets `DATABASE_PATH` to a temporary SQLite file, configures CORS for the Vercel URL, switches into `backend/` and exposes `app.main:app`.
- **Frontend:** `buildCommand` builds the React app with Vite; the FastAPI app serves the static build and SPA fallback from the same origin so API calls stay on `/api`.
- **Live URL:** https://sentinelvault-pearl.vercel.app
- **Configuration:** copy `backend/.env.example` to `backend/.env`. Important variables: `JWT_SECRET` (set a strong secret in real deployments), `HIBP_API_KEY` (optional, for live account-breach lookups), `DATABASE_PATH`, `PUBLIC_BASE_URL`, `CORS_ORIGINS`.
- **Serverless caveat:** each instance has an ephemeral SQLite database. The browser’s encrypted backup bundle (`/sync/backup`, `/sync/restore`) re-seeds a fresh instance. For production, a managed database and real client-side encryption would be the next step.

---

## CHALLENGES & SOLUTIONS

| Challenge | Solution |
| --- | --- |
| **Serverless instances do not share state.** Each Vercel function had its own `/tmp` SQLite, causing logins to fail with “account not synced” when requests hit different instances. | Stateless JWT auth, per-request `X-SV-Key` master-key header, and a client-carried encrypted backup bundle. The client detects `409 account_not_synced`, restores the backup, and retries automatically. Merge rules keep newer items and never overwrite server-side share counters. |
| **Key management without storing the master password.** | Argon2id derives the master key from a random salt; only an HMAC verifier and a recovery-key-wrapped copy of the master key are stored. Changing the password or recovering re-encrypts every vault item under the new key. |
| **Checking breaches without leaking passwords.** | Used the HIBP range API: only the first five hex characters of the password’s SHA-1 leave the app; the suffix is matched locally. Requested padded responses to reduce response-size leakage. |
| **Safe, auditable auto-rotation.** | Rotation generates a policy-compliant secret, re-encrypts the item, resets breach flags, recomputes strength, and writes a `rotation_events` audit row. Bulk rotation returns the new secrets once in the response for user confirmation. |
| **Sharing without the server knowing the decryption key.** | Share tokens combine a lookup id with a random secret; the AES-GCM key is derived from the full token. The server stores only ciphertext and enforces expiry, view limits and revocation. |
| **Emergency access while the owner may be locked.** | Approval requires an unlocked vault (master key present in the request). The bundle is encrypted under a key derived from the request token and only decrypted when the contact presents that token. The approval response now also returns a snapshot preview so the owner UI modal works. |
| **Voice feedback UX and browser constraints.** | Web Speech API support varies by browser and synchronous generation can queue overlapping utterances. The generator cancels prior speech, uses a request sequence number so stale async generations neither update UI nor speak, exposes a persistent mute toggle, and degrades silently when speech synthesis is unavailable. |
| **Emergency request form sent the wrong payload.** | During TypeScript type-checking, `EmergencyApi.request` was found to expect positional arguments while both pages called it with an object, which would produce a 422 error. Updated the API client to accept `{ email, message }` and both pages now work. |
| **No tests existed despite README claim.** | Added a deterministic offline pytest suite covering crypto, services and REST flows; documented exact counts and results in the verification report. |

---

## LEARNINGS

- **Applied cryptography is about details:** unique 96-bit GCM nonces, AAD binding to record ids, HKDF domain separation, constant-time verifier comparison, and careful normalization of recovery keys.
- **Serverless architecture shapes application design:** ephemeral storage forced a clean separation between stateless identity (JWT), client-held key material (`X-SV-Key`) and encrypted state synchronization.
- **Privacy-preserving API design:** k-anonymity lets a feature use a public breach corpus without ever submitting a real password.
- **Standards matter:** implementing RFC 6238 TOTP and validating it against the RFC test vector showed why interoperable formats (`otpauth://`) matter.
- **Honest security communication:** reviewing the marketing copy showed that server-side Argon2id derivation is not literally “the master password never leaves the device”; the UI and docs now state exactly what is stored, what is processed in memory, and what remains future work (browser-side KDF for true zero-knowledge).
- **Explainable heuristics vs. AI marketing:** rule-based scoring, anomaly detection and URL analysis deliver useful security signals while remaining inspectable and testable — and should be described accurately rather than called ML.
- **Type-checking catches real bugs:** `tsc --noEmit` exposed a payload mismatch in the emergency request form that the production build did not catch.
- **Testing under constraints:** a fake HIBP transport and temporary SQLite make the full stack testable offline in under five seconds.
- **Small UX details count:** voice feedback state, mute persistence, cancellation and unsupported-browser handling make a browser speech feature usable rather than annoying.

---

## HOW TO RUN LOCALLY

**Requirements:** Python 3.12 (e.g. via `uv`), Node 18+, Chrome or Edge for the extension.

### 1. Backend

```powershell
cd backend
uv venv --python 3.12 .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- API docs: http://127.0.0.1:8000/api/docs
- Ping: http://127.0.0.1:8000/api/ping

### 2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open **http://localhost:5176** (Vite proxies `/api` to `http://127.0.0.1:8000`).

### 3. Run the tests

```powershell
cd backend
.venv\Scripts\python.exe -m pytest tests -q      # 57 passed

cd ..\frontend
npx tsc --noEmit
npm run build
```

### 4. Try the product flow

1. Register a new account with a strong master password and **save the recovery key** shown once.
2. Open **Generator**: switch between Password/Passphrase and policies (`basic`, `strong`, `paranoid`, `pin`, `custom`). The strength score updates, and with **Voice on** the browser reads the policy category and strength aloud. Use the speaker button to mute/unmute.
3. On the Dashboard, click **Load demo vault** (14 realistic accounts with weak, reused and breached passwords).
4. Open **Vault** to add, edit, reveal, copy, rotate and store 2FA secrets with live TOTP codes.
5. Open **Breach** to check a password (try `password123`) or an email; review the breach impact assessment.
6. Return to the Dashboard and click **Auto-rotate all N passwords**; review the generated replacements.
7. **Sharing**: create a time/view-limited link and open it in a private window; then revoke it.
8. **Emergency**: add a contact, create a test request, approve it (vault must be unlocked), open the contact tracking link in a private window, and view the released bundle.
9. **Security**: try 5 failed sign-ins to trigger a brute-force alert; run URLs like `http://paypal-login-secure.xyz/verify` through the phishing analyzer.
10. **Settings**: change the master password (vault is re-encrypted, a new recovery key is issued) or reset via the recovery key.
11. **Extension**: `chrome://extensions` → Developer mode → Load unpacked → select `extension/`; sign in with the API base URL and use **Fill** on a login page.

### 5. Live demo

https://sentinelvault-pearl.vercel.app

---

## NOTES FOR REVIEWER

- **Start with the live demo or local run**, then use [docs/VERIFICATION_REPORT.md](./VERIFICATION_REPORT.md) for the requirement-by-requirement evidence table.
- **Spec items fully implemented:** password generation (with voice feedback), breach detection with the exact requested message, password health, auto-rotation, secure sharing, 2FA/TOTP management, emergency access, recovery key system, encrypted cross-device sync, login anomaly detection, phishing detection, breach impact assessment.
- **Spec items with caveats (stated honestly):**
  - **Auto-fill** covers web login forms through the Chrome/Edge MV3 extension; native desktop/mobile apps are not auto-filled.
  - **Enterprise AD/LDAP integration is not implemented.** Accounts are self-contained email + master password accounts. Adding OIDC/SAML/LDAP, SCIM provisioning and organization policy controls is the main enterprise roadmap item.
  - **“AI” features are deterministic heuristics**, not trained ML/LLM models. They are fully functional, explainable and tested.
  - **Zero-knowledge nuance:** KDF and encryption run server-side in the current build; the server never stores the master password, master key or plaintext, but processes them in memory during a request. Moving Argon2id and AES-GCM into the browser (WebCrypto/WASM) for true end-to-end zero-knowledge is future work.
- **Changes made during this verification pass:** generator voice feedback, emergency request API fix, emergency approval bundle preview, removal of a duplicate import, empty-password strength feedback fix, TypeScript env typing, corrected login security copy, README accuracy updates, this document and the verification report, and the offline pytest suite (now 57 tests).
- **Post-review upgrade:** mandatory 105-second auto-logout, named generator vault saves, vault statistics/filters/favourites/bulk rotation/custom fields/password history, live refresh, command palette/keyboard shortcuts, micro-interactions, 404 page, and an About naming clarification for the WebEnoid “AI Password” brief delivered as SentinelVault. See README and the in-app About page.
- **Deployment note:** the live demo was verified with a ping/health check. The changes committed in this review appear on the live URL after Vercel deploys the latest `main` commit.

---

*© 2026 **Omprakash Suthar ([@OPBSUTHAR](https://github.com/OPBSUTHAR))** — Intern at WebEnoid (19 July 2026 – 05 September 2026).*

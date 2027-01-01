# 🛡️ SentinelVault

**AI-powered password manager with security monitoring and breach detection.**

A zero-knowledge vault (AES-256-GCM + Argon2id), a breach monitor built on the Have I Been Pwned
k-anonymity API, password-health scoring with auto-rotation, TOTP 2FA management, secure sharing,
emergency access, and login-anomaly/phishing detection — delivered as a FastAPI backend and a
React + Vite dashboard.

The whole stack runs locally with one command and deploys to Vercel as a single serverless
function serving the built SPA.

> **Naming note (WebEnoid Internship project):** WebEnoid assigned this internship project as
> **“AI Password”** (an AI-powered password manager). The delivered implementation was branded
> **SentinelVault** — it is the same project, repository, codebase and live deployment. The in-app
> **About** page includes the full brief-to-delivery mapping for reviewers.

---

## ✨ Features

| Area | What it does |
| --- | --- |
| **Password generation** | CSPRNG password & passphrase generator with policies (basic / strong / paranoid / PIN / passphrase / custom). Every explicit **Generate & save to vault** click asks for a password name (e.g. *Snapchat*) and stores the secret as an encrypted login item tagged `generated`; the generator also reads the policy category and strength aloud via the Web Speech API with a mute toggle. |
| **Vault** | Encrypted logins, cards, notes and identities with live stats (total, favourites, needs attention, 2FA ready, generated), category/search/favourites filters, sorting, quick copy, custom fields, password history (last 10), per-item strength and breach flags, TOTP codes/QR, single/bulk auto-rotation, bulk delete and quick favourite toggling. |
| **Breach detection** | "This password was found in a data breach — change it now" via the **HIBP Pwned Passwords** range API (k-anonymity: only a 5-char SHA-1 prefix ever leaves the app). Account/email lookup via the HIBP API when a key is configured, with a built-in reference catalog of famous breaches as fallback. |
| **Password health** | Per-item strength scoring (zxcvbn-style: dictionaries, keyboard walks, sequences, leetspeak, repetition) plus a vault-wide health score, reuse map, aging report and "change these now" action list. |
| **Auto-rotation** | One click rotates a single password or **all flagged accounts** to fresh 16-char secrets; vault items are re-encrypted automatically. |
| **2FA integration** | Store TOTP secrets per item, generate authenticator QR codes, and view live 6-digit codes with a countdown — RFC 6238 implemented in-house. |
| **Secure sharing** | Time-limited, view-limited share links whose encryption key is derived from the token itself — the server stores only ciphertext. |
| **Emergency access** | Trusted contacts request access; the owner (with the vault unlocked) approves and an encrypted bundle is released to the contact's tracking link. |
| **Login anomaly detection** | Every sign-in is fingerprinted (device, /16 network, hour). Alerts fire for new devices, new networks, unusual hours, brute-force bursts and "success after failures". |
| **Phishing detection** | URL analyzer for lookalike brands, suspicious TLDs, punycode, IP hosts, shorteners, lure keywords and more. |
| **Real-time UX** | Live dashboard, security alerts, sharing countdowns and vault sync refresh automatically on focus and on a 15–20 s interval; a command palette (`Ctrl/⌘ + K`), `g` navigation shortcuts, `?` shortcut help, live API latency chip and pointer spotlight keep every screen interactive. |
| **Mandatory auto-logout** | After **1 minute 45 seconds (105 s)** without activity a circular **5-to-1 termination countdown** with audio tones appears on screen, prompting re-login; at zero the vault locks, local keys are wiped and the session signs out - enforced across tabs, with a live countdown in the top bar. |
| **Encryption & crypto** | Argon2id master-key derivation, HKDF subkeys per purpose, AES-256-GCM per item with AAD binding, HMAC verifier (the password is never stored), recovery-key wrapping. |

---

## 🏗️ Architecture

```
Vault ──▶ Encryption Engine ──▶ (API) ──▶ Breach Monitor ──▶ Health Dashboard
  │            │                                          
  │            └─ Argon2id key derivation · AES-256-GCM · HKDF subkeys · TOTP (RFC 6238)
  │
  ├─ TOTP 2FA · Secure sharing · Emergency access · Auto-rotation · Login anomaly detection
```

- **Backend** — FastAPI, SQLite (WAL), python-jose JWT, argon2-cffi, cryptography.
- **Frontend** — React 18 + Vite + TypeScript, react-router, zustand, lucide-react, dark UI.
- **Serverless** — the FastAPI app becomes a single Vercel Function; the built SPA is served by the same origin, so the API base URL stays `/api`.

### Security model (short version)

1. **Master password → master key** with Argon2id (time 3, 64 MiB, parallelism 2) over a random 16-byte salt.
2. **Auth verifier** = HMAC-SHA256(master key) stored server-side — login proves key knowledge without storing the password.
3. **Per-purpose subkeys** via HKDF-SHA256 domain separation (`vault-items`, `recovery`, `emergency-bundle`, share tokens…).
4. **Every vault item** is AES-256-GCM encrypted with the item id as AAD; the server only ever sees ciphertext.
5. **The master key never touches the disk** — it lives for the browser session only and travels in an `X-SV-Key` header exactly while the vault is unlocked; the server decrypts per request and keeps nothing between requests.
6. **Recovery** wraps the master key under a 256-bit recovery key (base32, shown once). Changing the master password re-encrypts all items and issues a new recovery key.
7. **Share links** derive their encryption key from the random token via SHA-256 — ciphertext at rest, decryption happens per view.
8. **Emergency bundles** are encrypted under a key derived from the contact's request token and only built while the owner's vault is unlocked.

> Honest trade-offs are documented in code: emergency access keeps the request token server-side so the
> bundle can be built at approval time (a production system would use per-contact public keys).

---

## 🚀 Quick start (local)

Requirements: Python 3.12 (e.g. via `uv`), Node 18+.

```powershell
# 1. Backend
cd backend
uv venv --python 3.12 .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt   # or: uv pip install -r requirements.txt
copy .env.example .env                                        # adjust secrets if you like
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 2. Frontend (new terminal)
cd frontend
npm install
npm run dev        # http://localhost:5176  (proxies /api → :8000)
```

Open **http://localhost:5176**, create an account (save the recovery key!), then click
**Load demo vault** on the dashboard to populate 14 realistic accounts and watch the health
score, breach flags and rotation flow.

API reference: **http://127.0.0.1:8000/api/docs**

### Demo flow (matches the product spec)

1. Save a new password → live scorer answers *"This password is strong (92/100)"*.
2. Breach monitor → *"Your email was in a recent breach"* style checks (password & account).
3. Health dashboard → *"3 accounts using this password need changing"* (reuse map).
4. Click **Auto-rotate all** → fresh secrets generated for every flagged account.

### 🧩 Browser auto-fill extension (Chrome/Edge, MV3)

The repo ships a Manifest V3 extension in [`extension/`](./extension) that talks directly to your
own SentinelVault API — no third-party server involved.

1. Sign in to the dashboard once (so your vault has items).
2. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → pick the `extension/` folder.
3. Click the toolbar icon, confirm the API base URL (default `http://localhost:8000`), and sign in
   with the same account. The master password is used once to obtain a token plus the in-tab master
   key; only the token persists in the browser and the key is dropped when you lock.
4. On any login page, open the popup and hit **Fill** — the username/email and password fields are
   auto-filled (or use **Copy pw** for apps without a web form).

> The extension requests the item's decrypted value through the authenticated API at the moment you
> click Fill, so nothing is cached in the browser.

---

## 🔌 API overview (all under `/api`)

- `POST /auth/register|login|unlock|lock|change-password|recovery`, `GET /auth/me`
- `GET|POST /vault/items`, `GET|PUT|DELETE /vault/items/{id}`, `POST /vault/items/{id}/favorite`, `POST /vault/rotate`, `GET /vault/health`, `GET /vault/items/{id}/totp`, `POST /vault/seed-demo`
- `POST /tools/strength|generate|phishing|totp/code|totp/verify|totp/generate|totp/qr`, `GET /tools/policies`
- `POST /security/check-password|check-email`, `GET /security/events|alerts|summary`, `POST /security/alerts/{id}/read`
- `POST|GET /shares`, `DELETE /shares/{id}`, `GET /shares/view/{token}` *(public)*
- `GET|POST /emergency/contacts`, `DELETE /emergency/contacts/{id}`, `POST /emergency/request` *(public)*, `GET /emergency/check/{token}` *(public)*, `GET /emergency/requests`, `POST /emergency/requests/{id}/decide`
- `GET /dashboard` — aggregate for the home page
- `GET /api/docs` — OpenAPI UI

---

## 📚 Documentation

- [Developer Notes & Overview](./docs/DEVELOPER_NOTES.md) — WebEnoid Internship submission document for SentinelVault.
- [Verification Report](./docs/VERIFICATION_REPORT.md) — spec-by-spec verification matrix, test evidence, fixes made during verification, and known gaps.

---

## 🧪 Verification

Automated backend test suite (57 tests, fully offline with a deterministic HIBP stand-in):

```powershell
cd backend
python -m pytest tests -q        # 57 passed
```

Coverage: Argon2id/AES-256-GCM/recovery-key/TOTP crypto vectors, generator policies and strength
analyzer, HIBP k-anonymity parsing/fallback/impact assessment, health/reuse/breach/staleness scoring,
auto-rotation, sharing expiry/view-limit/revocation, emergency request → approval → bundle release,
login-anomaly rules, phishing URL heuristics, vault CRUD with custom fields/password history/favourite
endpoint, change-password/recovery re-encryption, and client-carried encrypted sync backup/restore
(including the `account_not_synced` 409 self-heal path).

Frontend verification:

```powershell
cd frontend
npx tsc --noEmit
npm run build
```

Live checks (1 Jan 2027): the HIBP range API responded and `password123` has 52,373,976 recorded
occurrences; `GET https://sentinelvault-pearl.vercel.app/api/ping` returned
`200 {"status":"ok","app":"SentinelVault"}`.

See [docs/VERIFICATION_REPORT.md](./docs/VERIFICATION_REPORT.md) for the full spec matrix, fixes made
during verification, and known gaps.

---

## ☁️ Deployment

Deployed on Vercel as a single serverless FastAPI function (`index.py` entrypoint) with the React SPA
built by `vercel.json`'s build command and served from the same origin (`/api` stays relative).

Serverless notes: each function instance keeps its own disposable `/tmp` SQLite, so the browser holds
a client-carried, end-to-end encrypted backup of your vault (ciphertext only) and transparently re-seeds
any fresh instance it lands on via `/api/sync/backup` and `/api/sync/restore`. Authentication is fully
stateless — a JWT plus a per-request master-key header — so requests can hit any instance (cold start,
new deploy, different region) without logging you out.

---

## 🌐 Live Demo

**https://sentinelvault-pearl.vercel.app** — deployed on Vercel as a single FastAPI serverless function that also serves the React build.

- Register a fresh account on the live site — Argon2id key derivation and AES-256-GCM encryption run server-side for each request in the cloud.
- The demo database lives on ephemeral `/tmp` storage and each serverless instance is independent; the app keeps an encrypted backup of your vault in your browser and restores it to whichever instance serves the request, so your account works across cold starts and instances. (For irreplaceable secrets, still use a production vault.)
- Auth is stateless: a JWT plus a per-request master-key header — no sessions to lose on deploys or cold starts. Lock the vault any time to drop the key.
- Breach checks call the live HIBP k-anonymity API from the deployment (`password123` → 52,373,976 hits when checked on 1 Jan 2027).
- The auto-fill extension is local-only: load it unpacked from `extension/` and point it at the live URL.

## ⚠️ Notes & limitations

- Auth is stateless by design (no server session store): the token is a signed JWT and the master key stays client-side, presented per request as `X-SV-Key` only while unlocked. A production hardening pass would add device pairing, WebAuthn and rate limiting.
- **Auto-logout is client-enforced:** the 105-second inactivity timeout shows a 5-second circular countdown with Web Audio tones, then locks the vault, clears the master key and signs out in every open tab; a production server should also enforce short-lived tokens/revocation because a copied JWT remains valid until expiry.
- **Command palette / shortcuts:** `Ctrl/⌘ + K` opens navigation and actions, `g` then `d v g b s h e t a` jumps between pages, `/` focuses vault search, `?` shows shortcut help and `Esc` closes dialogs. The sidebar becomes a slide-in drawer on screens up to 900 px.
- **KDF trust note:** in the current architecture the master password is sent over TLS to the API for Argon2id derivation at register/login/unlock, and the derived master key travels per request in `X-SV-Key`. The server never stores the password, master key or plaintext, but it processes them in memory while serving a request. True client-side zero-knowledge (WebCrypto/WASM KDF + client-side encryption) is future work.
- **AI is heuristic:** password pattern analysis, breach-impact assessment, login-anomaly detection and phishing detection are deterministic rule/heuristic engines (zxcvbn-style scoring, security rules, URL heuristics). No LLM or trained ML model is bundled.
- **Enterprise SSO (AD/LDAP/SAML/OIDC) is not implemented** — accounts are self-contained email + master password accounts.
- **Auto-fill is web-only:** the MV3 extension fills login forms in Chrome/Edge; native desktop and mobile apps are not auto-filled (use Copy).
- The Vercel demo uses ephemeral `/tmp` SQLite and a demo fallback JWT secret in `index.py`; set `JWT_SECRET` for any real deployment.
- Live account-breach lookups require a paid HIBP API key (the password range API is free).
- HTTPS should terminate in front of the API in production.

## 📄 License

MIT — see [LICENSE](./LICENSE).

---

© 2026 **Omprakash Suthar ([@OPBSUTHAR](https://github.com/OPBSUTHAR))** — **Intern at WebEnoid**.
Built during the WebEnoid Internship (19 July 2026 – 05 September 2026).

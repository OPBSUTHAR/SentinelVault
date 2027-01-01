import {
  AlertTriangle, Award, Brain, Briefcase, Calendar, CheckCircle2, Code2, Database,
  ExternalLink, FileCheck2, Github, Globe, KeyRound, Layers, LifeBuoy, Lock, Puzzle, Radar,
  RefreshCw, Server, Share2, ShieldAlert, ShieldCheck, Siren, Sparkles, TimerReset, Wand2,
} from 'lucide-react'
import { Badge, Card } from '../components/ui'

const REPO_URL = 'https://github.com/OPBSUTHAR/SentinelVault'
const GITHUB_URL = 'https://github.com/OPBSUTHAR'
const LIVE_URL = 'https://sentinelvault-pearl.vercel.app'

const FEATURES = [
  {
    icon: KeyRound,
    title: 'Encrypted vault',
    desc: 'Store logins, cards, notes and identities with search, category/favourite filters, sorting, favourites, reveal/copy, custom fields, password history, multi-select bulk rotation/deletion, TOTP and per-item strength feedback. Every item is AES-256-GCM encrypted with its record id bound as AAD.',
  },
  {
    icon: Wand2,
    title: 'Password generator + naming + voice feedback',
    desc: 'CSPRNG passwords and passphrases with basic, strong, paranoid, PIN and custom policies, live strength scoring, spoken policy/strength feedback (with a remembered mute toggle), and an optional name box (e.g. “Snapchat”) — every click on Generate & save stores the new password encrypted in your vault under that name.',
  },
  {
    icon: Radar,
    title: 'Breach monitoring',
    desc: 'Have I Been Pwned Pwned Passwords range API with k-anonymity — only a 5-character SHA-1 prefix ever leaves the app. Includes account/email breach checks, a reference catalog fallback and breach-impact assessment.',
  },
  {
    icon: ShieldCheck,
    title: 'Health dashboard & auto-rotation',
    desc: 'Vault-wide 0–100 score and A–F grade with reuse, weak, breached and stale-password detection, per-account issue explanations, a “change these now” list and one-click rotation for one item or all flagged accounts.',
  },
  {
    icon: Share2,
    title: 'Secure sharing',
    desc: 'Time-limited, view-limited and revocable share links. The encryption key is derived from the random share token itself, so the server only stores ciphertext and logs each view.',
  },
  {
    icon: TimerReset,
    title: 'TOTP 2FA management',
    desc: 'Store TOTP secrets per vault item, generate otpauth:// URIs and QR codes, and view live 6-digit codes with a countdown. In-house RFC 6238 implementation verified against the RFC test vector.',
  },
  {
    icon: Siren,
    title: 'Emergency access',
    desc: 'Trusted contacts request access from a public page; the owner approves (with the vault unlocked) or denies; approval releases an encrypted snapshot that only the contact’s tracking token can decrypt.',
  },
  {
    icon: ShieldAlert,
    title: 'Security monitoring',
    desc: 'Rule-based login anomaly detection (new device, new network, unusual hour, brute-force bursts, success after failures) and an explainable phishing URL analyzer for lookalike brands, punycode, shady TLDs, shorteners and more.',
  },
  {
    icon: LifeBuoy,
    title: 'Recovery key system',
    desc: 'A 256-bit recovery key wraps the master key. Forgot your master password? Recovery unwraps the old key, re-encrypts every vault item under a new master key and rotates the recovery key.',
  },
  {
    icon: Puzzle,
    title: 'Browser auto-fill extension',
    desc: 'Manifest V3 Chrome/Edge extension that signs in against your own SentinelVault API, lists vault items and fills username/email + password into web login forms on demand. Native apps are not auto-filled.',
  },
  {
    icon: RefreshCw,
    title: 'Encrypted serverless sync',
    desc: 'Because Vercel functions have ephemeral storage, the browser keeps a client-carried encrypted backup of ciphertexts and transparently re-seeds any fresh serverless instance (including 409 self-heal and retry).',
  },
  {
    icon: Lock,
    title: 'Mandatory 105-second auto-logout',
    desc: 'If you leave the app unattended, after 1 minute 45 seconds of inactivity a round clock-style 5-to-1 countdown with audio tones appears on screen, prompting you to sign in again. At zero the vault locks, the master key is wiped from memory and you are signed out everywhere in that browser.',
  },
  {
    icon: FileCheck2,
    title: 'Tests, verification & docs',
    desc: 'Offline pytest tests cover crypto, generator, strength, breach, health, security services, sharing, emergency access, vault history/favourites, API flows and sync. TypeScript type-check, production Vite build, Developer Notes and a Verification Report.',
  },
]

const STACK = [
  { icon: Code2, title: 'Frontend', desc: 'React 18, TypeScript, Vite 5, React Router 6, Zustand, Axios, Lucide React, custom CSS dark theme' },
  { icon: Server, title: 'Backend', desc: 'Python 3.12, FastAPI, Pydantic 2, Uvicorn, REST API under /api with OpenAPI docs at /api/docs' },
  { icon: Lock, title: 'Cryptography', desc: 'Argon2id key derivation, HMAC-SHA256 verifier, HKDF-SHA256 subkeys, AES-256-GCM + AAD, recovery-key wrapping, RFC 6238 TOTP' },
  { icon: Database, title: 'Storage', desc: 'SQLite in WAL mode for users, encrypted items, shares, alerts, emergency requests and audit/rotation events' },
  { icon: Globe, title: 'Browser extension', desc: 'Manifest V3, vanilla JS, chrome.storage.local/session, content script with native value setters for web forms' },
  { icon: Layers, title: 'Deployment', desc: 'Vercel single serverless FastAPI function (index.py) serving the built SPA and API from one origin' },
]

const TIMELINE = [
  {
    when: '19 – 25 July 2026',
    what: 'Onboarding, requirement analysis, repository setup, UI/UX planning and system architecture for the vault, encryption engine, auto-fill, breach monitor and health dashboard.',
  },
  {
    when: '26 July – 10 August 2026',
    what: 'Built the FastAPI backend and SQLite schema, then the cryptographic engine: Argon2id, HMAC verifier, HKDF subkeys, AES-256-GCM with AAD, recovery-key wrapping, plus auth and vault APIs.',
  },
  {
    when: '11 – 25 August 2026',
    what: 'Developed the React/TypeScript dashboard (vault, generator with voice feedback, breach monitor, health, sharing, emergency, security, settings), TOTP 2FA, heuristic anomaly and phishing engines, and the Manifest V3 extension.',
  },
  {
    when: '26 August – 05 September 2026',
    what: 'Completed client-carried encrypted backup sync, the 55-test offline pytest suite, bug fixes found during verification, TypeScript type-checking, production build, documentation and Vercel deployment.',
  },
]

export default function AboutPage() {
  return (
    <div className="grid" style={{ gap: 18 }}>
      {/* Hero */}
      <div className="card about-hero">
        <div className="row" style={{ gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="about-hero-icon"><ShieldCheck size={30} /></div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="row wrap" style={{ gap: 8, marginBottom: 8 }}>
              <Badge tone="info">WebEnoid Internship Project</Badge>
              <Badge tone="ok">Live &amp; deployed</Badge>
              <Badge tone="low">Solo full-stack build</Badge>
            </div>
            <h1 className="about-title">Sentinel<span>Vault</span></h1>
            <p className="about-lead">
              An AI-powered password manager with security monitoring and breach detection — built as my
              WebEnoid internship project by <strong>Omprakash Suthar (@OPBSUTHAR)</strong>, Intern at WebEnoid.
              It combines an encrypted vault, a CSPRNG generator with spoken feedback, HIBP k-anonymity breach
              checks, password-health scoring and auto-rotation, secure sharing, TOTP 2FA, emergency access,
              login-anomaly and phishing detection, a Manifest V3 auto-fill extension and a FastAPI backend
              deployed serverless on Vercel.
            </p>
            <div className="row wrap" style={{ gap: 8, marginTop: 14 }}>
              <a className="btn sm" href={LIVE_URL} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Live demo</a>
              <a className="btn ghost sm" href={REPO_URL} target="_blank" rel="noreferrer"><Github size={13} /> GitHub repository</a>
              <a className="btn ghost sm" href={GITHUB_URL} target="_blank" rel="noreferrer"><Github size={13} /> @OPBSUTHAR</a>
            </div>
          </div>
        </div>
      </div>

      {/* Project explanation */}
      <Card title="What is SentinelVault?" sub="A full-stack password manager built around the flow Vault → Encryption Engine → Auto-fill → Breach Monitor → Health Dashboard">
        <div className="about-list">
          <p style={{ margin: '0 0 10px', color: 'var(--muted)', lineHeight: 1.7 }}>
            SentinelVault keeps every saved credential encrypted at rest and wraps security monitoring around the
            vault. Users unlock a personal vault with a master password; keys are derived with <b>Argon2id</b> and
            every item is protected with <b>AES-256-GCM</b>. Around that core it adds a breach monitor backed by
            the Have I Been Pwned range API, a password-health score with one-click auto-rotation, secure expiring
            share links, RFC 6238 TOTP codes, emergency access for trusted contacts, rule-based login anomaly and
            phishing detection, a recovery-key system, encrypted backup sync for serverless hosting and a
            Chrome/Edge auto-fill extension. The live demo runs at{' '}
            <a href={LIVE_URL} target="_blank" rel="noreferrer">sentinelvault-pearl.vercel.app</a>.
          </p>
        </div>
        <div className="grid cols-2" style={{ marginTop: 4 }}>
          {FEATURES.map((f) => (
            <div key={f.title} className="about-feature">
              <f.icon size={18} className="icon" />
              <div>
                <div className="title">{f.title}</div>
                <div className="desc">{f.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Naming clarification: WebEnoid brief title vs unique product name */}
      <Card
        title="Why is it called SentinelVault? (WebEnoid brief: “AI Password”)"
        sub="Same project, same repository, same live deployment — only the product name was made unique"
        action={<Badge tone="warn">Naming clarification</Badge>}
      >
        <div className="naming-note">
          <p style={{ margin: '0 0 10px', color: 'var(--muted)', lineHeight: 1.7 }}>
            <b>WebEnoid assigned this internship project as an “AI Password” (AI-powered password manager).</b>{' '}
            I chose to brand and ship my implementation under the unique product name <b>SentinelVault</b>. It is the
            exact same project described in my WebEnoid internship submission — the repository is{' '}
            <a href={REPO_URL} target="_blank" rel="noreferrer">github.com/OPBSUTHAR/SentinelVault</a> and the submitted live demo is{' '}
            <a href={LIVE_URL} target="_blank" rel="noreferrer">sentinelvault-pearl.vercel.app</a>. If a reviewer sees
            “AI Password” on the assignment brief and “SentinelVault” on the live site or GitHub, they are the same deliverable.
          </p>
          <div className="brief-map">
            <div className="brief-row"><span className="brief-need">AI password / password generator</span><span className="brief-arrow">→</span><span>CSPRNG generator with policy presets, live strength analysis, voice feedback and named saves into the vault</span></div>
            <div className="brief-row"><span className="brief-need">Secure password vault</span><span className="brief-arrow">→</span><span>SentinelVault encrypted vault: logins, cards, notes, identities, custom fields, password history, favourites and TOTP 2FA</span></div>
            <div className="brief-row"><span className="brief-need">Breach detection &amp; security monitoring</span><span className="brief-arrow">→</span><span>Have I Been Pwned k-anonymity checks, health scoring, auto-rotation, login anomaly alerts and phishing URL analysis</span></div>
            <div className="brief-row"><span className="brief-need">Auto-fill &amp; accessibility</span><span className="brief-arrow">→</span><span>Manifest V3 Chrome/Edge extension, command palette (Ctrl/⌘+K), keyboard shortcuts and live auto-refreshing pages</span></div>
            <div className="brief-row"><span className="brief-need">Sharing, recovery &amp; safety</span><span className="brief-arrow">→</span><span>Expiring share links, emergency access, recovery keys, encrypted sync for serverless hosting and mandatory 1m 45s auto-logout</span></div>
          </div>
          <div className="alert-item" style={{ marginTop: 12, borderLeftColor: 'var(--info)' }}>
            <div className="msg">
              In short: <b>SentinelVault is my unique name for the WebEnoid “AI Password” project.</b> Nothing was
              swapped or replaced — the feature set maps directly to the brief and extends it with additional hardening and polish.
            </div>
          </div>
        </div>
      </Card>

      {/* Architecture + security */}
      <div className="grid cols-2">
        <Card title="Architecture & tech stack" sub="How the pieces fit together">
          <div className="grid" style={{ gap: 10 }}>
            {STACK.map((s) => (
              <div key={s.title} className="about-feature">
                <s.icon size={17} className="icon" />
                <div>
                  <div className="title">{s.title}</div>
                  <div className="desc">{s.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Security model & honest notes" sub="What is implemented and what has limits">
          <ul className="about-list">
            <li><b>Key hierarchy:</b> Argon2id derives a 32-byte master key from a random salt; only an HMAC-SHA256 verifier and a recovery-key-wrapped copy of the master key are stored — never the master password or plaintext.</li>
            <li><b>Per-purpose subkeys:</b> HKDF-SHA256 separates vault-item, emergency-bundle and recovery purposes; each item is AES-256-GCM encrypted with its id as AAD.</li>
            <li><b>Stateless auth:</b> a signed JWT plus a per-request <code className="mono">X-SV-Key</code> header while the vault is unlocked; the server keeps no session state between requests.</li>
            <li><b>KDF trust note:</b> Argon2id derivation and encryption currently run server-side per request over TLS. Nothing is stored beyond ciphertext and key verifiers, but true browser-side zero-knowledge (WebCrypto/WASM KDF) is future work.</li>
            <li><b>“AI” is heuristic:</b> password pattern analysis, breach-impact assessment, login-anomaly detection and phishing URL analysis are deterministic, explainable rule engines — not LLM or trained ML models.</li>
            <li><b>Auto-fill is web-only:</b> the MV3 extension fills Chrome/Edge login forms; native desktop and mobile apps are not auto-filled.</li>
            <li><b>Enterprise SSO:</b> AD/LDAP/SAML/OIDC and organisation tenancy are not implemented — accounts are self-contained email + master-password accounts.</li>
            <li><b>Serverless demo caveat:</b> Vercel functions use ephemeral <code className="mono">/tmp</code> SQLite; the browser’s encrypted backup sync re-seeds fresh instances. Live account-breach lookups need a paid HIBP API key (the password range API is free).</li>
            <li><b>Inactivity protection:</b> after 1 minute 45 seconds without interaction a circular 5-second termination countdown with audio tones appears on screen; at zero the app locks the vault, clears the master key and signs out. Activity is tracked across tabs via a shared deadline; closing the tab and returning later does not bypass the timeout.</li>
            <li><b>Generator saves:</b> explicit Generate &amp; save clicks store the generated password as an encrypted login item tagged <code className="mono">generated</code> with the name you enter; option previews are not silently saved.</li>
          </ul>
        </Card>
      </div>

      {/* WebEnoid internship and role */}
      <Card
        title="My work with WebEnoid"
        sub="Omprakash Suthar (@OPBSUTHAR) — Intern at WebEnoid, 19 July 2026 – 05 September 2026"
        action={<Badge tone="info"><Briefcase size={12} /> Internship</Badge>}
      >
        <div className="row wrap" style={{ gap: 12, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <p style={{ margin: '0 0 10px', color: 'var(--muted)', lineHeight: 1.7 }}>
              I built SentinelVault as my project during the <b>WebEnoid Internship</b> (19 July 2026 – 05 September
              2026), working as a solo full-stack developer. I owned the entire delivery: requirements analysis and
              architecture, the cryptographic engine and FastAPI backend, the React/TypeScript dashboard, the
              Manifest V3 browser extension, the automated test suite, verification fixes, documentation and the
              Vercel deployment. The project was submitted through WebEnoid’s internship portal with a cumulative
              work report, source archive and live demo link, and received a 5.0 rating.
            </p>
            <div className="about-meta">
              <div className="item">
                <div className="label"><Calendar size={11} style={{ verticalAlign: '-1px' }} /> Duration</div>
                <div className="value">19 July – 05 September 2026</div>
              </div>
              <div className="item">
                <div className="label"><Briefcase size={11} style={{ verticalAlign: '-1px' }} /> Role</div>
                <div className="value">Solo Full-Stack Developer</div>
              </div>
              <div className="item">
                <div className="label"><Award size={11} style={{ verticalAlign: '-1px' }} /> Internship rating</div>
                <div className="value">5.0 · WebEnoid Internship</div>
              </div>
              <div className="item">
                <div className="label"><Github size={11} style={{ verticalAlign: '-1px' }} /> Credit</div>
                <div className="value">Omprakash Suthar (@OPBSUTHAR)</div>
              </div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <div className="row" style={{ gap: 8, marginBottom: 8 }}>
            <Sparkles size={15} style={{ color: 'var(--accent)' }} />
            <b style={{ fontSize: 13.5 }}>Internship timeline & contributions</b>
          </div>
          <ul className="about-timeline">
            {TIMELINE.map((t) => (
              <li key={t.when}>
                <div className="when">{t.when}</div>
                <div className="what">{t.what}</div>
              </li>
            ))}
          </ul>
        </div>

        <div className="alert-item" style={{ marginTop: 16, borderLeftColor: 'var(--ok)' }}>
          <div className="row" style={{ gap: 8 }}>
            <CheckCircle2 size={16} style={{ color: 'var(--ok)' }} />
            <b>Outcome</b>
          </div>
          <div className="msg" style={{ marginTop: 6 }}>
            Delivered a complete, tested and publicly deployed full-stack password manager with source code,
            55 automated tests, documentation and a browser extension — produced and submitted during the
            WebEnoid Internship. Project, code, documentation and deployment by Omprakash Suthar (@OPBSUTHAR),
            Intern at WebEnoid.
          </div>
        </div>
      </Card>

      {/* What the AI/generator pieces do — extra clarity */}
      <div className="grid cols-2">
        <Card title="Product features & real-time UX at a glance">
          <ul className="about-list">
            <li><b>Password generation:</b> CSPRNG secrets with policy presets, live scoring, spoken strength/policy feedback and an optional service name box — each Generate &amp; save stores the password in your encrypted vault and shows a saved confirmation + recent list.</li>
            <li><b>Vault upgrades:</b> live stats strip, favourites-only filter, sort modes, search focus with <code className="mono">/</code>, quick copy username/password, custom fields, previous-password history, multi-select bulk rotate/delete and 20-second silent refresh.</li>
            <li><b>Real-time monitoring:</b> dashboard, security alerts/activity, sharing countdowns and vault sync refresh silently on a timer and whenever the tab regains focus, with visible freshness indicators and API latency chip.</li>
            <li><b>Always-on protection:</b> mandatory 1 minute 45 second inactivity auto-logout with a circular 5-second on-screen termination clock and audio tones, master-key wipe and cross-tab lock; breach detection via HIBP k-anonymity, health scoring, auto-rotation, anomaly alerts and phishing URL analysis.</li>
            <li><b>Sharing, 2FA &amp; access:</b> token-derived expiring share links, TOTP secrets/QR/live codes, emergency access bundles and recovery-key unlock that re-encrypts the whole vault.</li>
            <li><b>Keyboard &amp; micro-interactions:</b> <code className="mono">Ctrl/⌘+K</code> command palette, <code className="mono">g</code> then <code className="mono">d v g b s h e t a</code> navigation, <code className="mono">?</code> shortcut help, <code className="mono">/</code> vault search, <code className="mono">Esc</code> to close, plus cursor spotlight and responsive mobile navigation drawer.</li>
          </ul>
        </Card>
        <Card title="Quick links">
          <div className="grid" style={{ gap: 10 }}>
            <a className="about-feature" href={REPO_URL} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
              <Github size={18} className="icon" />
              <div>
                <div className="title">GitHub — OPBSUTHAR/SentinelVault</div>
                <div className="desc">Source code, README, Developer Notes and Verification Report.</div>
              </div>
            </a>
            <a className="about-feature" href={LIVE_URL} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
              <Globe size={18} className="icon" />
              <div>
                <div className="title">Live demo — sentinelvault-pearl.vercel.app</div>
                <div className="desc">Deployed as a single Vercel serverless FastAPI function serving the React SPA.</div>
              </div>
            </a>
            <a className="about-feature" href={GITHUB_URL} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
              <Brain size={18} className="icon" />
              <div>
                <div className="title">Omprakash Suthar (@OPBSUTHAR)</div>
                <div className="desc">Full-stack developer — WebEnoid Internship, 19 July 2026 – 05 September 2026.</div>
              </div>
            </a>
            <div className="about-feature">
              <AlertTriangle size={18} className="icon" />
              <div>
                <div className="title">Use the demo responsibly</div>
                <div className="desc">The Vercel demo uses ephemeral storage and encrypted browser-side backup sync; don’t store irreplaceable production secrets in it.</div>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}

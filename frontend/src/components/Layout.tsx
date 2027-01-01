import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, KeyRound, Wand2, ShieldAlert, Radar, Share2, Siren, Settings as SettingsIcon,
  Lock, Unlock, LogOut, Bell, ShieldCheck, Info, Menu, Search, Timer, Wifi, WifiOff,
  Keyboard, Github, ExternalLink,
} from 'lucide-react'
import { AuthApi, SecurityApi, SyncApi, SystemApi, setMasterKey } from '../api'
import { useAuth } from '../store'
import { Spinner } from './ui'
import Footer from './Footer'
import CommandPalette, { PaletteAction, ShortcutHelp } from './CommandPalette'

const NAV = [
  { section: 'Vault' },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/vault', label: 'My Vault', icon: KeyRound },
  { to: '/generator', label: 'Generator', icon: Wand2 },
  { section: 'Monitoring' },
  { to: '/breach', label: 'Breach Monitor', icon: Radar },
  { to: '/security', label: 'Security & Alerts', icon: ShieldAlert },
  { section: 'Access' },
  { to: '/sharing', label: 'Secure Sharing', icon: Share2 },
  { to: '/emergency', label: 'Emergency Access', icon: Siren },
  { section: 'Account' },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
  { to: '/about', label: 'About', icon: Info },
]

/** Mandatory idle auto-logout window: 1 minute 45 seconds. */
const AUTO_LOGOUT_MS = 105_000
const AUTO_LOGOUT_KEY = 'sv_autologout_at'

const GOTO: Record<string, string> = {
  d: '/', v: '/vault', g: '/generator', b: '/breach', s: '/security',
  h: '/sharing', e: '/emergency', t: '/settings', a: '/about',
}

const GITHUB_URL = 'https://github.com/OPBSUTHAR/SentinelVault'
const LIVE_URL = 'https://sentinelvault-pearl.vercel.app'

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || !el.tagName) return false
  const tag = el.tagName.toUpperCase()
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

export default function Layout() {
  const { user, unlocked, setUnlocked, logout, setUser } = useAuth()
  const navigate = useNavigate()
  const [unread, setUnread] = useState(0)
  const [checking, setChecking] = useState(true)
  const [mobileNav, setMobileNav] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [remaining, setRemaining] = useState(AUTO_LOGOUT_MS)
  const [live, setLive] = useState<{ status: 'checking' | 'online' | 'offline'; latency: number | null }>({
    status: 'checking',
    latency: null,
  })

  const deadlineRef = useRef(0)
  const lastTouchRef = useRef(0)
  const loggingOutRef = useRef(false)
  const gPrefixRef = useRef(0)
  const glowRef = useRef<HTMLDivElement>(null)

  const handleLock = useCallback(async () => {
    try {
      await AuthApi.lock()
    } catch {}
    setMasterKey(null)
    setUnlocked(false)
  }, [setUnlocked])

  const handleLogout = useCallback(() => {
    setMasterKey(null)
    logout()
    navigate('/login', { replace: true })
  }, [logout, navigate])

  const autoLogout = useCallback(() => {
    if (loggingOutRef.current) return
    loggingOutRef.current = true
    // clear local state immediately; the server token is short-lived and the master key is gone
    void AuthApi.lock().catch(() => {})
    setMasterKey(null)
    try {
      sessionStorage.setItem('sv_auto_logout', '1')
    } catch {
      /* ignore storage restrictions */
    }
    logout()
    navigate('/login', { replace: true })
  }, [logout, navigate])

  // Boot: restore encrypted backup on serverless instances + load account state.
  useEffect(() => {
    const boot = async () => {
      try {
        const backup = SyncApi.readBackup()
        if (backup && localStorage.getItem('sv_token')) {
          try {
            await SyncApi.restore(backup.bundle)
          } catch {
            /* account already present on this instance — fine */
          }
        }
        const d = await AuthApi.me()
        setUser(d.user)
        setUnlocked(!!d.unlocked)
      } catch {
        /* invalid token handled by the api interceptor */
      } finally {
        setChecking(false)
      }
    }
    boot()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live unread-alert count.
  useEffect(() => {
    const load = () => SecurityApi.alerts(1, true).then((d) => setUnread(d.unread)).catch(() => {})
    load()
    const t = window.setInterval(load, 15_000)
    window.addEventListener('focus', load)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('focus', load)
    }
  }, [unlocked])

  // Live API connectivity + latency.
  useEffect(() => {
    let cancelled = false
    const check = async () => {
      const start = performance.now()
      try {
        await SystemApi.ping()
        if (!cancelled) {
          setLive({ status: 'online', latency: Math.max(1, Math.round(performance.now() - start)) })
        }
      } catch {
        if (!cancelled) setLive((s) => ({ ...s, status: 'offline', latency: null }))
      }
    }
    check()
    const id = window.setInterval(check, 15_000)
    window.addEventListener('focus', check)
    return () => {
      cancelled = true
      window.clearInterval(id)
      window.removeEventListener('focus', check)
    }
  }, [])

  // Mandatory 1m45s idle auto-logout, shared across tabs via localStorage.
  useEffect(() => {
    let stored = 0
    try {
      stored = Number(localStorage.getItem(AUTO_LOGOUT_KEY) || 0)
    } catch {
      stored = 0
    }
    const initial = stored && stored > Date.now() ? stored : Date.now() + AUTO_LOGOUT_MS
    deadlineRef.current = initial
    try {
      localStorage.setItem(AUTO_LOGOUT_KEY, String(initial))
    } catch {
      /* ignore */
    }
    setRemaining(Math.max(0, initial - Date.now()))

    const onActivity = () => {
      if (loggingOutRef.current) return
      const now = Date.now()
      if (now - lastTouchRef.current < 700) return
      lastTouchRef.current = now
      const next = now + AUTO_LOGOUT_MS
      deadlineRef.current = next
      try {
        localStorage.setItem(AUTO_LOGOUT_KEY, String(next))
      } catch {
        /* ignore */
      }
    }

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart']
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }))

    const tick = window.setInterval(() => {
      let dl = deadlineRef.current
      try {
        const shared = Number(localStorage.getItem(AUTO_LOGOUT_KEY) || 0)
        if (shared && shared !== dl) {
          dl = shared
          deadlineRef.current = shared
        }
      } catch {
        /* ignore */
      }
      const left = Math.max(0, dl - Date.now())
      setRemaining(left)
      if (left <= 0) autoLogout()
    }, 250)

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onActivity))
      window.clearInterval(tick)
    }
  }, [autoLogout])

  // Keep tabs in sync: logout in one tab signs out the others; activity extends deadlines.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'sv_token' && !e.newValue) {
        setMasterKey(null)
        logout()
        navigate('/login', { replace: true })
      }
      if (e.key === AUTO_LOGOUT_KEY && e.newValue) {
        const dl = Number(e.newValue)
        if (dl) deadlineRef.current = dl
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [logout, navigate])

  // Pointer spotlight + cursor glow micro-interaction.
  useEffect(() => {
    let raf = 0
    let last: PointerEvent | null = null
    const apply = () => {
      raf = 0
      if (!last) return
      const x = last.clientX
      const y = last.clientY
      if (glowRef.current) glowRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
      const target = last.target as Element | null
      const el = target?.closest?.('.card, .btn, .about-feature, .cmd-trigger, .tab') as HTMLElement | null
      if (el) {
        const r = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${x - r.left}px`)
        el.style.setProperty('--my', `${y - r.top}px`)
      }
    }
    const onMove = (e: PointerEvent) => {
      last = e
      if (!raf) raf = window.requestAnimationFrame(apply)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])

  // Global keyboard shortcuts: Ctrl/Cmd+K palette, ? help, g+<key> navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
        return
      }
      if (e.key === 'Escape') {
        setMobileNav(false)
        return
      }
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '?') {
        e.preventDefault()
        setHelpOpen(true)
        return
      }
      const key = e.key.toLowerCase()
      if (key === 'g') {
        gPrefixRef.current = Date.now()
        return
      }
      if (gPrefixRef.current && Date.now() - gPrefixRef.current < 900) {
        const to = GOTO[key]
        gPrefixRef.current = 0
        if (to) {
          e.preventDefault()
          setMobileNav(false)
          navigate(to)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  const totalSec = Math.max(0, Math.ceil(remaining / 1000))
  const countdown = `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`
  const timeoutWarn = remaining <= 15_000

  const paletteActions: PaletteAction[] = [
    { id: 'nav-dashboard', label: 'Dashboard', hint: 'Vault health overview', keywords: 'home health', icon: LayoutDashboard, section: 'Navigate', run: () => navigate('/') },
    { id: 'nav-vault', label: 'My Vault', hint: 'All encrypted items', keywords: 'passwords items cards notes identity', icon: KeyRound, section: 'Navigate', run: () => navigate('/vault') },
    { id: 'nav-generator', label: 'Password Generator', hint: 'Generate, voice feedback and save to vault', keywords: 'generate password passphrase voice', icon: Wand2, section: 'Navigate', run: () => navigate('/generator') },
    { id: 'nav-breach', label: 'Breach Monitor', hint: 'HIBP k-anonymity checks', keywords: 'hibp leaked email password', icon: Radar, section: 'Navigate', run: () => navigate('/breach') },
    { id: 'nav-security', label: 'Security & Alerts', hint: 'Alerts, activity log, phishing detector', keywords: 'alerts phishing anomaly', icon: ShieldAlert, section: 'Navigate', run: () => navigate('/security') },
    { id: 'nav-sharing', label: 'Secure Sharing', hint: 'Expiring and view-limited links', keywords: 'share link', icon: Share2, section: 'Navigate', run: () => navigate('/sharing') },
    { id: 'nav-emergency', label: 'Emergency Access', hint: 'Trusted contacts and recovery bundles', keywords: 'trusted contact emergency', icon: Siren, section: 'Navigate', run: () => navigate('/emergency') },
    { id: 'nav-settings', label: 'Settings', hint: 'Account, master password, recovery key', keywords: 'account password recovery', icon: SettingsIcon, section: 'Navigate', run: () => navigate('/settings') },
    { id: 'nav-about', label: 'About SentinelVault', hint: 'Project story, WebEnoid brief and credits', keywords: 'about webenoid naming story', icon: Info, section: 'Navigate', run: () => navigate('/about') },
    { id: 'act-lock', label: 'Lock vault now', hint: 'Clear the master key from this tab', keywords: 'lock secure', icon: Lock, section: 'Actions', run: () => { void handleLock() } },
    { id: 'act-help', label: 'Keyboard shortcuts', hint: 'Show the interaction guide', keywords: 'keys shortcuts help', icon: Keyboard, section: 'Actions', run: () => setHelpOpen(true) },
    { id: 'ext-live', label: 'Open live demo', hint: LIVE_URL, keywords: 'vercel demo live', icon: ExternalLink, section: 'Links', run: () => window.open(LIVE_URL, '_blank', 'noopener,noreferrer') },
    { id: 'ext-github', label: 'Open GitHub repository', hint: 'github.com/OPBSUTHAR/SentinelVault', keywords: 'github source code', icon: Github, section: 'Links', run: () => window.open(GITHUB_URL, '_blank', 'noopener,noreferrer') },
    { id: 'act-logout', label: 'Sign out', hint: 'End this session', keywords: 'logout exit', icon: LogOut, section: 'Actions', run: handleLogout },
  ]

  if (checking) return <Spinner />

  return (
    <div className="app-shell">
      <div
        ref={glowRef}
        className="cursor-glow"
        aria-hidden="true"
      />
      {mobileNav && <div className="sidebar-backdrop" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar${mobileNav ? ' open' : ''}`}>
        <div className="brand">
          <img src="/shield.svg" alt="SentinelVault" />
          <div className="name">Sentinel<span>Vault</span></div>
        </div>
        {NAV.map((n, i) =>
          'section' in n && n.section ? (
            <div key={i} className="nav-section">{n.section}</div>
          ) : (
            <NavLink
              key={i}
              to={(n as any).to}
              end={(n as any).to === '/'}
              onClick={() => setMobileNav(false)}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            >
              <n.icon size={16} />
              {(n as any).label}
              {(n as any).to === '/security' && unread > 0 && <span className="badge-count">{unread}</span>}
            </NavLink>
          ),
        )}
        <div style={{ flex: 1 }} />
        <div className="nav-item" onClick={handleLogout}>
          <LogOut size={16} /> Sign out
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <button
            className="icon-btn menu-btn"
            aria-label="Open navigation"
            title="Navigation"
            onClick={() => setMobileNav((o) => !o)}
          >
            <Menu size={17} />
          </button>
          <ShieldCheck size={20} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <div className="topbar-user" style={{ flex: 1, minWidth: 0 }}>
            <div className="name">{user?.display_name || 'SentinelVault'}</div>
            <div className="sub">{user?.email}</div>
          </div>
          <button
            className="cmd-trigger"
            onClick={() => setPaletteOpen(true)}
            title="Open command palette (Ctrl+K)"
          >
            <Search size={14} />
            <span className="cmd-trigger-label">Jump to…</span>
            <kbd className="kbd">Ctrl K</kbd>
          </button>
          <span
            className={`live-chip ${live.status}`}
            title={
              live.status === 'online'
                ? `API reachable${live.latency ? ` in ${live.latency} ms` : ''}`
                : live.status === 'offline'
                  ? 'API is unreachable — retrying automatically'
                  : 'Checking API availability…'
            }
          >
            {live.status === 'offline' ? <WifiOff size={13} /> : <Wifi size={13} />}
            <span className="live-dot" />
            <span className="live-label">
              {live.status === 'online' ? `Live${live.latency ? ` · ${live.latency}ms` : ''}` : live.status === 'offline' ? 'Offline' : 'Checking'}
            </span>
          </span>
          <span
            className={`badge timeout-chip ${timeoutWarn ? 'warn' : 'low'}`}
            title="Mandatory automatic sign-out after 1 min 45 sec of inactivity"
          >
            <Timer size={12} /> <span>Auto sign-out in {countdown}</span>
          </span>
          <span className={`badge vault-badge ${unlocked ? 'ok' : 'warn'}`}>
            {unlocked ? <Unlock size={12} /> : <Lock size={12} />} {unlocked ? 'Vault unlocked' : 'Vault locked'}
          </span>
          <NavLink to="/security" className="icon-btn" style={{ position: 'relative' }} title="Security alerts">
            <Bell size={15} />
            {unread > 0 && (
              <span style={{ position: 'absolute', top: -4, right: -4, background: 'var(--danger)', color: '#fff', borderRadius: 999, fontSize: 10, padding: '0 5px' }}>
                {unread}
              </span>
            )}
          </NavLink>
          {unlocked && (
            <button className="icon-btn" title="Lock vault" onClick={handleLock}>
              <Lock size={15} />
            </button>
          )}
        </header>
        <main className="page">
          <Outlet />
        </main>
        <Footer />
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} actions={paletteActions} />
      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}

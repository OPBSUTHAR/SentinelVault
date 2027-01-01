import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight, CornerDownLeft, ExternalLink, Github, Info, Keyboard, KeyRound, LayoutDashboard,
  Lock, LogOut, Radar, Search, Settings as SettingsIcon, Share2, ShieldAlert, Siren, Wand2, X,
} from 'lucide-react'

export interface PaletteAction {
  id: string
  label: string
  hint?: string
  keywords?: string
  icon: any
  section: string
  run: () => void
}

export default function CommandPalette({
  open,
  onClose,
  actions,
}: {
  open: boolean
  onClose: () => void
  actions: PaletteAction[]
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
    const t = window.setTimeout(() => inputRef.current?.focus(), 20)
    return () => window.clearTimeout(t)
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return actions
    return actions.filter((a) =>
      `${a.label} ${a.hint || ''} ${a.keywords || ''} ${a.section}`.toLowerCase().includes(q),
    )
  }, [actions, query])

  useEffect(() => {
    if (active >= filtered.length) setActive(Math.max(0, filtered.length - 1))
  }, [filtered.length, active])

  useEffect(() => {
    if (!open) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActive((i) => (filtered.length ? (i + 1) % filtered.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActive((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const pick = filtered[active]
        if (pick) {
          onClose()
          pick.run()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, filtered, active, onClose])

  if (!open) return null

  const sections = Array.from(new Set(filtered.map((a) => a.section)))

  return (
    <div className="palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="palette-search">
          <Search size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            placeholder="Jump to a page or run an action…"
            aria-label="Search commands"
          />
          <kbd className="kbd">ESC</kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {filtered.length === 0 ? (
            <div className="palette-empty">No matches for “{query}”. Try “vault”, “generator”, “lock”…</div>
          ) : (
            sections.map((section) => (
              <div key={section} className="palette-section">
                <div className="palette-section-title">{section}</div>
                {filtered
                  .map((a, idx) => ({ a, idx }))
                  .filter(({ a }) => a.section === section)
                  .map(({ a, idx }) => (
                    <button
                      key={a.id}
                      data-idx={idx}
                      className={`palette-item${idx === active ? ' active' : ''}`}
                      onMouseEnter={() => setActive(idx)}
                      onClick={() => {
                        onClose()
                        a.run()
                      }}
                    >
                      <a.icon size={16} />
                      <span className="grow">
                        <span className="label">{a.label}</span>
                        {a.hint && <span className="hint">{a.hint}</span>}
                      </span>
                      {idx === active ? <CornerDownLeft size={13} /> : <ArrowRight size={13} style={{ opacity: 0.35 }} />}
                    </button>
                  ))}
              </div>
            ))
          )}
        </div>
        <div className="palette-footer">
          <span><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd> navigate</span>
          <span><kbd className="kbd">↵</kbd> open</span>
          <span><kbd className="kbd">Ctrl</kbd> + <kbd className="kbd">K</kbd> toggle</span>
        </div>
      </div>
    </div>
  )
}

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['Ctrl', 'K'], label: 'Open command palette' },
  { keys: ['?'], label: 'Show this shortcut guide' },
  { keys: ['g', 'd'], label: 'Go to Dashboard' },
  { keys: ['g', 'v'], label: 'Go to My Vault' },
  { keys: ['g', 'g'], label: 'Go to Password Generator' },
  { keys: ['g', 'b'], label: 'Go to Breach Monitor' },
  { keys: ['g', 's'], label: 'Go to Security & Alerts' },
  { keys: ['g', 'h'], label: 'Go to Secure Sharing' },
  { keys: ['g', 'e'], label: 'Go to Emergency Access' },
  { keys: ['g', 't'], label: 'Go to Settings' },
  { keys: ['g', 'a'], label: 'Go to About' },
  { keys: ['/'], label: 'Focus vault search (on the Vault page)' },
  { keys: ['Esc'], label: 'Close dialogs, palette and menus' },
]

export function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette help-modal" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div className="palette-search">
          <Keyboard size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <b style={{ flex: 1 }}>Keyboard &amp; interaction guide</b>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={14} /></button>
        </div>
        <div className="palette-list">
          {SHORTCUTS.map((s) => (
            <div key={s.label} className="shortcut-row">
              <span>{s.label}</span>
              <span className="row" style={{ gap: 4 }}>{s.keys.map((k) => <kbd key={k} className="kbd">{k}</kbd>)}</span>
            </div>
          ))}
          <div className="shortcut-note">
            <Info size={14} style={{ color: 'var(--accent)' }} />
            <span>
              For your protection, after <b>1 min 45 sec</b> of inactivity a circular <b>5-second countdown</b> with
              audio tones appears; when it reaches zero the vault locks, the master key is cleared and you are signed
              out. Move the mouse or type anywhere before then to reset the inactivity timer.
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export const paletteIcons = {
  LayoutDashboard, KeyRound, Wand2, Radar, ShieldAlert, Share2, Siren, SettingsIcon,
  Info, Lock, LogOut, ExternalLink, Github,
}

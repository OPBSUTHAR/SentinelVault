import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpDown, Copy, Eye, EyeOff, History, KeyRound, Plus, RefreshCw, Search,
  ShieldAlert, Star, StarOff, Tag, TimerReset, Trash2, X,
} from 'lucide-react'
import { ToolsApi, VaultApi, errText } from '../api'
import UnlockGate from '../components/UnlockGate'
import { useLiveRefresh } from '../hooks/useLiveRefresh'
import { Badge, Card, CopyButton, Empty, Modal, Spinner, StrengthMeter, timeAgo, useToast } from '../components/ui'

const CATEGORIES = ['login', 'card', 'note', 'identity']
const EMPTY_FORM = {
  title: '', category: 'login', username: '', email: '', password: '', url: '', notes: '',
  totp_secret: '', tags: [] as string[], favorite: false, custom_fields: [] as { label: string; value: string }[],
}
const SORTS = [
  { value: 'recent', label: 'Recently updated' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'weakest', label: 'Weakest first' },
  { value: 'strength', label: 'Strongest first' },
  { value: 'breached', label: 'Breached first' },
] as const

function scoreTone(score: number) {
  if (score >= 80) return 'ok'
  if (score >= 60) return 'info'
  if (score >= 40) return 'warn'
  return 'danger'
}

function isStale(item: any): boolean {
  if (!item.has_password || !item.password_updated_at) return false
  const t = new Date(item.password_updated_at).getTime()
  return Number.isFinite(t) && Date.now() - t > 180 * 24 * 60 * 60 * 1000
}

async function copyText(text: string, label: string, toast: (m: string, t?: 'success' | 'error' | 'info') => void) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    toast(`${label} copied`, 'success')
  } catch {
    toast('Clipboard is not available in this browser', 'error')
  }
}

export default function VaultPage() {
  return (
    <UnlockGate>
      <VaultInner />
    </UnlockGate>
  )
}

function VaultInner() {
  const [items, setItems] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [sortBy, setSortBy] = useState<(typeof SORTS)[number]['value']>('recent')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [modal, setModal] = useState<'create' | 'edit' | null>(null)
  const [form, setForm] = useState<any>({ ...EMPTY_FORM })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editHistory, setEditHistory] = useState<any[]>([])
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [totp, setTotp] = useState<Record<string, { code: string; seconds_left: number }>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [formStrength, setFormStrength] = useState<any>(null)
  const [rotated, setRotated] = useState<any[] | null>(null)
  const [qrUrl, setQrUrl] = useState<string | null>(null)
  const [refreshedAt, setRefreshedAt] = useState<number>(Date.now())
  const searchRef = useRef<HTMLInputElement>(null)
  const toast = useToast()

  const load = (silent = false) => {
    if (!silent) setLoading(true)
    VaultApi.list()
      .then((d) => {
        const next = d.items || []
        setItems(next)
        setSelected((prev) => {
          const ids = new Set(next.map((i: any) => i.id))
          const kept = new Set(Array.from(prev).filter((id) => ids.has(id)))
          return kept.size === prev.size ? prev : kept
        })
        setRefreshedAt(Date.now())
      })
      .catch((e) => {
        if (!silent) toast(errText(e), 'error')
      })
      .finally(() => {
        if (!silent) setLoading(false)
      })
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Real-time vault sync: silent refresh every 20s, plus refresh on window focus/visibility.
  useLiveRefresh(() => load(true), 20000)

  // "/" focuses search; Esc clears it when not typing elsewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
      if (e.key === '/' && !typing && !modal) {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'Escape' && document.activeElement === searchRef.current) {
        setSearch('')
        searchRef.current?.blur()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modal])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const it of items) counts[it.category] = (counts[it.category] || 0) + 1
    return counts
  }, [items])

  const stats = useMemo(() => {
    const weak = items.filter((i) => (i.strength_score ?? 100) < 50).length
    const breached = items.filter((i) => (i.breached_count || 0) > 0).length
    return {
      total: items.length,
      favorites: items.filter((i) => i.favorite).length,
      attention: items.filter((i) => (i.strength_score ?? 100) < 50 || (i.breached_count || 0) > 0).length,
      totp: items.filter((i) => i.has_totp).length,
      generated: items.filter((i) => (i.tags || []).includes('generated')).length,
      weak,
      breached,
    }
  }, [items])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = items.filter((i) => {
      if (category && i.category !== category) return false
      if (favoritesOnly && !i.favorite) return false
      if (!q) return true
      return (
        (i.title || '').toLowerCase().includes(q) ||
        (i.username || '').toLowerCase().includes(q) ||
        (i.email || '').toLowerCase().includes(q) ||
        (i.url || '').toLowerCase().includes(q) ||
        (i.tags || []).join(',').toLowerCase().includes(q)
      )
    })
    const sorted = [...list]
    switch (sortBy) {
      case 'name':
        sorted.sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')))
        break
      case 'weakest':
        sorted.sort((a, b) => (a.strength_score ?? 0) - (b.strength_score ?? 0))
        break
      case 'strength':
        sorted.sort((a, b) => (b.strength_score ?? 0) - (a.strength_score ?? 0))
        break
      case 'breached':
        sorted.sort((a, b) => (b.breached_count || 0) - (a.breached_count || 0))
        break
      default:
        sorted.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    }
    return sorted
  }, [items, search, category, favoritesOnly, sortBy])

  const allVisibleSelected = filtered.length > 0 && filtered.every((i) => selected.has(i.id))

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    setSelected((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev)
        filtered.forEach((i) => next.delete(i.id))
        return next
      }
      const next = new Set(prev)
      filtered.forEach((i) => next.add(i.id))
      return next
    })
  }

  // live strength for the create/edit form
  useEffect(() => {
    if (!modal) return
    const t = setTimeout(() => {
      ToolsApi.strength(form.password || '')
        .then((d) => setFormStrength(d.report))
        .catch(() => {})
    }, 250)
    return () => clearTimeout(t)
  }, [form.password, modal])

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, custom_fields: [] })
    setEditingId(null)
    setEditHistory([])
    setFormStrength(null)
    setQrUrl(null)
    setModal('create')
  }

  const openEdit = async (item: any) => {
    try {
      const d = await VaultApi.get(item.id)
      const it = d.item
      setForm({
        title: it.title || '', category: it.category || 'login', username: it.username || '', email: it.email || '',
        password: it.password || '', url: it.url || '', notes: it.notes || '', totp_secret: it.totp_secret || '',
        tags: it.tags || [], favorite: !!it.favorite,
        custom_fields: (it.custom_fields || []).map((f: any) => ({ label: f.label || '', value: f.value || '' })),
      })
      setEditHistory(it.password_history || [])
      setEditingId(item.id)
      setQrUrl(null)
      setModal('edit')
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  const save = async () => {
    if (!form.title.trim()) return toast('Title is required', 'error')
    const payload = {
      ...form,
      custom_fields: (form.custom_fields || []).filter((f: any) => String(f.label || '').trim() || String(f.value || '').trim()),
    }
    try {
      if (modal === 'create') {
        await VaultApi.create(payload)
        toast('Item stored and encrypted', 'success')
      } else if (editingId) {
        await VaultApi.update(editingId, payload)
        toast('Item updated', 'success')
      }
      setModal(null)
      load()
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  const toggleFavorite = async (item: any) => {
    const next = !item.favorite
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, favorite: next } : i)))
    try {
      await VaultApi.setFavorite(item.id, next)
      toast(next ? 'Added to favourites' : 'Removed from favourites', 'success')
    } catch (e) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, favorite: !next } : i)))
      toast(errText(e), 'error')
    }
  }

  const reveal = async (item: any) => {
    if (revealed[item.id] !== undefined) {
      setRevealed((r) => {
        const n = { ...r }
        delete n[item.id]
        return n
      })
      return
    }
    try {
      const d = await VaultApi.get(item.id)
      setRevealed((r) => ({ ...r, [item.id]: d.item.password || '' }))
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  const copyPassword = async (item: any) => {
    try {
      const d = item.password !== undefined ? { item } : await VaultApi.get(item.id)
      await copyText(d.item.password || '', 'Password', toast)
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  const loadTotp = async (item: any) => {
    try {
      const d = await VaultApi.totp(item.id)
      setTotp((t) => ({ ...t, [item.id]: d }))
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  // live countdown for totp codes
  useEffect(() => {
    const t = setInterval(() => {
      setTotp((prev) => {
        let changed = false
        const next: any = {}
        for (const [k, v] of Object.entries(prev)) {
          if (v.seconds_left > 1) {
            next[k] = { ...v, seconds_left: v.seconds_left - 1 }
            changed = true
          } else {
            next[k] = { ...v, seconds_left: 30 }
            VaultApi.totp(k).then((d) => setTotp((t2) => ({ ...t2, [k]: d }))).catch(() => {})
            changed = true
          }
        }
        return changed ? next : prev
      })
    }, 1000)
    return () => clearInterval(t)
  }, [])

  const rotate = async (item: any) => {
    setBusyId(item.id)
    try {
      const res = await VaultApi.rotate(item.id, 'strong')
      setRotated(res.rotated)
      load()
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const rotateSelected = async () => {
    const ids = Array.from(selected)
    if (!ids.length) return
    setBulkBusy(true)
    try {
      const res = await VaultApi.rotateBulk(ids, 'strong')
      setRotated(res.rotated)
      toast(`Rotated ${res.count ?? ids.length} password(s)`, 'success')
      setSelected(new Set())
      load()
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setBulkBusy(false)
    }
  }

  const deleteSelected = async () => {
    const ids = Array.from(selected)
    if (!ids.length) return
    if (!window.confirm(`Delete ${ids.length} selected item(s) from the vault?`)) return
    setBulkBusy(true)
    try {
      await Promise.all(ids.map((id) => VaultApi.remove(id)))
      toast(`${ids.length} item(s) deleted`, 'success')
      setSelected(new Set())
      load()
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setBulkBusy(false)
    }
  }

  const remove = async (item: any) => {
    if (!window.confirm(`Delete "${item.title}" from the vault?`)) return
    try {
      await VaultApi.remove(item.id)
      toast('Item deleted', 'success')
      load()
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  const generateInto = async () => {
    try {
      const d = await ToolsApi.generate({ policy: 'strong' })
      setForm((f: any) => ({ ...f, password: d.password }))
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  const generateTotp = async () => {
    try {
      const d = await ToolsApi.totpGenerate()
      setForm((f: any) => ({ ...f, totp_secret: d.secret }))
      toast('2FA secret generated — scan the QR in your authenticator app', 'success')
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  const showQr = async () => {
    try {
      const res = await fetch('/api/tools/totp/qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: form.totp_secret, account: form.username || form.title }),
      })
      const blob = await res.blob()
      setQrUrl(URL.createObjectURL(blob))
    } catch {
      toast('Could not render QR code', 'error')
    }
  }

  const seed = async () => {
    try {
      const res = await VaultApi.seedDemo()
      toast(res.created ? `Added ${res.created} demo accounts` : 'Demo data already present', 'success')
      load()
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  if (loading) return <Spinner />

  return (
    <div className="grid" style={{ gap: 16 }}>
      {/* Vault stats strip */}
      <div className="stats-strip">
        <div className="stat-card"><div className="label">Total items</div><div className="value">{stats.total}</div></div>
        <div className="stat-card"><div className="label">Favourites</div><div className="value" style={{ color: 'var(--warn)' }}>{stats.favorites}</div></div>
        <div className="stat-card"><div className="label">Needs attention</div><div className="value" style={{ color: stats.attention ? 'var(--danger)' : 'var(--ok)' }}>{stats.attention}</div></div>
        <div className="stat-card"><div className="label">2FA ready</div><div className="value" style={{ color: 'var(--accent)' }}>{stats.totp}</div></div>
        <div className="stat-card"><div className="label">Generated</div><div className="value" style={{ color: 'var(--accent-2)' }}>{stats.generated}</div></div>
      </div>

      <div className="row wrap" style={{ justifyContent: 'space-between' }}>
        <div className="row wrap" style={{ gap: 10 }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--muted)' }} />
            <input
              ref={searchRef}
              className="input"
              style={{ paddingLeft: 30, width: 250 }}
              placeholder="Search vault…  ( / )"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="input" style={{ width: 175 }} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories ({stats.total})</option>
            {CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat} ({categoryCounts[cat] || 0})</option>)}
          </select>
          <div className="row" style={{ gap: 6 }}>
            <ArrowUpDown size={14} style={{ color: 'var(--muted)' }} />
            <select className="input" style={{ width: 155 }} value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} aria-label="Sort vault items">
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <button
            type="button"
            className={`btn ghost sm ${favoritesOnly ? 'active-filter' : ''}`}
            onClick={() => setFavoritesOnly((v) => !v)}
            aria-pressed={favoritesOnly}
            title="Show favourites only"
          >
            {favoritesOnly ? <Star size={13} style={{ fill: 'var(--warn)', color: 'var(--warn)' }} /> : <StarOff size={13} />} Favourites
          </button>
          <span className="muted small">{filtered.length} of {items.length} item(s)</span>
        </div>
        <div className="row wrap">
          <span className="live-inline" title="Silent auto-refresh on focus and every 20 seconds">
            <span className="live-dot" /> synced {timeAgo(new Date(refreshedAt).toISOString())}
          </span>
          <button className="btn ghost sm" onClick={() => load(true)} title="Refresh vault now"><RefreshCw size={13} /></button>
          {items.length === 0 && <button className="btn ghost" onClick={seed}>Load demo vault</button>}
          <button className="btn" onClick={openCreate}><Plus size={15} /> Add item</button>
        </div>
      </div>

      {filtered.length > 0 && (
        <div className="row wrap" style={{ justifyContent: 'space-between' }}>
          <label className="row small muted" style={{ gap: 7, cursor: 'pointer' }}>
            <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAll} /> Select all visible
          </label>
          {selected.size > 0 && (
            <div className="row wrap selection-bar">
              <span className="small"><b>{selected.size}</b> selected</span>
              <button className="btn ghost sm" onClick={rotateSelected} disabled={bulkBusy}><RefreshCw size={13} /> Rotate selected</button>
              <button className="btn danger sm" onClick={deleteSelected} disabled={bulkBusy}><Trash2 size={13} /> Delete selected</button>
              <button className="btn ghost sm" onClick={() => setSelected(new Set())}><X size={13} /> Clear</button>
            </div>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <Empty
          icon={<KeyRound size={30} />}
          text={
            items.length
              ? 'No items match your filters — try clearing the search or favourites filter.'
              : 'Your vault is empty — add your first account or generate and save a password.'
          }
        />
      ) : (
        <div className="grid cols-2">
          {filtered.map((item) => (
            <Card key={item.id} className={selected.has(item.id) ? 'selected-card' : undefined}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div className="row" style={{ gap: 8, alignItems: 'flex-start', minWidth: 0 }}>
                  <input
                    type="checkbox"
                    checked={selected.has(item.id)}
                    onChange={() => toggleSelect(item.id)}
                    aria-label={`Select ${item.title}`}
                    style={{ marginTop: 3 }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <b style={{ fontSize: 15 }}>{item.title}</b>
                      {item.favorite && <Star size={13} style={{ color: 'var(--warn)', fill: 'var(--warn)' }} />}
                      <Badge tone="low">{item.category}</Badge>
                    </div>
                    <div className="muted small" style={{ marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 300 }}>
                      {[item.username, item.url].filter(Boolean).join(' · ') || item.category}
                    </div>
                  </div>
                </div>
                <div className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
                  <Badge tone={scoreTone(item.strength_score || 0)}>{item.strength_score ?? 0}/100</Badge>
                  {item.breached_count > 0 && <Badge tone="danger"><ShieldAlert size={11} /> breached</Badge>}
                  {isStale(item) && <Badge tone="warn">stale</Badge>}
                </div>
              </div>

              <div style={{ margin: '12px 0 6px' }}>
                <StrengthMeter score={item.strength_score || 0} />
              </div>

              <div className="row wrap" style={{ gap: 6, margin: '6px 0 4px' }}>
                {(item.tags || []).map((tag: string) => (
                  <span key={tag} className="tag-chip"><Tag size={10} /> {tag}</span>
                ))}
                {item.custom_fields_count > 0 && <span className="tag-chip">{item.custom_fields_count} custom field(s)</span>}
                {item.password_history_count > 0 && <span className="tag-chip"><History size={10} /> {item.password_history_count} old password(s)</span>}
                {item.has_totp && <span className="tag-chip"><TimerReset size={10} /> 2FA</span>}
              </div>

              {revealed[item.id] !== undefined && (
                <div className="row" style={{ gap: 8, marginBottom: 8 }}>
                  <code className="mono" style={{ background: 'rgba(7,11,22,.8)', padding: '6px 10px', borderRadius: 8, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {revealed[item.id] || '(no password saved)'}
                  </code>
                  {revealed[item.id] && <CopyButton text={revealed[item.id]} />}
                </div>
              )}

              {totp[item.id] && (
                <div className="row" style={{ gap: 10, marginBottom: 8 }}>
                  <TimerReset size={14} style={{ color: 'var(--accent)' }} />
                  <b className="mono" style={{ fontSize: 18, letterSpacing: 2 }}>{totp[item.id].code}</b>
                  <div className="meter" style={{ width: 60 }}><div style={{ width: `${(totp[item.id].seconds_left / 30) * 100}%`, background: 'var(--accent)' }} /></div>
                  <span className="muted small">{totp[item.id].seconds_left}s</span>
                  <CopyButton text={totp[item.id].code} label="Copy code" />
                </div>
              )}

              <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                <button className="btn ghost sm" onClick={() => reveal(item)}>
                  {revealed[item.id] !== undefined ? <EyeOff size={13} /> : <Eye size={13} />} {revealed[item.id] !== undefined ? 'Hide' : 'Reveal'}
                </button>
                {item.has_password && (
                  <button className="btn ghost sm" onClick={() => copyPassword(item)} title="Copy password without showing it">
                    <Copy size={13} /> Copy password
                  </button>
                )}
                {(item.username || item.email) && (
                  <button className="btn ghost sm" onClick={() => copyText(item.username || item.email, 'Username', toast)} title="Copy username or email">
                    <Copy size={13} /> {item.username ? 'Copy user' : 'Copy email'}
                  </button>
                )}
                {item.has_totp ? (
                  <button className="btn ghost sm" onClick={() => loadTotp(item)}><TimerReset size={13} /> 2FA code</button>
                ) : null}
                <button className="btn ghost sm" onClick={() => toggleFavorite(item)} title={item.favorite ? 'Remove favourite' : 'Add favourite'}>
                  {item.favorite ? <Star size={13} style={{ fill: 'var(--warn)', color: 'var(--warn)' }} /> : <Star size={13} />}
                </button>
                <button className="btn ghost sm" onClick={() => openEdit(item)}>Edit</button>
                <button className="btn ghost sm" disabled={busyId === item.id} onClick={() => rotate(item)}>
                  <RefreshCw size={13} /> {busyId === item.id ? 'Rotating…' : 'Rotate'}
                </button>
                <button className="btn ghost sm" onClick={() => remove(item)} aria-label={`Delete ${item.title}`}><Trash2 size={13} /></button>
                <span className="muted small" style={{ marginLeft: 'auto' }}>updated {timeAgo(item.updated_at)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {modal && (
        <Modal title={modal === 'create' ? 'Add vault item' : 'Edit vault item'} onClose={() => setModal(null)} width={660}>
          <div className="grid cols-2" style={{ gap: 0 }}>
            <div className="field">
              <label>Title *</label>
              <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="GitHub" />
            </div>
            <div className="field">
              <label>Category</label>
              <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Username</label>
              <input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            </div>
            <div className="field">
              <label>Email</label>
              <input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label>Password {formStrength && <span className="muted">— {formStrength.score}/100 {formStrength.rating}</span>}</label>
            <div className="row">
              <input className="input mono" type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Leave blank to keep current (when editing)" />
              <button className="btn ghost sm" onClick={generateInto} type="button">Generate</button>
            </div>
            {formStrength && <div style={{ marginTop: 6 }}><StrengthMeter score={formStrength.score} /></div>}
          </div>
          <div className="grid cols-2" style={{ gap: 0 }}>
            <div className="field">
              <label>Website URL</label>
              <input className="input" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://example.com" />
            </div>
            <div className="field">
              <label>Tags (comma separated)</label>
              <input className="input" value={(form.tags || []).join(', ')} onChange={(e) => setForm({ ...form, tags: e.target.value.split(',').map((t: string) => t.trim()).filter(Boolean) })} placeholder="work, bank" />
            </div>
          </div>

          {/* Custom fields */}
          <div className="field">
            <label>Custom fields</label>
            {(form.custom_fields || []).length === 0 && (
              <div className="muted small" style={{ marginBottom: 8 }}>Add extra details like account number, recovery email, branch or security answers.</div>
            )}
            <div className="grid" style={{ gap: 6 }}>
              {(form.custom_fields || []).map((f: any, idx: number) => (
                <div key={idx} className="row" style={{ gap: 6 }}>
                  <input
                    className="input"
                    style={{ width: '38%' }}
                    placeholder="Label (e.g. Account no.)"
                    value={f.label}
                    onChange={(e) => {
                      const next = [...form.custom_fields]
                      next[idx] = { ...next[idx], label: e.target.value }
                      setForm({ ...form, custom_fields: next })
                    }}
                  />
                  <input
                    className="input mono"
                    style={{ flex: 1 }}
                    placeholder="Value"
                    value={f.value}
                    onChange={(e) => {
                      const next = [...form.custom_fields]
                      next[idx] = { ...next[idx], value: e.target.value }
                      setForm({ ...form, custom_fields: next })
                    }}
                  />
                  <button
                    type="button"
                    className="btn ghost sm"
                    aria-label="Remove custom field"
                    onClick={() => setForm({ ...form, custom_fields: form.custom_fields.filter((_: any, i: number) => i !== idx) })}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="btn ghost sm"
              style={{ marginTop: 8 }}
              onClick={() => setForm({ ...form, custom_fields: [...(form.custom_fields || []), { label: '', value: '' }] })}
            >
              <Plus size={13} /> Add custom field
            </button>
          </div>

          <div className="field">
            <label>2FA secret (TOTP) — optional</label>
            <div className="row">
              <input className="input mono" value={form.totp_secret} onChange={(e) => setForm({ ...form, totp_secret: e.target.value })} placeholder="Base32 secret" />
              <button className="btn ghost sm" type="button" onClick={generateTotp}>Generate</button>
              {form.totp_secret && <button className="btn ghost sm" type="button" onClick={showQr}>QR</button>}
            </div>
            {qrUrl && <img src={qrUrl} alt="TOTP QR" style={{ width: 150, marginTop: 10, borderRadius: 8, background: '#fff', padding: 6 }} />}
          </div>
          <div className="field">
            <label>Notes</label>
            <textarea className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <label className="row" style={{ gap: 8, marginBottom: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.favorite} onChange={(e) => setForm({ ...form, favorite: e.target.checked })} />
            <span className="small">Mark as favorite</span>
          </label>

          {modal === 'edit' && editHistory.length > 0 && (
            <details className="history-box">
              <summary><History size={13} /> Previous passwords ({editHistory.length})</summary>
              <div className="muted small" style={{ margin: '8px 0' }}>
                Older passwords are kept encrypted so you can recover an account after rotation. Reveal or copy when needed.
              </div>
              {editHistory.map((h: any, idx: number) => (
                <div key={idx} className="row" style={{ gap: 8, marginBottom: 6 }}>
                  <code className="mono small" style={{ flex: 1, background: 'rgba(7,11,22,.85)', padding: '6px 9px', borderRadius: 7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {'•'.repeat(Math.min(14, String(h.password || '').length || 10))}
                  </code>
                  <span className="muted small">{h.score ?? '—'}/100</span>
                  <span className="muted small">{h.changed_at ? new Date(h.changed_at).toLocaleDateString() : ''}</span>
                  <CopyButton text={h.password || ''} label="Copy" />
                </div>
              ))}
            </details>
          )}

          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
            <button className="btn ghost" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn" onClick={save}>{modal === 'create' ? 'Save item' : 'Save changes'}</button>
          </div>
        </Modal>
      )}

      {rotated && (
        <Modal title="Password rotated" onClose={() => setRotated(null)}>
          <div className="muted small" style={{ marginBottom: 12 }}>The vault now stores fresh password(s). Update them on the website too.</div>
          {rotated.map((r: any) => (
            <div key={r.id} className="list-item">
              <div className="grow">
                <div className="title">{r.title}</div>
                <div className="sub mono">{r.new_password}</div>
              </div>
              <CopyButton text={r.new_password} />
            </div>
          ))}
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button className="btn" onClick={() => setRotated(null)}>Done</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

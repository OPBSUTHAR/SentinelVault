import { useEffect, useRef, useState } from 'react'
import { Dices, RefreshCw, ShieldCheck, Volume2, VolumeX, Wand2 } from 'lucide-react'
import { ToolsApi, errText } from '../api'
import { Badge, Card, CopyButton, ScoreRing, StrengthMeter, useToast } from '../components/ui'

const VOICE_PREF_KEY = 'sv_voice'

const POLICY_LABELS: Record<string, string> = {
  basic: 'basic',
  strong: 'strong',
  paranoid: 'paranoid',
  pin: 'PIN',
  custom: 'custom',
  passphrase: 'passphrase',
}

function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

let activeUtterance: SpeechSynthesisUtterance | null = null

function stopSpeaking() {
  if (!speechSupported()) return
  activeUtterance = null
  try {
    window.speechSynthesis.cancel()
  } catch {
    /* speech is best-effort */
  }
}

function speak(text: string) {
  if (!speechSupported()) return
  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-US'
    utterance.rate = 1.02
    utterance.pitch = 1
    utterance.volume = 1
    utterance.onend = () => {
      if (activeUtterance === utterance) activeUtterance = null
    }
    activeUtterance = utterance
    window.speechSynthesis.speak(utterance)
  } catch {
    /* Voice feedback is best-effort and must never block generation. */
  }
}

/** Spoken summary: policy/category first, then the strength rating and score. */
function voiceText(category: string, report: any): string {
  const score = typeof report?.score === 'number' ? Math.round(report.score) : null
  const rating = report?.rating ? String(report.rating) : 'unknown'
  const label = POLICY_LABELS[category] || category
  const subject =
    category === 'passphrase'
      ? 'a new passphrase'
      : category === 'pin'
        ? 'a new PIN password'
        : `a new ${label} policy password`
  const strength = score === null ? `Strength: ${rating}.` : `Strength: ${rating}, ${score} out of 100.`
  return `Generated ${subject}. ${strength}`
}

export default function GeneratorPage() {
  const [kind, setKind] = useState<'password' | 'passphrase'>('password')
  const [policy, setPolicy] = useState('strong')
  const [custom, setCustom] = useState(false)
  const [length, setLength] = useState(16)
  const [words, setWords] = useState(4)
  const [opts, setOpts] = useState({ upper: true, lower: true, digits: true, symbols: true, avoid_ambiguous: false })
  const [result, setResult] = useState('')
  const [report, setReport] = useState<any>(null)
  const [voiceOn, setVoiceOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(VOICE_PREF_KEY) !== 'off'
    } catch {
      return true
    }
  })
  const genSeq = useRef(0)
  const canSpeak = speechSupported()

  const [testPw, setTestPw] = useState('')
  const [testReport, setTestReport] = useState<any>(null)
  const toast = useToast()

  const toggleVoice = () => {
    const next = !voiceOn
    setVoiceOn(next)
    try {
      localStorage.setItem(VOICE_PREF_KEY, next ? 'on' : 'off')
    } catch {
      /* storage may be unavailable in private mode */
    }
    if (!next) stopSpeaking()
  }

  const generate = async () => {
    const seq = ++genSeq.current
    try {
      let d
      let category: string
      if (kind === 'passphrase') {
        d = await ToolsApi.generate({ kind: 'passphrase', words })
        category = 'passphrase'
      } else if (custom) {
        d = await ToolsApi.generate({ length, ...opts })
        category = 'custom'
      } else {
        d = await ToolsApi.generate({ policy })
        category = policy
      }
      const rep = await ToolsApi.strength(d.password)
      if (seq !== genSeq.current) return
      setResult(d.password)
      setReport(rep.report)
      if (voiceOn && rep.report) {
        speak(voiceText(category, rep.report))
      }
    } catch (e) {
      if (seq === genSeq.current) toast(errText(e), 'error')
    }
  }

  useEffect(() => {
    generate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, policy, custom, length, words, opts])

  // Stop any queued speech when leaving the generator page.
  useEffect(() => stopSpeaking, [])

  // live analysis of typed passwords
  useEffect(() => {
    if (!testPw) {
      setTestReport(null)
      return
    }
    const t = setTimeout(() => {
      ToolsApi.strength(testPw).then((d) => setTestReport(d.report)).catch(() => {})
    }, 220)
    return () => clearTimeout(t)
  }, [testPw])

  const tone = (s: number) => (s >= 80 ? 'ok' : s >= 60 ? 'info' : s >= 40 ? 'warn' : 'danger')

  return (
    <div className="grid cols-2" style={{ alignItems: 'start' }}>
      <Card
        title="Password generator"
        sub="Cryptographically secure (CSPRNG) — generated locally on the server, never stored"
        action={
          <button
            type="button"
            className="btn ghost sm"
            onClick={toggleVoice}
            disabled={!canSpeak}
            aria-pressed={voiceOn}
            title={
              canSpeak
                ? voiceOn
                  ? 'Voice feedback is on — click to mute'
                  : 'Voice feedback is off — click to unmute'
                : 'Voice feedback is not supported in this browser'
            }
          >
            {voiceOn ? <Volume2 size={14} /> : <VolumeX size={14} />} Voice {voiceOn ? 'on' : 'off'}
          </button>
        }
      >
        <div className="tab-row" style={{ marginBottom: 14 }}>
          <button className={`tab ${kind === 'password' ? 'active' : ''}`} onClick={() => setKind('password')}>Password</button>
          <button className={`tab ${kind === 'passphrase' ? 'active' : ''}`} onClick={() => setKind('passphrase')}>Passphrase</button>
        </div>

        {kind === 'password' ? (
          <>
            <div className="field">
              <label>Policy</label>
              <select className="input" value={custom ? 'custom' : policy} onChange={(e) => {
                if (e.target.value === 'custom') setCustom(true)
                else { setCustom(false); setPolicy(e.target.value) }
              }}>
                <option value="basic">Basic — 12 chars, letters+digits</option>
                <option value="strong">Strong — 16 chars, all classes</option>
                <option value="paranoid">Paranoid — 24 chars, all classes</option>
                <option value="pin">PIN — 6 digits</option>
                <option value="custom">Custom…</option>
              </select>
            </div>
            {custom && (
              <>
                <div className="field">
                  <label>Length: {length}</label>
                  <input type="range" min={8} max={64} value={length} onChange={(e) => setLength(+e.target.value)} style={{ width: '100%' }} />
                </div>
                <div className="row wrap" style={{ gap: 14, marginBottom: 12 }}>
                  {([['upper', 'A-Z'], ['lower', 'a-z'], ['digits', '0-9'], ['symbols', '!@#'], ['avoid_ambiguous', 'no look-alikes']] as const).map(([key, label]) => (
                    <label key={key} className="row small" style={{ gap: 6, cursor: 'pointer' }}>
                      <input type="checkbox" checked={(opts as any)[key]} onChange={(e) => setOpts({ ...opts, [key]: e.target.checked })} /> {label}
                    </label>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <div className="field">
            <label>Words: {words}</label>
            <input type="range" min={3} max={8} value={words} onChange={(e) => setWords(+e.target.value)} style={{ width: '100%' }} />
          </div>
        )}

        <button className="btn wide" onClick={() => generate()}><Dices size={15} /> Generate new</button>
        <div className="muted small" style={{ marginTop: 8 }}>
          {canSpeak
            ? voiceOn
              ? 'Voice feedback on: each generated password is read aloud with its policy and strength.'
              : 'Voice feedback muted. Turn it on to hear each password’s policy and strength.'
            : 'Voice feedback is not supported in this browser.'}
        </div>

        {result && (
          <div style={{ marginTop: 16 }}>
            <div className="row">
              <code className="mono" style={{ flex: 1, background: 'rgba(7,11,22,.85)', padding: '12px 14px', borderRadius: 10, fontSize: 15, wordBreak: 'break-all' }}>{result}</code>
              <CopyButton text={result} />
            </div>
            {report && (
              <div style={{ marginTop: 12 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <span className="muted small">Strength</span>
                  <Badge tone={tone(report.score)}>{report.score}/100 · {report.rating}</Badge>
                </div>
                <StrengthMeter score={report.score} />
              </div>
            )}
          </div>
        )}
      </Card>

      <div className="grid" style={{ gap: 16 }}>
        <Card title="Password strength analyzer" sub="Type any password — scored with a zxcvbn-style model (patterns, dictionaries, sequences)">
          <div className="field">
            <input className="input mono" value={testPw} onChange={(e) => setTestPw(e.target.value)} placeholder="Type a password to analyze…" />
          </div>
          {testReport ? (
            <>
              <div className="row" style={{ gap: 18, alignItems: 'center', marginBottom: 12 }}>
                <ScoreRing score={testReport.score} grade={testReport.rating?.slice(0, 1).toUpperCase()} />
                <div>
                  <Badge tone={tone(testReport.score)}>{testReport.rating}</Badge>
                  <div className="muted small" style={{ marginTop: 6 }}>
                    ~{Math.round(testReport.entropy_bits)} bits of entropy · {testReport.length} chars · {testReport.charset_classes} character classes
                  </div>
                  <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                    {(testReport.patterns || []).length === 0
                      ? <span className="muted small">No weak patterns detected</span>
                      : (testReport.patterns || []).map((p: any, i: number) => <Badge key={i} tone="warn">{typeof p === 'string' ? p : p.type || p.name}</Badge>)}
                  </div>
                </div>
              </div>
              {(testReport.feedback || []).length > 0 && (
                <ul className="small muted" style={{ margin: '0 0 12px 18px' }}>
                  {(testReport.feedback || []).map((f: string, i: number) => <li key={i}>{f}</li>)}
                </ul>
              )}
              <div className="grid cols-2" style={{ gap: 10 }}>
                {Object.entries(testReport.crack_times || {}).map(([k, v]) => (
                  <div key={k} className="kv">
                    <span className="muted small">{k.replace(/_/g, ' ')}</span>
                    <b className="small">{String(v)}</b>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="muted small"><ShieldCheck size={14} /> Results appear as you type. Nothing is stored.</div>
          )}
        </Card>

        <Card title="Why this matters">
          <ul className="small muted" style={{ margin: '0 0 0 18px', lineHeight: 1.8 }}>
            <li><Wand2 size={12} /> Every generated password is checked against breach corpora before you save it.</li>
            <li><RefreshCw size={12} /> Weak or reused passwords can be auto-rotated from the vault or dashboard.</li>
            <li><ShieldCheck size={12} /> Strength scoring runs offline — passwords never leave your machine.</li>
          </ul>
        </Card>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { CheckCircle2, Cpu, Mic, RefreshCw, Save, Volume2, XCircle, AlertTriangle, Activity } from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api } from '../services/api'

function StatusCard({ icon: Icon, title, desc, service }) {
  const ok = service?.status === 'ready' || service?.status === 'available'
  const optional = service?.status === 'optional_disabled'
  const warn = service?.status === 'model_missing' || service?.status === 'not_installed'
  const StatusIcon = ok ? CheckCircle2 : optional ? Activity : warn ? AlertTriangle : XCircle

  const badgeCls = ok
    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
    : optional
    ? 'bg-slate-500/10 text-slate-400 border-slate-500/25'
    : warn
    ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
    : 'bg-rose-500/10 text-rose-300 border-rose-500/25'

  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-500/12 border border-indigo-500/20 flex items-center justify-center text-indigo-300 shrink-0">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">{title}</h3>
            <p className="text-xs text-slate-400 mt-0.5">{desc}</p>
          </div>
        </div>
        <span className={`badge ${badgeCls} shrink-0 text-[11px]`}>
          <StatusIcon className="h-3.5 w-3.5" />
          {(service?.status || 'unknown').replace(/_/g, ' ')}
        </span>
      </div>
      <p className="text-xs text-slate-300">{service?.message}</p>
      {service?.setup_instructions?.length > 0 && (
        <div className="rounded-lg bg-[#070A12] border border-white/[0.06] p-3 space-y-1">
          {service.setup_instructions.map((s, i) => (
            <p key={i} className="font-mono text-[11px] text-slate-300">
              <span className="text-indigo-400 mr-2">{i + 1}.</span>{s}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

export default function SettingsPage() {
  const { user, updateProfile } = useAuth()
  const toast = useToast()

  const [fullName, setFullName] = useState(user?.full_name || '')
  const [targetRole, setTargetRole] = useState(user?.target_role || '')
  const [saving, setSaving] = useState(false)

  const [status, setStatus] = useState(null)
  const [checking, setChecking] = useState(true)

  const checkStatus = async () => {
    setChecking(true)
    try {
      const res = await api.getSystemStatus()
      setStatus(res)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    checkStatus()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await updateProfile({ full_name: fullName, target_role: targetRole })
      toast.success('Profile updated.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-400">Configuration</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
          Profile & Local AI Stack
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Verify your locally running models. InterviewAI never sends data to paid or cloud LLM APIs.
        </p>
      </div>

      {/* Profile */}
      <form onSubmit={handleSaveProfile} className="card-surface p-6 space-y-4">
        <h2 className="text-base font-semibold text-white">Candidate Profile</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-slate-300 font-medium block mb-1.5">Full name</label>
            <input className="input-field" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </div>
          <div>
            <label className="text-xs text-slate-300 font-medium block mb-1.5">Target role</label>
            <input className="input-field" value={targetRole} onChange={(e) => setTargetRole(e.target.value)} placeholder="e.g. Software Engineer" />
          </div>
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary text-xs">
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Local AI Diagnostics */}
      <section className="card-surface p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">Local AI Health Check</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Hardware profile target: Intel i5-13420H · 16GB RAM · RTX 3050 (Gemma via Ollama, Whisper & Kokoro on CPU)
            </p>
          </div>
          <button onClick={checkStatus} disabled={checking} className="btn-secondary text-xs shrink-0">
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            Re-check
          </button>
        </div>

        {checking && !status ? (
          <div className="py-10 flex justify-center">
            <LoadingSpinner label="Checking local AI services..." />
          </div>
        ) : status && (
          <div className="space-y-3">
            <StatusCard
              icon={Cpu}
              title={`Ollama · ${status.config?.ollama_model || 'gemma3:4b'}`}
              desc="Resume JSON parsing, question generation, follow-ups, evaluations & reports"
              service={status.services?.ollama}
            />
            <StatusCard
              icon={Mic}
              title={`Faster-Whisper · ${status.config?.whisper_model || 'small'} (${status.config?.whisper_device || 'cpu'})`}
              desc="Local speech-to-text transcription of completed recordings"
              service={status.services?.whisper}
            />
            <StatusCard
              icon={Volume2}
              title={`Kokoro 82M · ${status.config?.kokoro_voice || 'af_heart'} (${status.config?.kokoro_device || 'cpu'})`}
              desc="Local neural text-to-speech voice synthesis with WAV caching"
              service={status.services?.kokoro}
            />
            <StatusCard
              icon={Activity}
              title="Silero VAD (Optional)"
              desc="Optional additional server-side voice activity detection"
              service={status.services?.vad}
            />
          </div>
        )}
      </section>
    </div>
  )
}

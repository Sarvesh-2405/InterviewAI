import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Cpu, Mic, RefreshCw, Volume2, X, XCircle, AlertTriangle, Activity } from 'lucide-react'
import { api } from '../services/api'
import LoadingSpinner from './LoadingSpinner'

function ServiceRow({ icon: Icon, title, subtitle, service }) {
  const ok = service?.status === 'ready' || service?.status === 'available'
  const optional = service?.status === 'optional_disabled'
  const warn = service?.status === 'model_missing' || service?.status === 'not_installed' || service?.status === 'key_missing'

  const badgeCls = ok
    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
    : optional
    ? 'bg-slate-500/10 text-slate-400 border-slate-500/25'
    : warn
    ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
    : 'bg-rose-500/10 text-rose-300 border-rose-500/25'

  const StatusIcon = ok ? CheckCircle2 : optional ? Activity : warn ? AlertTriangle : XCircle

  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">{title}</h4>
            <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
          </div>
        </div>
        <span className={`badge ${badgeCls} shrink-0`}>
          <StatusIcon className="h-3.5 w-3.5" />
          {(service?.status || 'unknown').replace(/_/g, ' ')}
        </span>
      </div>
      <p className="text-xs text-slate-300 mt-3 leading-relaxed">{service?.message}</p>
      {service?.setup_instructions?.length > 0 && (
        <div className="mt-3 rounded-lg bg-[#070A12] border border-white/[0.06] p-3 space-y-1.5">
          {service.setup_instructions.map((step, i) => (
            <p key={i} className="font-mono text-[11px] text-slate-300 leading-relaxed">
              <span className="text-indigo-400 mr-2">{i + 1}.</span>
              {step}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

export default function SystemStatusModal({ open, onClose }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const check = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.getSystemStatus()
      setData(res)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open) check()
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative z-10 w-full max-w-2xl max-h-[85vh] overflow-y-auto glass-panel p-6"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.08]">
              <div>
                <h3 className="text-lg font-semibold text-white">AI Engine Diagnostics</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Switch between local Ollama, Gemini API (free tier), or OpenRouter in Settings.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={check} className="btn-ghost text-xs" disabled={loading}>
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button onClick={onClose} className="btn-ghost p-2" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              {loading && !data && (
                <div className="py-10 flex justify-center">
                  <LoadingSpinner label="Checking local AI services..." />
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
                  {error}
                </div>
              )}

              {data && (
                <>
                  <ServiceRow
                    icon={Cpu}
                    title={`${data.active_provider_label || 'Ollama'} · ${data.active_model || data.config?.ollama_model || 'gemma3:4b'}`}
                    subtitle="Question generation, dynamic follow-ups, evaluation & reports"
                    service={data.services?.llm || data.services?.ollama}
                  />
                  <ServiceRow
                    icon={Mic}
                    title={`Faster-Whisper · ${data.config?.whisper_model || 'small'} (${data.config?.whisper_device || 'cpu'})`}
                    subtitle="Local speech-to-text transcription of completed recordings"
                    service={data.services?.whisper}
                  />
                  <ServiceRow
                    icon={Volume2}
                    title={`Kokoro 82M · ${data.config?.kokoro_voice || 'af_heart'} (${data.config?.kokoro_device || 'cpu'})`}
                    subtitle="Local neural text-to-speech for AI interviewer questions"
                    service={data.services?.kokoro}
                  />
                  <ServiceRow
                    icon={Activity}
                    title="Silero VAD (Optional)"
                    subtitle="Additional server-side voice activity detection"
                    service={data.services?.vad}
                  />
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

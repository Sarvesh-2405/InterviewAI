import { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Mic,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Volume2,
  XCircle,
  Zap,
} from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { api } from '../services/api'

const PROVIDERS = [
  {
    id: 'ollama',
    title: 'Ollama (Local)',
    badge: 'Private · Offline',
    desc: 'Runs locally on your laptop via Ollama (e.g. gemma3:4b).',
    icon: Cpu,
  },
  {
    id: 'gemini',
    title: 'Gemini API',
    badge: 'Free Tier',
    desc: 'Google AI Studio free-tier API key (fast, no GPU load).',
    icon: Sparkles,
  },
  {
    id: 'openrouter',
    title: 'OpenRouter',
    badge: 'Any API Key',
    desc: 'Paste any OpenRouter key and choose free or paid models.',
    icon: Globe,
  },
]

function StatusCard({ icon: Icon, title, desc, service }) {
  const ok = service?.status === 'ready' || service?.status === 'available'
  const optional = service?.status === 'optional_disabled'
  const warn = service?.status === 'model_missing' || service?.status === 'not_installed' || service?.status === 'key_missing'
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
  const [savingProfile, setSavingProfile] = useState(false)

  // LLM Provider Config state
  const [llmConfig, setLlmConfig] = useState(null)
  const [provider, setProvider] = useState('ollama')
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState('http://localhost:11434')
  const [ollamaModel, setOllamaModel] = useState('gemma3:4b')
  const [geminiModel, setGeminiModel] = useState('gemini-2.5-flash')
  const [geminiKeyInput, setGeminiKeyInput] = useState('')
  const [showGeminiKey, setShowGeminiKey] = useState(false)
  const [openrouterModel, setOpenrouterModel] = useState('google/gemma-3-4b-it:free')
  const [openrouterKeyInput, setOpenrouterKeyInput] = useState('')
  const [showOpenrouterKey, setShowOpenrouterKey] = useState(false)

  const [savingLlm, setSavingLlm] = useState(false)
  const [testingLlm, setTestingLlm] = useState(false)
  const [testResult, setTestResult] = useState(null)

  const [status, setStatus] = useState(null)
  const [checking, setChecking] = useState(true)

  const syncFromConfig = (cfg) => {
    setLlmConfig(cfg)
    setProvider(cfg.provider || 'ollama')
    setOllamaBaseUrl(cfg.ollama_base_url || 'http://localhost:11434')
    setOllamaModel(cfg.ollama_model || 'gemma3:4b')
    setGeminiModel(cfg.gemini_model || 'gemini-2.5-flash')
    setOpenrouterModel(cfg.openrouter_model || 'google/gemma-3-4b-it:free')
  }

  const checkStatus = async () => {
    setChecking(true)
    try {
      const [sysRes, cfgRes] = await Promise.all([api.getSystemStatus(), api.getLlmConfig()])
      setStatus(sysRes)
      syncFromConfig(cfgRes)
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
    setSavingProfile(true)
    try {
      await updateProfile({ full_name: fullName, target_role: targetRole })
      toast.success('Profile updated.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingProfile(false)
    }
  }

  const buildLlmPayload = () => ({
    provider,
    ollama_base_url: ollamaBaseUrl.trim(),
    ollama_model: ollamaModel.trim(),
    gemini_model: geminiModel.trim(),
    openrouter_model: openrouterModel.trim(),
    ...(geminiKeyInput.trim() ? { gemini_api_key: geminiKeyInput.trim() } : {}),
    ...(openrouterKeyInput.trim() ? { openrouter_api_key: openrouterKeyInput.trim() } : {}),
  })

  const handleSaveLlm = async () => {
    setSavingLlm(true)
    setTestResult(null)
    try {
      const updated = await api.updateLlmConfig(buildLlmPayload())
      syncFromConfig(updated)
      setGeminiKeyInput('')
      setOpenrouterKeyInput('')
      const sysRes = await api.getSystemStatus()
      setStatus(sysRes)
      toast.success(`Active AI model switched to ${updated.provider_label} (${updated.active_model}).`)
      window.dispatchEvent(new CustomEvent('interviewai:llm-updated', { detail: sysRes }))
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingLlm(false)
    }
  }

  const handleClearKey = async (target) => {
    try {
      const updated = await api.updateLlmConfig(
        target === 'gemini' ? { clear_gemini_key: true } : { clear_openrouter_key: true }
      )
      syncFromConfig(updated)
      if (target === 'gemini') setGeminiKeyInput('')
      else setOpenrouterKeyInput('')
      const sysRes = await api.getSystemStatus()
      setStatus(sysRes)
      toast.info(`Removed saved ${target === 'gemini' ? 'Gemini' : 'OpenRouter'} API key.`)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleTestLlm = async () => {
    setTestingLlm(true)
    setTestResult(null)
    try {
      const res = await api.testLlmConfig(buildLlmPayload())
      setTestResult({ ok: true, message: res.message })
      toast.success(res.message)
    } catch (err) {
      setTestResult({ ok: false, message: err.message })
      toast.error(err.message)
    } finally {
      setTestingLlm(false)
    }
  }

  const ollamaModels = llmConfig?.ollama_available_models || []
  const geminiPresets = llmConfig?.presets?.gemini || []
  const openrouterPresets = llmConfig?.presets?.openrouter || []

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-400">Configuration</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
          AI Provider & Settings
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Switch cleanly between local Ollama, Google Gemini (free tier), or any OpenRouter API key. Speech stays local.
        </p>
      </div>

      {/* AI Model Provider Switcher */}
      <section className="card-surface p-6 space-y-6 border-indigo-500/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">AI Model Provider</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Active now:{' '}
              <span className="text-indigo-300 font-medium">
                {llmConfig?.provider_label || 'Ollama (Local)'} · {llmConfig?.active_model || 'gemma3:4b'}
              </span>
            </p>
          </div>
          <span className="badge bg-white/[0.04] border-white/[0.1] text-slate-300 text-[11px]">
            <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
            Keys stored locally (gitignored)
          </span>
        </div>

        {/* 3 Provider Cards */}
        <div className="grid sm:grid-cols-3 gap-3">
          {PROVIDERS.map((p) => {
            const Icon = p.icon
            const active = provider === p.id
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => { setProvider(p.id); setTestResult(null) }}
                className={`text-left rounded-xl border p-4 transition-all ${
                  active
                    ? 'border-indigo-500/60 bg-indigo-500/12 ring-1 ring-indigo-500/30'
                    : 'border-white/[0.08] bg-white/[0.02] hover:border-white/[0.18]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${active ? 'bg-indigo-500/25 text-indigo-200' : 'bg-white/[0.05] text-slate-400'}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-300 border border-white/[0.08]">
                    {p.badge}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white">{p.title}</p>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{p.desc}</p>
              </button>
            )
          })}
        </div>

        {/* Provider-Specific Form */}
        <div className="rounded-xl border border-white/[0.08] bg-[#090D16] p-5 space-y-4">
          {provider === 'ollama' && (
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1.5">Ollama Base URL</label>
                <input
                  className="input-field font-mono text-xs"
                  value={ollamaBaseUrl}
                  onChange={(e) => setOllamaBaseUrl(e.target.value)}
                  placeholder="http://localhost:11434"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1.5">Local Model</label>
                {ollamaModels.length > 0 ? (
                  <select
                    className="input-field font-mono text-xs"
                    value={ollamaModels.includes(ollamaModel) ? ollamaModel : '__custom__'}
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') setOllamaModel(e.target.value)
                    }}
                  >
                    {ollamaModels.map((m) => (
                      <option key={m} value={m} className="bg-[#0D111A]">{m}</option>
                    ))}
                    {!ollamaModels.includes(ollamaModel) && (
                      <option value="__custom__" className="bg-[#0D111A]">{ollamaModel} (custom)</option>
                    )}
                  </select>
                ) : (
                  <input
                    className="input-field font-mono text-xs"
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                    placeholder="gemma3:4b"
                  />
                )}
              </div>
            </div>
          )}

          {provider === 'gemini' && (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">Google Gemini API Key</label>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-indigo-400 hover:text-indigo-300"
                  >
                    Get free key at Google AI Studio ↗
                  </a>
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showGeminiKey ? 'text' : 'password'}
                      className="input-field font-mono text-xs pr-10"
                      value={geminiKeyInput}
                      onChange={(e) => setGeminiKeyInput(e.target.value)}
                      placeholder={
                        llmConfig?.has_gemini_key
                          ? `Saved (${llmConfig.gemini_key_masked}) — paste new key to replace`
                          : 'Paste your AIza... Gemini API key'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setShowGeminiKey((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      aria-label="Toggle API key visibility"
                    >
                      {showGeminiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {llmConfig?.has_gemini_key && (
                    <button
                      type="button"
                      onClick={() => handleClearKey('gemini')}
                      className="btn-secondary px-3 text-rose-300 border-rose-500/25 hover:bg-rose-500/10"
                      title="Remove saved Gemini key"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1.5">Preset Free-Tier Model</label>
                  <select
                    className="input-field text-xs"
                    value={geminiPresets.some((m) => m.id === geminiModel) ? geminiModel : ''}
                    onChange={(e) => { if (e.target.value) setGeminiModel(e.target.value) }}
                  >
                    {geminiPresets.map((m) => (
                      <option key={m.id} value={m.id} className="bg-[#0D111A]">{m.label}</option>
                    ))}
                    <option value="" className="bg-[#0D111A]">Custom model ID...</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1.5">Model ID</label>
                  <input
                    className="input-field font-mono text-xs"
                    value={geminiModel}
                    onChange={(e) => setGeminiModel(e.target.value)}
                    placeholder="gemini-2.5-flash"
                  />
                </div>
              </div>
            </div>
          )}

          {provider === 'openrouter' && (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">OpenRouter API Key</label>
                  <a
                    href="https://openrouter.ai/keys"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-indigo-400 hover:text-indigo-300"
                  >
                    Get key at openrouter.ai/keys ↗
                  </a>
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showOpenrouterKey ? 'text' : 'password'}
                      className="input-field font-mono text-xs pr-10"
                      value={openrouterKeyInput}
                      onChange={(e) => setOpenrouterKeyInput(e.target.value)}
                      placeholder={
                        llmConfig?.has_openrouter_key
                          ? `Saved (${llmConfig.openrouter_key_masked}) — paste new key to replace`
                          : 'Paste your sk-or-v1-... OpenRouter API key'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setShowOpenrouterKey((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      aria-label="Toggle API key visibility"
                    >
                      {showOpenrouterKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {llmConfig?.has_openrouter_key && (
                    <button
                      type="button"
                      onClick={() => handleClearKey('openrouter')}
                      className="btn-secondary px-3 text-rose-300 border-rose-500/25 hover:bg-rose-500/10"
                      title="Remove saved OpenRouter key"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1.5">Popular Free Models</label>
                  <select
                    className="input-field text-xs"
                    value={openrouterPresets.some((m) => m.id === openrouterModel) ? openrouterModel : ''}
                    onChange={(e) => { if (e.target.value) setOpenrouterModel(e.target.value) }}
                  >
                    {openrouterPresets.map((m) => (
                      <option key={m.id} value={m.id} className="bg-[#0D111A]">{m.label}</option>
                    ))}
                    <option value="" className="bg-[#0D111A]">Custom OpenRouter model ID...</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1.5">Model ID (paste any OpenRouter model)</label>
                  <input
                    className="input-field font-mono text-xs"
                    value={openrouterModel}
                    onChange={(e) => setOpenrouterModel(e.target.value)}
                    placeholder="google/gemma-3-4b-it:free"
                  />
                </div>
              </div>
            </div>
          )}

          {testResult && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                testResult.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              {testResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={handleTestLlm}
              disabled={testingLlm || savingLlm}
              className="btn-secondary text-xs"
            >
              {testingLlm ? <LoadingSpinner size="sm" label="Testing..." /> : <><Zap className="h-3.5 w-3.5 text-sky-400" /> Test Connection</>}
            </button>
            <button
              type="button"
              onClick={handleSaveLlm}
              disabled={savingLlm || testingLlm}
              className="btn-primary text-xs"
            >
              {savingLlm ? <LoadingSpinner size="sm" label="Saving..." /> : <><Save className="h-3.5 w-3.5" /> Save & Activate</>}
            </button>
          </div>
        </div>
      </section>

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
          <button type="submit" disabled={savingProfile} className="btn-primary text-xs">
            <Save className="h-3.5 w-3.5" />
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Diagnostics */}
      <section className="card-surface p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">AI & Voice Engine Health</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Voice STT (Faster-Whisper) and TTS (Kokoro 82M) always run locally on CPU.
            </p>
          </div>
          <button onClick={checkStatus} disabled={checking} className="btn-secondary text-xs shrink-0">
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            Re-check
          </button>
        </div>

        {checking && !status ? (
          <div className="py-10 flex justify-center">
            <LoadingSpinner label="Checking AI services..." />
          </div>
        ) : status && (
          <div className="space-y-3">
            <StatusCard
              icon={Cpu}
              title={`${status.active_provider_label || 'LLM'} · ${status.active_model || 'gemma3:4b'}`}
              desc="Resume JSON parsing, question generation, follow-ups, evaluations & reports"
              service={status.services?.llm || status.services?.ollama}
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

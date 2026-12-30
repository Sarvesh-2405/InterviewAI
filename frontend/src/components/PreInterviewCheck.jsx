import { useCallback, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Mic,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Square,
  Volume2,
  Info,
} from 'lucide-react'
import LoadingSpinner from './LoadingSpinner'
import { useAudioRecorder } from '../hooks/useAudioRecorder'
import { useSpeechPlayer } from '../hooks/useSpeechPlayer'
import { api } from '../services/api'
import { formatDuration } from '../utils/format'

const VERIFY_PHRASES = [
  'I am ready to begin my mock interview with InterviewAI.',
  'My microphone is clear and I can answer technical questions today.',
  'I built projects using Python and React to solve real problems.',
]

export default function PreInterviewCheck({
  mode = 'voice',
  proctor,
  onComplete,
}) {
  const [phraseIdx, setPhraseIdx] = useState(0)
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState(null)
  const [verifyError, setVerifyError] = useState(null)
  const [speakerTesting, setSpeakerTesting] = useState(false)
  const [speakerError, setSpeakerError] = useState(null)
  const [speakerTested, setSpeakerTested] = useState(false)

  const expectedPhrase = VERIFY_PHRASES[phraseIdx]
  const speech = useSpeechPlayer()

  const runVerify = useCallback(
    async (result) => {
      if (!result?.blob || result.blob.size < 400) {
        setVerifyError('Recording was too short. Speak the full line clearly and try again.')
        return
      }
      setVerifyError(null)
      setVerifying(true)
      try {
        const res = await api.verifyVoice(result.blob, expectedPhrase, result.filename)
        setVerifyResult(res)
      } catch (err) {
        setVerifyError(err.message || 'Voice verification failed.')
      } finally {
        setVerifying(false)
      }
    },
    [expectedPhrase]
  )

  const recorder = useAudioRecorder({
    autoStopOnSilence: true,
    silenceDurationMs: 2800,
    onAutoStop: (res) => runVerify(res),
  })

  const handleToggleMicCheck = async () => {
    if (recorder.isRecording) {
      const res = await recorder.stopRecording()
      if (res) await runVerify(res)
      return
    }
    if (speech.isSpeaking) speech.stop()
    setVerifyResult(null)
    setVerifyError(null)
    proctor?.setIgnoreBlurForMs?.(5000)
    await recorder.startRecording()
  }

  const handleTestSpeaker = async () => {
    setSpeakerError(null)
    setSpeakerTesting(true)
    try {
      const tts = await api.synthesizeSpeech(
        'Hello! This is a quick speaker check from InterviewAI. If you can hear this clearly, your audio is ready.'
      )
      if (tts?.url) {
        speech.playUrl(tts.url)
        setSpeakerTested(true)
      }
    } catch (err) {
      setSpeakerError(err.message || 'Kokoro TTS failed to synthesize test audio.')
    } finally {
      setSpeakerTesting(false)
    }
  }

  const handleShareScreen = async () => {
    await proctor.requestNotificationPermission()
    await proctor.startScreenShare()
  }

  const voiceOk = mode !== 'voice' || Boolean(verifyResult?.verified)
  const screenOk = Boolean(proctor?.isSharing)

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-3xl mx-auto space-y-6"
    >
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Pre-Interview System Check
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Verify Audio & Screen Sharing
        </h2>
        <p className="text-sm text-slate-400 max-w-xl mx-auto">
          Quickly confirm your microphone picks up your voice clearly and enable entire-screen proctoring before Question 1.
        </p>
      </div>

      {/* Step 1: Voice & Speaker Check */}
      {mode === 'voice' && (
        <section className="card-surface p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-300">
                <Mic className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">1. Voice & Microphone Verification</h3>
                <p className="text-xs text-slate-400">Read the sentence aloud so Faster-Whisper can verify your mic clarity.</p>
              </div>
            </div>
            {verifyResult?.verified && (
              <span className="badge bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                <CheckCircle2 className="h-3.5 w-3.5" /> Verified
              </span>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#070A12] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-wider text-indigo-300 font-semibold">
                Repeat this line
              </span>
              <button
                type="button"
                onClick={() => {
                  setPhraseIdx((i) => (i + 1) % VERIFY_PHRASES.length)
                  setVerifyResult(null)
                  setVerifyError(null)
                }}
                className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
              >
                <RefreshCw className="h-3 w-3" /> New line
              </button>
            </div>
            <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
              "{expectedPhrase}"
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleToggleMicCheck}
              disabled={verifying}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all border ${
                recorder.isRecording
                  ? 'bg-rose-500 border-rose-400 text-white shadow-[0_0_24px_rgba(244,63,94,0.45)]'
                  : 'bg-indigo-500/20 border-indigo-400/40 text-indigo-100 hover:bg-indigo-500/30'
              } disabled:opacity-50`}
            >
              {recorder.isRecording ? (
                <><Square className="h-4 w-4 fill-current" /> Stop & Verify ({formatDuration(recorder.recordingSeconds)})</>
              ) : verifying ? (
                <LoadingSpinner size="sm" label="Checking voice..." />
              ) : (
                <><Mic className="h-4 w-4" /> Record & Verify Voice</>
              )}
            </button>

            <button
              type="button"
              onClick={handleTestSpeaker}
              disabled={speakerTesting || speech.isSpeaking}
              className="btn-secondary text-sm"
            >
              {speakerTesting ? (
                <LoadingSpinner size="sm" label="Synthesizing..." />
              ) : (
                <><Volume2 className="h-4 w-4 text-sky-300" /> {speakerTested ? 'Replay Speaker Test' : 'Test Speaker (Kokoro)'}</>
              )}
            </button>
          </div>

          {recorder.isRecording && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Live mic level</span>
                <span>{Math.round(recorder.audioLevel * 100)}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all duration-75"
                  style={{ width: `${Math.min(100, Math.round(recorder.audioLevel * 100))}%` }}
                />
              </div>
            </div>
          )}

          {(recorder.error || verifyError || speakerError) && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 space-y-1">
              {recorder.error && <p>{recorder.error}</p>}
              {verifyError && <p>{verifyError}</p>}
              {speakerError && <p>{speakerError}</p>}
            </div>
          )}

          {verifyResult && (
            <div
              className={`rounded-xl border p-4 space-y-2 ${
                verifyResult.verified
                  ? 'border-emerald-500/30 bg-emerald-500/10'
                  : 'border-amber-500/30 bg-amber-500/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-sm font-semibold ${verifyResult.verified ? 'text-emerald-200' : 'text-amber-200'}`}>
                  {verifyResult.message}
                </span>
                <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-black/30 text-white shrink-0">
                  {verifyResult.match_score}%
                </span>
              </div>
              <p className="text-xs text-slate-300">
                <span className="text-slate-400">Heard:</span>{' '}
                {verifyResult.transcript ? `"${verifyResult.transcript}"` : '(no speech detected)'}
              </p>
              {!verifyResult.verified && verifyResult.missing_words?.length > 0 && (
                <p className="text-[11px] text-amber-200/80">
                  Missed words: {verifyResult.missing_words.join(', ')}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Step 2: Entire Screen Sharing & Anti-Cheat Proctoring */}
      <section className="card-surface p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-sky-300">
              <Monitor className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">
                {mode === 'voice' ? '2.' : '1.'} Entire-Screen Sharing & Anti-Cheat Alerts
              </h3>
              <p className="text-xs text-slate-400">
                Select <strong className="text-slate-200">Entire Screen</strong> when prompted so InterviewAI can monitor tab & window focus.
              </p>
            </div>
          </div>
          {proctor?.isSharing && (
            <span
              className={`badge ${
                proctor.isEntireScreen
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
            >
              {proctor.isEntireScreen ? <><CheckCircle2 className="h-3.5 w-3.5" /> Full Screen</> : 'Partial Share'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleShareScreen}
            className={proctor?.isSharing ? 'btn-secondary' : 'btn-primary'}
          >
            <Monitor className="h-4 w-4" />
            {proctor?.isSharing ? 'Change Shared Screen' : 'Share Entire Screen'}
          </button>

          {proctor?.notifPermission !== 'granted' && proctor?.notifPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={() => proctor.requestNotificationPermission()}
              className="btn-ghost text-xs border border-white/[0.08] bg-white/[0.03]"
            >
              <Bell className="h-3.5 w-3.5 text-indigo-300" />
              Enable Popup Notifications
            </button>
          )}

          {proctor?.notifPermission === 'granted' && (
            <span className="text-xs text-emerald-300 inline-flex items-center gap-1.5">
              <Bell className="h-3.5 w-3.5" /> Desktop popups enabled
            </span>
          )}
        </div>

        {proctor?.shareError && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{proctor.shareError}</span>
          </div>
        )}

        {proctor?.isSharing && !proctor?.isEntireScreen && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              You shared only a <strong>{proctor.displaySurface === 'browser' ? 'single tab' : 'single window'}</strong>.
              For full monitoring, click "Change Shared Screen" and choose the <strong>Entire Screen</strong> tab.
            </span>
          </div>
        )}

        <p className="text-[11px] text-slate-500 flex items-start gap-1.5 leading-relaxed">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          If you switch tabs, minimize the browser, open another window/app, exit fullscreen, or stop sharing, a popup alert is triggered and logged. Note: browsers restrict reading external app names or URLs directly from screen pixels for privacy.
        </p>
      </section>

      {/* Start Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
        <button
          type="button"
          onClick={() => onComplete({ proctorEnabled: Boolean(proctor?.isSharing), skipped: true })}
          className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
        >
          Skip checks and start without proctoring →
        </button>

        <button
          type="button"
          onClick={() => onComplete({ proctorEnabled: Boolean(proctor?.isSharing), skipped: false })}
          className="btn-primary px-7 py-3 text-sm w-full sm:w-auto"
        >
          {voiceOk && screenOk ? 'Start Proctored Interview' : 'Enter Interview Room'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </motion.div>
  )
}

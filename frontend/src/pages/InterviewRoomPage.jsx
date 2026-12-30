import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileBarChart2,
  Mic,
  MicOff,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  Sparkles,
  Info,
} from 'lucide-react'
import AIAvatar from '../components/AIAvatar'
import LoadingSpinner from '../components/LoadingSpinner'
import PreInterviewCheck from '../components/PreInterviewCheck'
import { useToast } from '../context/ToastContext'
import { useAudioRecorder } from '../hooks/useAudioRecorder'
import { useScreenProctor } from '../hooks/useScreenProctor'
import { useSpeechPlayer } from '../hooks/useSpeechPlayer'
import { useTimer } from '../hooks/useTimer'
import { api, getInterviewWsUrl } from '../services/api'
import { formatDuration, interviewTypeLabel, qualityLabel, scoreBadgeClasses } from '../utils/format'

export default function InterviewRoomPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()

  const [interview, setInterview] = useState(null)
  const [currentQuestion, setCurrentQuestion] = useState(null)
  const [evaluation, setEvaluation] = useState(null)
  const [suggestedAction, setSuggestedAction] = useState(null)

  const [answerText, setAnswerText] = useState('')
  const [originalTranscript, setOriginalTranscript] = useState(null)
  const [answerDuration, setAnswerDuration] = useState(null)

  const [loading, setLoading] = useState(true)
  const [generatingQ, setGeneratingQ] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [evaluating, setEvaluating] = useState(false)
  const [ending, setEnding] = useState(false)
  const [audioError, setAudioError] = useState(null)
  const [sttError, setSttError] = useState(null)
  const [aiError, setAiError] = useState(null)
  const [wsConnected, setWsConnected] = useState(false)

  const [isPaused, setIsPaused] = useState(false)
  const [showPreCheck, setShowPreCheck] = useState(false)
  const [proctorEnabled, setProctorEnabled] = useState(false)
  const [violationCount, setViolationCount] = useState(0)

  const isTimerRunning = Boolean(interview) && !showPreCheck && !isPaused && interview.status === 'in_progress' && !ending
  const [elapsedSeconds, setElapsedSeconds] = useTimer(interview?.elapsed_seconds || 0, isTimerRunning)

  const wsRef = useRef(null)
  const initializedRef = useRef(false)
  const elapsedRef = useRef(elapsedSeconds)
  useEffect(() => { elapsedRef.current = elapsedSeconds }, [elapsedSeconds])

  // Screen-sharing & anti-cheat proctoring hook
  const proctor = useScreenProctor({
    active: proctorEnabled && !showPreCheck && !isPaused && !ending,
    onViolation: useCallback(
      (alert) => {
        setViolationCount((c) => c + 1)
        api.logProctorEvent(id, {
          event_type: alert.eventType,
          detail: alert.detail,
          elapsed_seconds: elapsedRef.current,
        }).catch(() => {})
      },
      [id]
    ),
  })

  // Kokoro TTS player
  const speech = useSpeechPlayer()

  // Handle completed microphone recording -> send to Faster-Whisper backend
  const transcribeBlob = useCallback(async (result) => {
    if (!result?.blob || result.blob.size < 400) {
      toast.error('Recording was too short. Please try speaking again.')
      return
    }
    setSttError(null)
    setTranscribing(true)
    setAnswerDuration(result.durationSeconds || null)
    try {
      const data = await api.transcribeAudio(result.blob, result.filename)
      const text = (data.text || '').trim()
      if (!text) {
        toast.info('No clear speech was detected. Please try recording again or type your answer.')
      } else {
        setAnswerText((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))
        setOriginalTranscript((prev) => (prev ? `${prev} ${text}` : text))
        toast.success(`Transcribed locally in ${data.processing_seconds ?? 1}s. Review & edit before submitting.`)
      }
    } catch (err) {
      setSttError({
        message: err.message,
        setupInstructions: err.setupInstructions || [],
      })
      toast.error('Local transcription failed. You can still type your answer below.')
    } finally {
      setTranscribing(false)
    }
  }, [toast])

  // Browser mic recorder with silence pause detection
  const recorder = useAudioRecorder({
    autoStopOnSilence: true,
    silenceDurationMs: 4000,
    onAutoStop: (result) => {
      transcribeBlob(result)
    },
  })

  const playQuestionAudio = useCallback(async (q) => {
    if (!q || interview?.mode === 'text') return
    if (q.audio_url) {
      speech.playUrl(q.audio_url)
      return
    }
    // Synthesize on demand if not pre-generated
    try {
      setAudioError(null)
      const tts = await api.synthesizeSpeech(q.question_text)
      if (tts?.url) {
        setCurrentQuestion((prev) => (prev && prev.id === q.id ? { ...prev, audio_url: tts.url } : prev))
        speech.playUrl(tts.url)
      }
    } catch (err) {
      setAudioError(err.message)
    }
  }, [interview?.mode, speech])

  const startFirstQuestion = useCallback(async (ivObj) => {
    setGeneratingQ(true)
    setAiError(null)
    try {
      const started = await api.startInterview(id)
      if (started.question) {
        setCurrentQuestion(started.question)
        setInterview((prev) => ({
          ...prev,
          status: started.interview_status,
          current_question_index: started.question.question_number,
          questions: [started.question],
        }))
        if (started.audio_error) setAudioError(started.audio_error)
        if ((ivObj?.mode || interview?.mode) === 'voice' && started.question.audio_url) {
          speech.playUrl(started.question.audio_url)
        }
      }
    } catch (err) {
      setAiError({
        message: err.message,
        setupInstructions: err.setupInstructions || [],
      })
    } finally {
      setGeneratingQ(false)
    }
  }, [id, interview?.mode, speech])

  // Start / Load interview session
  const loadSession = useCallback(async () => {
    setLoading(true)
    setAiError(null)
    try {
      const iv = await api.getInterview(id)
      setInterview(iv)
      setElapsedSeconds(iv.elapsed_seconds || 0)
      setIsPaused(iv.status === 'paused')
      setViolationCount(iv.proctor_violations || 0)

      if (iv.questions && iv.questions.length > 0) {
        setShowPreCheck(false)
        const last = iv.questions[iv.questions.length - 1]
        setCurrentQuestion(last)
        if (last.evaluation) {
          setEvaluation(last.evaluation)
          setAnswerText(last.candidate_answer || '')
          setOriginalTranscript(last.original_transcript || null)
          setSuggestedAction(
            last.question_number >= iv.total_questions
              ? 'complete'
              : last.evaluation.answer_quality === 'strong'
              ? 'follow_up'
              : last.evaluation.answer_quality === 'partial'
              ? 'clarification'
              : 'next_topic'
          )
        } else if (iv.mode === 'voice' && last.audio_url) {
          speech.playUrl(last.audio_url)
        }
      } else if (iv.status !== 'completed' && iv.status !== 'abandoned') {
        // Show pre-interview Voice Verification & Entire-Screen Proctoring check before Question 1
        setShowPreCheck(true)
      }
    } catch (err) {
      toast.error(err.message)
      navigate('/dashboard')
    } finally {
      setLoading(false)
    }
  }, [id, navigate, setElapsedSeconds, toast]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleCompletePreCheck = useCallback(
    async ({ proctorEnabled: enableProctor }) => {
      setProctorEnabled(enableProctor)
      setShowPreCheck(false)
      if (enableProctor && !proctor.isFullscreen) {
        proctor.enterFullscreen()
      }
      if (!currentQuestion) {
        await startFirstQuestion(interview)
      }
    },
    [currentQuestion, interview, proctor, startFirstQuestion]
  )

  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true
      loadSession()
    }
  }, [loadSession])

  // WebSocket live status connection
  useEffect(() => {
    if (!id) return
    const ws = new WebSocket(getInterviewWsUrl(id))
    wsRef.current = ws
    ws.onopen = () => setWsConnected(true)
    ws.onclose = () => setWsConnected(false)
    ws.onerror = () => setWsConnected(false)
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data)
        if (msg.type === 'state_changed') {
          setIsPaused(msg.status === 'paused')
        }
      } catch {
        // ignore malformed ws frame
      }
    }
    return () => {
      ws.close()
    }
  }, [id])

  // Prevent recording AI voice while interviewer is speaking
  const handleToggleMic = async () => {
    if (isPaused) return
    if (recorder.isRecording) {
      const result = await recorder.stopRecording()
      if (result) await transcribeBlob(result)
      return
    }
    // Stop Kokoro playback before activating mic to prevent acoustic feedback
    if (speech.isSpeaking) speech.stop()
    setSttError(null)
    await recorder.startRecording()
  }

  const handleSubmitAnswer = async (skip = false) => {
    if (!currentQuestion || evaluating) return
    if (!skip && !answerText.trim()) {
      toast.error('Please record or type an answer before submitting, or click Skip.')
      return
    }
    if (recorder.isRecording) {
      recorder.cancelRecording()
    }
    if (speech.isSpeaking) speech.stop()

    setEvaluating(true)
    setAiError(null)
    try {
      const res = await api.submitAnswer(id, {
        question_id: currentQuestion.id,
        answer_text: skip ? '' : answerText.trim(),
        original_transcript: originalTranscript,
        answer_duration_seconds: answerDuration,
        is_skipped: skip,
        elapsed_seconds: elapsedSeconds,
      })
      setCurrentQuestion(res.question)
      setEvaluation(res.evaluation)
      setSuggestedAction(res.suggested_action)
      setInterview((prev) => ({
        ...prev,
        elapsed_seconds: elapsedSeconds,
        questions: (prev.questions || []).map((q) => (q.id === res.question.id ? res.question : q)),
      }))
    } catch (err) {
      setAiError({
        message: err.message,
        setupInstructions: err.setupInstructions || [],
      })
      toast.error(err.message)
    } finally {
      setEvaluating(false)
    }
  }

  const handleNextQuestion = async () => {
    if (suggestedAction === 'complete' || currentQuestion?.question_number >= interview?.total_questions) {
      await handleEndInterview(true)
      return
    }

    setGeneratingQ(true)
    setAiError(null)
    setAudioError(null)
    setSttError(null)
    speech.stop()
    try {
      const res = await api.nextQuestion(id)
      if (res.is_complete || !res.question) {
        await handleEndInterview(true)
        return
      }
      setCurrentQuestion(res.question)
      setEvaluation(null)
      setSuggestedAction(null)
      setAnswerText('')
      setOriginalTranscript(null)
      setAnswerDuration(null)
      if (res.audio_error) setAudioError(res.audio_error)
      setInterview((prev) => ({
        ...prev,
        current_question_index: res.question.question_number,
        questions: [...(prev.questions || []), res.question],
      }))
      if (interview?.mode === 'voice' && res.question.audio_url) {
        speech.playUrl(res.question.audio_url)
      }
    } catch (err) {
      setAiError({
        message: err.message,
        setupInstructions: err.setupInstructions || [],
      })
      toast.error(err.message)
    } finally {
      setGeneratingQ(false)
    }
  }

  const handlePauseResume = async () => {
    if (!interview) return
    const action = isPaused ? 'resume' : 'pause'
    if (action === 'pause') {
      speech.stop()
      if (recorder.isRecording) recorder.cancelRecording()
    }
    try {
      const updated = await api.updateInterviewState(id, action, elapsedSeconds)
      setInterview((prev) => ({ ...prev, status: updated.status }))
      setIsPaused(updated.status === 'paused')
      toast.info(action === 'pause' ? 'Interview paused.' : 'Interview resumed.')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const handleEndInterview = async (skipConfirm = false) => {
    if (!skipConfirm && !window.confirm('End this interview now and generate your performance report?')) {
      return
    }
    speech.stop()
    if (recorder.isRecording) recorder.cancelRecording()
    proctor.stopScreenShare()
    proctor.exitFullscreen()
    setEnding(true)
    try {
      const updated = await api.updateInterviewState(id, 'end', elapsedSeconds)
      if (updated.status === 'completed') {
        toast.info('Generating your detailed performance report...')
        try {
          await api.generateReport(id)
        } catch {
          // Report page will retry cleanly if needed
        }
        navigate(`/reports/${id}`)
      } else {
        navigate('/dashboard')
      }
    } catch (err) {
      toast.error(err.message)
      setEnding(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#07090F] flex flex-col items-center justify-center gap-4">
        <AIAvatar state="thinking" size="lg" />
        <p className="text-sm text-slate-300 font-medium mt-2">
          Preparing your interview room...
        </p>
      </div>
    )
  }

  const qNum = currentQuestion?.question_number || 0
  const totalQ = interview?.total_questions || 1
  const progressPct = Math.min(100, Math.round((qNum / totalQ) * 100))

  const avatarState = isPaused
    ? 'paused'
    : generatingQ || evaluating || transcribing
    ? 'thinking'
    : recorder.isRecording
    ? 'listening'
    : speech.isSpeaking
    ? 'speaking'
    : 'idle'

  const qMeta = evaluation ? qualityLabel(evaluation.answer_quality) : null

  return (
    <div className="min-h-screen bg-[#07090F] bg-grid-pattern text-slate-100 flex flex-col">
      {/* Minimal Distraction-Free Header */}
      <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#07090F]/90 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate('/dashboard')}
              className="btn-ghost p-2 text-slate-400 hover:text-white"
              title="Back to dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-white truncate">{interview?.title}</h1>
                <span className={`h-2 w-2 rounded-full shrink-0 ${wsConnected ? 'bg-emerald-400' : 'bg-slate-600'}`} title={wsConnected ? 'Live WebSocket connected' : 'REST sync active'} />
              </div>
              <p className="text-[11px] text-slate-400">
                {interviewTypeLabel(interview?.interview_type)} · {interview?.difficulty} · {interview?.mode === 'voice' ? 'Voice Mode' : 'Text Mode'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {!showPreCheck && (
              proctorEnabled && proctor.isSharing ? (
                <span
                  className={`hidden md:inline-flex badge text-[11px] ${
                    violationCount > 0
                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                      : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                  }`}
                  title={proctor.isEntireScreen ? 'Entire screen proctoring active' : 'Partial screen shared'}
                >
                  {violationCount > 0 ? <ShieldAlert className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                  {violationCount > 0 ? `${violationCount} Alert${violationCount > 1 ? 's' : ''}` : 'Proctored'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    await proctor.requestNotificationPermission()
                    const r = await proctor.startScreenShare()
                    if (r.ok) {
                      setProctorEnabled(true)
                      toast.success('Screen proctoring enabled.')
                    }
                  }}
                  className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] px-2.5 py-1.5 text-[11px] text-slate-300 transition-colors"
                  title="Enable entire-screen anti-cheat monitoring"
                >
                  <Monitor className="h-3.5 w-3.5 text-sky-400" />
                  Share Screen
                </button>
              )
            )}
            <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 font-mono text-xs text-slate-200">
              <Clock className="h-3.5 w-3.5 text-indigo-400" />
              {formatDuration(elapsedSeconds)}
            </div>
            <span className="badge bg-indigo-500/12 border-indigo-500/30 text-indigo-200 font-mono">
              Q {qNum} / {totalQ}
            </span>
            {!showPreCheck && (
              <button onClick={handlePauseResume} className="btn-secondary py-1.5 px-3 text-xs" disabled={ending}>
                {isPaused ? <><Play className="h-3.5 w-3.5" /> Resume</> : <><Pause className="h-3.5 w-3.5" /> Pause</>}
              </button>
            )}
            <button
              onClick={() => handleEndInterview(false)}
              disabled={ending}
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-200 transition-colors"
            >
              End
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-[3px] w-full bg-white/[0.05]">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.45 }}
            className="h-full bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-400"
          />
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        {showPreCheck ? (
          <PreInterviewCheck
            mode={interview?.mode || 'voice'}
            proctor={proctor}
            onComplete={handleCompletePreCheck}
          />
        ) : (
          <>
        {/* Local AI Error Banner */}
        {aiError && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 space-y-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-rose-100">{aiError.message}</p>
                {aiError.setupInstructions?.length > 0 && (
                  <ul className="mt-2 space-y-1 font-mono text-xs text-rose-200/80">
                    {aiError.setupInstructions.map((s, i) => <li key={i}>• {s}</li>)}
                  </ul>
                )}
              </div>
            </div>
            <button onClick={loadSession} className="btn-secondary text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> Retry Connection
            </button>
          </div>
        )}

        {/* AI Avatar + Current Question */}
        <section className="glass-panel p-6 sm:p-8 text-center relative overflow-hidden">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-indigo-500/10 to-transparent" />

          <div className="relative flex flex-col items-center">
            <AIAvatar state={avatarState} audioLevel={recorder.audioLevel} size="lg" />

            {/* Current Question Text */}
            <div className="mt-6 w-full max-w-2xl">
              {generatingQ ? (
                <div className="py-6 flex flex-col items-center gap-2">
                  <LoadingSpinner label="Gemma 3:4B is formulating your next question..." />
                </div>
              ) : currentQuestion ? (
                <motion.div
                  key={currentQuestion.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-3"
                >
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    {currentQuestion.topic && (
                      <span className="badge bg-white/[0.05] border-white/[0.1] text-slate-300 text-[11px]">
                        {currentQuestion.topic}
                      </span>
                    )}
                    {currentQuestion.is_follow_up && (
                      <span className="badge bg-violet-500/15 border-violet-500/30 text-violet-200 text-[11px]">
                        <Sparkles className="h-3 w-3" /> Follow-up Question
                      </span>
                    )}
                  </div>

                  <p className="text-lg sm:text-xl font-medium text-white leading-relaxed">
                    {currentQuestion.question_text}
                  </p>

                  {/* Kokoro Voice Playback Controls */}
                  {interview?.mode === 'voice' && (
                    <div className="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => (currentQuestion.audio_url ? speech.replay() : playQuestionAudio(currentQuestion))}
                        className="btn-ghost text-xs border border-white/[0.08] bg-white/[0.03]"
                        disabled={speech.isSpeaking}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {currentQuestion.audio_url ? 'Replay Question' : 'Generate Voice'}
                      </button>
                      <button
                        type="button"
                        onClick={speech.toggleMute}
                        className="btn-ghost text-xs border border-white/[0.08] bg-white/[0.03]"
                      >
                        {speech.isMuted ? <><VolumeX className="h-3.5 w-3.5 text-amber-400" /> Unmuted off</> : <><Volume2 className="h-3.5 w-3.5 text-indigo-300" /> Audio On</>}
                      </button>
                    </div>
                  )}

                  {(audioError || speech.playbackError) && (
                    <p className="text-xs text-amber-300/90 mt-2">
                      {audioError || speech.playbackError}
                    </p>
                  )}
                </motion.div>
              ) : (
                <p className="text-sm text-slate-400 py-4">Waiting for question generation...</p>
              )}
            </div>
          </div>
        </section>

        {/* Answer & Voice Input Area (hidden only after ending) */}
        {currentQuestion && !generatingQ && !evaluation && (
          <section className="card-surface p-6 space-y-5">
            {/* Voice Recorder Control Bar */}
            {interview?.mode === 'voice' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.07]">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={isPaused || transcribing || evaluating}
                    className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${
                      recorder.isRecording
                        ? 'bg-rose-500 border-rose-400 text-white shadow-[0_0_28px_rgba(244,63,94,0.5)]'
                        : 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/30'
                    } disabled:opacity-50`}
                    aria-label={recorder.isRecording ? 'Stop recording' : 'Start recording'}
                  >
                    {recorder.isRecording ? <Square className="h-5 w-5 fill-current" /> : <Mic className="h-6 w-6" />}
                  </button>

                  <div>
                    <p className="text-sm font-semibold text-white">
                      {transcribing
                        ? 'Transcribing locally with Faster-Whisper...'
                        : recorder.isRecording
                        ? `Recording · ${formatDuration(recorder.recordingSeconds)}`
                        : speech.isSpeaking
                        ? 'Listen to the question (clicking mic will pause audio)'
                        : 'Click microphone to record your answer'}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {recorder.isRecording
                        ? recorder.silenceCountdown !== null
                          ? `Pause detected — stopping in ${recorder.silenceCountdown}s (or click Stop)`
                          : 'Speak clearly. Auto-pauses after silence or click Stop to transcribe.'
                        : 'Audio is transcribed locally after recording finishes — not streamed.'}
                    </p>
                    {recorder.isRecording && (
                      <div className="mt-2 h-1.5 w-48 rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all duration-75"
                          style={{ width: `${Math.min(100, Math.round(recorder.audioLevel * 100))}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {recorder.isRecording && (
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className="btn-secondary border-rose-500/30 text-rose-200 text-xs shrink-0"
                  >
                    <MicOff className="h-3.5 w-3.5" />
                    Stop & Transcribe
                  </button>
                )}
              </div>
            )}

            {(recorder.error || sttError) && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 space-y-1">
                <p className="font-medium">{recorder.error || sttError?.message}</p>
                {sttError?.setupInstructions?.map((s, i) => (
                  <p key={i} className="font-mono text-[11px] text-amber-200/80">• {s}</p>
                ))}
              </div>
            )}

            {/* Editable Transcript / Text Answer */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">
                  {interview?.mode === 'voice'
                    ? 'Your transcribed answer (review & edit before submitting)'
                    : 'Your answer'}
                </label>
                {answerText && (
                  <span className="text-[11px] text-slate-500 font-mono">
                    {answerText.trim().split(/\s+/).filter(Boolean).length} words
                  </span>
                )}
              </div>
              <textarea
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                disabled={isPaused || evaluating || transcribing}
                rows={5}
                placeholder={
                  interview?.mode === 'voice'
                    ? 'Speak into the microphone above — your Faster-Whisper transcription will appear here. You can also type or edit directly.'
                    : 'Write a clear, structured response covering your reasoning and practical examples...'
                }
                className="input-field resize-y text-sm leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => handleSubmitAnswer(true)}
                disabled={evaluating || transcribing || isPaused}
                className="btn-ghost text-xs text-slate-400"
              >
                <SkipForward className="h-3.5 w-3.5" />
                I don't know / Skip
              </button>

              <button
                type="button"
                onClick={() => handleSubmitAnswer(false)}
                disabled={evaluating || transcribing || isPaused || !answerText.trim()}
                className="btn-primary px-6"
              >
                {evaluating ? (
                  <LoadingSpinner size="sm" label="Evaluating with Gemma..." />
                ) : (
                  <>
                    Submit Answer
                    <Send className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {/* Evaluation Feedback Card */}
        <AnimatePresence>
          {evaluation && (
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              className="card-surface p-6 space-y-5 border-indigo-500/25"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
                <div className="flex items-center gap-3">
                  <span className={`badge font-mono text-sm px-3 py-1 ${scoreBadgeClasses(evaluation.score, 10)}`}>
                    {evaluation.score} / 10
                  </span>
                  {qMeta && <span className={`badge ${qMeta.cls}`}>{qMeta.text}</span>}
                </div>
                <span className="text-[11px] text-slate-400">
                  Evaluated locally by Gemma 3:4B
                </span>
              </div>

              {/* Sub-scores */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {[
                  { label: 'Correctness', val: evaluation.correctness },
                  { label: 'Relevance', val: evaluation.relevance },
                  { label: 'Concepts', val: evaluation.conceptual_understanding },
                  { label: 'Completeness', val: evaluation.completeness },
                  { label: 'Clarity', val: evaluation.clarity },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-center">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">{m.label}</p>
                    <p className="text-base font-bold font-mono text-white mt-0.5">{m.val}</p>
                  </div>
                ))}
              </div>

              {/* Feedback */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">Interviewer Feedback</h3>
                <p className="text-sm text-slate-200 leading-relaxed">{evaluation.feedback}</p>
              </div>

              {/* Strengths & Missing Points */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-2">
                  <h4 className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Strengths
                  </h4>
                  {evaluation.strengths?.length > 0 ? (
                    <ul className="space-y-1 text-xs text-slate-200 list-disc list-inside">
                      {evaluation.strengths.map((s, i) => <li key={i}>{s}</li>)}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-400 italic">No strengths noted for this turn.</p>
                  )}
                </div>

                <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 space-y-2">
                  <h4 className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" /> Missing / To Improve
                  </h4>
                  {evaluation.missing_points?.length > 0 ? (
                    <ul className="space-y-1 text-xs text-slate-200 list-disc list-inside">
                      {evaluation.missing_points.map((m, i) => <li key={i}>{m}</li>)}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-400 italic">Strong coverage of key points.</p>
                  )}
                </div>
              </div>

              {/* Ideal Answer */}
              <div className="rounded-xl border border-white/[0.08] bg-[#070A12] p-4 space-y-1.5">
                <h4 className="text-xs font-semibold text-sky-300">Ideal Answer Reference</h4>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{evaluation.ideal_answer}</p>
              </div>

              {/* Disclaimer */}
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 shrink-0" />
                AI scores are practice feedback only and not definitive measures of your ability.
              </p>

              {/* Next Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
                <span className="text-xs text-slate-400">
                  {suggestedAction === 'complete'
                    ? 'Final question completed! Ready to view your full report.'
                    : suggestedAction === 'follow_up'
                    ? 'Next: Deeper follow-up question on this topic'
                    : suggestedAction === 'clarification'
                    ? 'Next: Focused clarification question'
                    : 'Next: Moving on to another topic from your resume'}
                </span>

                <button
                  type="button"
                  onClick={handleNextQuestion}
                  disabled={generatingQ || ending}
                  className="btn-primary px-6"
                >
                  {suggestedAction === 'complete' ? (
                    <>
                      <FileBarChart2 className="h-4 w-4" />
                      {ending ? 'Generating Report...' : 'View Full Report'}
                    </>
                  ) : generatingQ ? (
                    <LoadingSpinner size="sm" label="Generating..." />
                  ) : (
                    <>
                      Next Question
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
          </>
        )}
      </main>

      {/* Proctoring Violation Popup Notification */}
      <AnimatePresence>
        {proctor.activeAlert && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={proctor.dismissAlert}
              className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-rose-500/40 bg-[#170C10]/95 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="h-11 w-11 shrink-0 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-300">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-rose-100">Anti-Cheat Alert</h3>
                  <p className="text-xs text-rose-300/80 font-mono mt-0.5">
                    Warning #{violationCount} · {(proctor.activeAlert.eventType || '').replace(/_/g, ' ')}
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-200 leading-relaxed">
                {proctor.activeAlert.detail}
              </p>

              <p className="text-[11px] text-slate-400">
                This event has been recorded on your interview session report. Please stay on this interview window without switching tabs or opening external apps.
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/[0.08]">
                {!proctor.isSharing && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await proctor.startScreenShare()
                      if (res.ok) proctor.dismissAlert()
                    }}
                    className="btn-secondary text-xs border-sky-500/30 text-sky-200"
                  >
                    <Monitor className="h-3.5 w-3.5" /> Re-share Screen
                  </button>
                )}
                {proctor.activeAlert.eventType === 'fullscreen_exit' && !proctor.isFullscreen && (
                  <button
                    type="button"
                    onClick={() => {
                      proctor.enterFullscreen()
                      proctor.dismissAlert()
                    }}
                    className="btn-secondary text-xs"
                  >
                    Return to Fullscreen
                  </button>
                )}
                <button
                  type="button"
                  onClick={proctor.dismissAlert}
                  className="btn-primary text-xs bg-gradient-to-r from-rose-500 to-orange-500"
                >
                  I Understand, Return
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}

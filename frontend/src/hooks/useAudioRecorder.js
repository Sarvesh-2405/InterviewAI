import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Browser microphone recorder with live audio-level metering and
 * client-side silence/pause detection.
 *
 * Captures a completed audio recording (Blob) to send to FastAPI + Faster-Whisper.
 */
export function useAudioRecorder({ autoStopOnSilence = true, silenceDurationMs = 3800, onAutoStop } = {}) {
  const [isRecording, setIsRecording] = useState(false)
  const [audioLevel, setAudioLevel] = useState(0) // 0..1
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [error, setError] = useState(null)
  const [silenceCountdown, setSilenceCountdown] = useState(null)

  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const audioCtxRef = useRef(null)
  const analyserRef = useRef(null)
  const rafRef = useRef(null)
  const timerRef = useRef(null)
  const startedAtRef = useRef(null)
  const lastVoiceRef = useRef(null)
  const hasSpokenRef = useRef(false)
  const resolveStopRef = useRef(null)
  const onAutoStopRef = useRef(onAutoStop)

  useEffect(() => {
    onAutoStopRef.current = onAutoStop
  }, [onAutoStop])

  const cleanup = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {})
      audioCtxRef.current = null
    }
    analyserRef.current = null
    setAudioLevel(0)
    setSilenceCountdown(null)
  }, [])

  useEffect(() => cleanup, [cleanup])

  const stopRecording = useCallback(() => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current
      if (!recorder || recorder.state === 'inactive') {
        cleanup()
        setIsRecording(false)
        resolve(null)
        return
      }
      resolveStopRef.current = resolve
      try {
        recorder.stop()
      } catch {
        cleanup()
        setIsRecording(false)
        resolve(null)
      }
    })
  }, [cleanup])

  const startRecording = useCallback(async () => {
    setError(null)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = 'Microphone recording is not supported in this browser. Please use Chrome, Edge, or Firefox.'
      setError(msg)
      return false
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      streamRef.current = stream
      chunksRef.current = []
      hasSpokenRef.current = false
      startedAtRef.current = Date.now()
      lastVoiceRef.current = Date.now()
      setRecordingSeconds(0)

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ]
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || ''
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }

      recorder.onstop = () => {
        const finalType = recorder.mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: finalType })
        const durationSec = startedAtRef.current
          ? Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
          : 0
        const ext = finalType.includes('ogg') ? 'ogg' : finalType.includes('mp4') ? 'mp4' : 'webm'
        cleanup()
        setIsRecording(false)

        const result = { blob, durationSeconds: durationSec, filename: `answer.${ext}` }
        if (resolveStopRef.current) {
          const r = resolveStopRef.current
          resolveStopRef.current = null
          r(result)
        } else if (onAutoStopRef.current) {
          onAutoStopRef.current(result)
        }
      }

      recorder.start(250)
      setIsRecording(true)

      // Timer
      timerRef.current = setInterval(() => {
        if (startedAtRef.current) {
          setRecordingSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000))
        }
      }, 250)

      // Volume meter + optional pause detection via Web Audio API
      const AudioContextCls = window.AudioContext || window.webkitAudioContext
      if (AudioContextCls) {
        const ctx = new AudioContextCls()
        audioCtxRef.current = ctx
        const source = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 512
        analyser.smoothingTimeConstant = 0.75
        source.connect(analyser)
        analyserRef.current = analyser

        const data = new Uint8Array(analyser.frequencyBinCount)
        const monitor = () => {
          if (!analyserRef.current) return
          analyserRef.current.getByteTimeDomainData(data)
          let sumSq = 0
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128
            sumSq += norm * norm
          }
          const rms = Math.sqrt(sumSq / data.length)
          const level = Math.min(1, rms * 4.2)
          setAudioLevel(level)

          const now = Date.now()
          if (level > 0.08) {
            hasSpokenRef.current = true
            lastVoiceRef.current = now
            setSilenceCountdown(null)
          } else if (autoStopOnSilence && hasSpokenRef.current && lastVoiceRef.current) {
            const silentMs = now - lastVoiceRef.current
            if (silentMs > 1200) {
              const remaining = Math.max(0, Math.ceil((silenceDurationMs - silentMs) / 1000))
              setSilenceCountdown(remaining)
            }
            if (silentMs >= silenceDurationMs && mediaRecorderRef.current?.state === 'recording') {
              mediaRecorderRef.current.stop()
              return
            }
          }

          rafRef.current = requestAnimationFrame(monitor)
        }
        rafRef.current = requestAnimationFrame(monitor)
      }

      return true
    } catch (err) {
      cleanup()
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setError('Microphone permission was denied. Please allow microphone access in your browser settings, or switch to Text mode.')
      } else if (err.name === 'NotFoundError') {
        setError('No microphone detected. Please connect a microphone or switch to Text mode.')
      } else {
        setError(`Could not access microphone: ${err.message || err}`)
      }
      return false
    }
  }, [autoStopOnSilence, silenceDurationMs, cleanup])

  const cancelRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current
    resolveStopRef.current = () => {}
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop()
    } else {
      cleanup()
      setIsRecording(false)
    }
  }, [cleanup])

  return {
    isRecording,
    audioLevel,
    recordingSeconds,
    silenceCountdown,
    error,
    setError,
    startRecording,
    stopRecording,
    cancelRecording,
  }
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { resolveMediaUrl } from '../services/api'

/**
 * Plays synthesized Kokoro 82M WAV audio with mute/unmute, replay, and speaking state.
 */
export function useSpeechPlayer({ onEnded } = {}) {
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [currentUrl, setCurrentUrl] = useState(null)
  const [playbackError, setPlaybackError] = useState(null)

  const audioRef = useRef(null)
  const mutedRef = useRef(isMuted)
  const onEndedRef = useRef(onEnded)

  useEffect(() => {
    mutedRef.current = isMuted
    if (audioRef.current) audioRef.current.muted = isMuted
  }, [isMuted])

  useEffect(() => {
    onEndedRef.current = onEnded
  }, [onEnded])

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }
    setIsSpeaking(false)
  }, [])

  const playUrl = useCallback((url) => {
    if (!url) return
    const fullUrl = resolveMediaUrl(url)
    setCurrentUrl(fullUrl)
    setPlaybackError(null)

    if (!audioRef.current) {
      audioRef.current = new Audio()
    }
    const audio = audioRef.current
    audio.pause()
    audio.src = fullUrl
    audio.muted = mutedRef.current

    audio.onplay = () => setIsSpeaking(true)
    audio.onended = () => {
      setIsSpeaking(false)
      if (onEndedRef.current) onEndedRef.current()
    }
    audio.onerror = () => {
      setIsSpeaking(false)
      setPlaybackError('Could not play question audio.')
    }

    audio.play().catch(() => {
      // Autoplay might be blocked by browser policy until user interaction
      setIsSpeaking(false)
      setPlaybackError('Click Replay to listen to the question (autoplay paused by browser).')
    })
  }, [])

  const replay = useCallback(() => {
    if (currentUrl) playUrl(currentUrl)
  }, [currentUrl, playUrl])

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev)
  }, [])

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.src = ''
        audioRef.current = null
      }
    }
  }, [])

  return {
    isSpeaking,
    isMuted,
    currentUrl,
    playbackError,
    playUrl,
    replay,
    stop,
    toggleMute,
  }
}

import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Browser-side screen-sharing and anti-cheat proctoring hook.
 *
 * Uses standard browser APIs:
 * - getDisplayMedia({ video: { displaySurface: 'monitor' } }) for entire-screen sharing
 * - visibilitychange (detects tab switching or minimizing)
 * - window.blur (detects switching to another window/application)
 * - fullscreenchange (detects exiting fullscreen)
 * - Notification API (optional OS popup even when user is viewing another app)
 *
 * Note: For privacy/security, browsers do not expose the URLs or titles of
 * other tabs/apps directly to web pages, so violations track focus loss,
 * tab switches, fullscreen exits, and stopped screen sharing.
 */
export function useScreenProctor({ active = false, onViolation } = {}) {
  const [isSharing, setIsSharing] = useState(false)
  const [displaySurface, setDisplaySurface] = useState(null) // 'monitor' | 'window' | 'browser' | null
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [shareError, setShareError] = useState(null)
  const [violations, setViolations] = useState([])
  const [activeAlert, setActiveAlert] = useState(null)
  const [notifPermission, setNotifPermission] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  )

  const streamRef = useRef(null)
  const onViolationRef = useRef(onViolation)
  const lastAlertAtRef = useRef(0)
  const blurTimerRef = useRef(null)
  const activeRef = useRef(active)
  const ignoreBlurUntilRef = useRef(0)

  useEffect(() => {
    onViolationRef.current = onViolation
  }, [onViolation])

  useEffect(() => {
    activeRef.current = active
  }, [active])

  const sendBrowserNotification = useCallback((title, body) => {
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body,
          tag: 'interviewai-proctor-alert',
          requireInteraction: false,
        })
      } catch {
        // Ignore browser notification errors
      }
    }
  }, [])

  const triggerViolation = useCallback(
    (eventType, detail) => {
      const now = Date.now()
      // Throttle repeated rapid-fire alerts (e.g. blur + visibilitychange together)
      if (now - lastAlertAtRef.current < 1800) return
      lastAlertAtRef.current = now

      const alert = {
        id: now,
        eventType,
        detail,
        timestamp: new Date().toISOString(),
      }
      setViolations((prev) => [...prev, alert])
      setActiveAlert(alert)
      sendBrowserNotification('InterviewAI Proctoring Alert', detail)

      if (onViolationRef.current) {
        onViolationRef.current(alert)
      }
    },
    [sendBrowserNotification]
  )

  const requestNotificationPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return 'unsupported'
    try {
      ignoreBlurUntilRef.current = Date.now() + 2500
      const perm = await Notification.requestPermission()
      setNotifPermission(perm)
      return perm
    } catch {
      return 'denied'
    }
  }, [])

  const stopScreenShare = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        t.onended = null
        t.stop()
      })
      streamRef.current = null
    }
    setIsSharing(false)
    setDisplaySurface(null)
  }, [])

  const startScreenShare = useCallback(async () => {
    setShareError(null)
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setShareError('Screen sharing is not supported in this browser. Please use Chrome, Edge, or Firefox.')
      return { ok: false, entireScreen: false }
    }

    // Prevent browser picker dialog from triggering a false blur alert
    ignoreBlurUntilRef.current = Date.now() + 6000

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: 'monitor',
          cursor: 'always',
        },
        audio: false,
        preferCurrentTab: false,
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'include',
      })

      // Stop any existing stream first
      stopScreenShare()

      const videoTrack = stream.getVideoTracks()[0]
      const trackSettings = videoTrack?.getSettings?.() || {}
      const surface = trackSettings.displaySurface || 'unknown'

      streamRef.current = stream
      setIsSharing(true)
      setDisplaySurface(surface)

      videoTrack.onended = () => {
        streamRef.current = null
        setIsSharing(false)
        setDisplaySurface(null)
        if (activeRef.current) {
          triggerViolation(
            'screen_share_stopped',
            'Entire-screen sharing was stopped during the interview. Please re-share your screen.'
          )
        }
      }

      const entireScreen = surface === 'monitor'
      if (!entireScreen && activeRef.current) {
        triggerViolation(
          'non_fullscreen_share',
          `You shared a ${surface === 'browser' ? 'single browser tab' : 'single window'} instead of your entire screen. Please select "Entire Screen".`
        )
      }

      return { ok: true, entireScreen, displaySurface: surface }
    } catch (err) {
      if (err.name === 'NotAllowedError') {
        setShareError('Screen sharing permission was canceled or denied. Click "Share Entire Screen" and select your monitor.')
      } else {
        setShareError(`Could not start screen sharing: ${err.message || err}`)
      }
      return { ok: false, entireScreen: false }
    }
  }, [stopScreenShare, triggerViolation])

  const enterFullscreen = useCallback(async () => {
    try {
      ignoreBlurUntilRef.current = Date.now() + 2000
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen()
      }
    } catch {
      // Fullscreen may be blocked depending on browser policy
    }
  }, [])

  const exitFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen()
      }
    } catch {
      // ignore
    }
  }, [])

  const dismissAlert = useCallback(() => setActiveAlert(null), [])

  // Monitor tab switching, window focus loss, and fullscreen exit when active
  useEffect(() => {
    if (!active) return

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerViolation(
          'tab_switch',
          'You switched away from the interview tab or minimized the browser. Please return immediately.'
        )
      }
    }

    const onWindowBlur = () => {
      if (Date.now() < ignoreBlurUntilRef.current) return
      clearTimeout(blurTimerRef.current)
      blurTimerRef.current = setTimeout(() => {
        if (!document.hasFocus() && activeRef.current && Date.now() >= ignoreBlurUntilRef.current) {
          triggerViolation(
            'window_blur',
            'Focus left the interview window — another app or website may be open. Please keep the interview window active.'
          )
        }
      }, 450)
    }

    const onWindowFocus = () => {
      clearTimeout(blurTimerRef.current)
    }

    const onFullscreenChange = () => {
      const fs = Boolean(document.fullscreenElement)
      setIsFullscreen(fs)
      if (!fs && activeRef.current && isSharing) {
        triggerViolation(
          'fullscreen_exit',
          'You exited fullscreen mode during the interview. Please stay in fullscreen while answering.'
        )
      }
    }

    setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('focus', onWindowFocus)
    document.addEventListener('fullscreenchange', onFullscreenChange)

    return () => {
      clearTimeout(blurTimerRef.current)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('focus', onWindowFocus)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
    }
  }, [active, isSharing, triggerViolation])

  // Cleanup stream on unmount
  useEffect(() => {
    return () => {
      stopScreenShare()
    }
  }, [stopScreenShare])

  return {
    isSharing,
    displaySurface,
    isEntireScreen: displaySurface === 'monitor',
    isFullscreen,
    shareError,
    violations,
    activeAlert,
    notifPermission,
    startScreenShare,
    stopScreenShare,
    enterFullscreen,
    exitFullscreen,
    requestNotificationPermission,
    dismissAlert,
    setIgnoreBlurForMs: (ms = 4000) => {
      ignoreBlurUntilRef.current = Date.now() + ms
    },
  }
}

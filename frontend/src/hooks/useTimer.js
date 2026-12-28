import { useEffect, useState } from 'react'

export function useTimer(initialSeconds = 0, running = false) {
  const [seconds, setSeconds] = useState(initialSeconds)

  useEffect(() => {
    setSeconds((prev) => (initialSeconds > prev ? initialSeconds : prev))
  }, [initialSeconds])

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [running])

  return [seconds, setSeconds]
}

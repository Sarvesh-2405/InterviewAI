import { motion } from 'framer-motion'

/**
 * Animated AI Interviewer Avatar reflecting real-time interview state:
 * - 'speaking'   : Kokoro 82M is actively playing the question
 * - 'listening'  : Candidate microphone is recording (reacts to audioLevel 0..1)
 * - 'thinking'   : Gemma 3:4B or Faster-Whisper is processing locally
 * - 'paused'     : Interview is paused
 * - 'idle'       : Ready and waiting
 */
export default function AIAvatar({ state = 'idle', audioLevel = 0, size = 'lg' }) {
  const isLg = size === 'lg'
  const outerSize = isLg ? 'h-40 w-40' : 'h-24 w-24'
  const coreSize = isLg ? 'h-24 w-24' : 'h-14 w-14'

  const stateMeta = {
    speaking: { label: 'AI Speaking', color: 'from-indigo-500 via-violet-500 to-sky-400', dot: 'bg-sky-400', ring: 'border-indigo-400/40' },
    listening: { label: 'Listening', color: 'from-emerald-500 via-teal-400 to-sky-400', dot: 'bg-emerald-400', ring: 'border-emerald-400/45' },
    thinking: { label: 'Thinking...', color: 'from-violet-500 via-fuchsia-500 to-indigo-500', dot: 'bg-violet-400', ring: 'border-violet-400/45' },
    paused: { label: 'Paused', color: 'from-amber-500 to-orange-500', dot: 'bg-amber-400', ring: 'border-amber-400/35' },
    idle: { label: 'Ready', color: 'from-indigo-500 to-violet-600', dot: 'bg-indigo-400', ring: 'border-indigo-400/25' },
  }[state] || { label: 'Ready', color: 'from-indigo-500 to-violet-600', dot: 'bg-indigo-400', ring: 'border-indigo-400/25' }

  const activeScale =
    state === 'listening'
      ? 1 + audioLevel * 0.22
      : state === 'speaking'
      ? [1, 1.09, 1.02, 1.12, 1]
      : state === 'thinking'
      ? [1, 1.05, 1]
      : 1

  const bars = [0.45, 0.9, 0.65, 1, 0.72, 0.5, 0.85]

  return (
    <div className="flex flex-col items-center gap-4">
      <div className={`relative flex items-center justify-center ${outerSize}`}>
        {/* Outer Ambient Glow */}
        <motion.div
          animate={{
            scale: state === 'speaking' ? [1, 1.25, 1.05] : state === 'listening' ? 1 + audioLevel * 0.35 : state === 'thinking' ? [1, 1.15, 1] : 1,
            opacity: state === 'paused' ? 0.15 : state === 'idle' ? 0.28 : 0.45,
          }}
          transition={{
            duration: state === 'speaking' ? 1.4 : state === 'thinking' ? 2 : 0.15,
            repeat: state === 'speaking' || state === 'thinking' ? Infinity : 0,
            ease: 'easeInOut',
          }}
          className={`absolute inset-0 rounded-full bg-gradient-to-tr ${stateMeta.color} blur-2xl`}
        />

        {/* Rotating dashed halo when thinking */}
        <motion.div
          animate={state === 'thinking' ? { rotate: 360 } : { rotate: 0 }}
          transition={state === 'thinking' ? { duration: 8, repeat: Infinity, ease: 'linear' } : { duration: 0.4 }}
          className={`absolute inset-2 rounded-full border ${state === 'thinking' ? 'border-dashed' : 'border-solid'} ${stateMeta.ring}`}
        />

        {/* Pulsing wave ring for speaking */}
        {state === 'speaking' && (
          <motion.div
            initial={{ scale: 0.75, opacity: 0.65 }}
            animate={{ scale: 1.35, opacity: 0 }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
            className="absolute inset-4 rounded-full border border-indigo-400/50"
          />
        )}

        {/* Core Sphere */}
        <motion.div
          animate={{ scale: activeScale }}
          transition={
            state === 'listening'
              ? { duration: 0.08 }
              : state === 'speaking'
              ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' }
              : state === 'thinking'
              ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.3 }
          }
          className={`relative flex items-center justify-center rounded-full bg-gradient-to-br ${stateMeta.color} ${coreSize} shadow-2xl border border-white/25`}
        >
          {/* Voice Waveform Bars */}
          <div className="flex items-center justify-center gap-[4px] h-10">
            {bars.map((base, idx) => (
              <motion.span
                key={idx}
                animate={
                  state === 'speaking'
                    ? {
                        height: [
                          `${8 + base * 6}px`,
                          `${16 + ((idx % 3) + 1) * 8}px`,
                          `${8 + base * 10}px`,
                        ],
                      }
                    : state === 'listening'
                    ? {
                        height: `${Math.max(6, Math.min(34, 8 + audioLevel * 32 * base))}px`,
                      }
                    : state === 'thinking'
                    ? {
                        height: ['8px', '18px', '8px'],
                        opacity: [0.6, 1, 0.6],
                      }
                    : { height: `${Math.round(8 + base * 10)}px`, opacity: 0.85 }
                }
                transition={
                  state === 'speaking'
                    ? { duration: 0.55 + (idx % 3) * 0.14, repeat: Infinity, repeatType: 'reverse', delay: idx * 0.06 }
                    : state === 'thinking'
                    ? { duration: 0.9, repeat: Infinity, delay: idx * 0.09 }
                    : { duration: 0.12 }
                }
                className="w-[3.5px] rounded-full bg-white shadow-sm"
              />
            ))}
          </div>
        </motion.div>
      </div>

      {/* Status Pill */}
      <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.04] px-3.5 py-1.5 backdrop-blur-md">
        <span className="relative flex h-2 w-2">
          {state !== 'idle' && state !== 'paused' && (
            <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${stateMeta.dot} opacity-75`} />
          )}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${stateMeta.dot}`} />
        </span>
        <span className="text-xs font-medium tracking-wide text-slate-200">{stateMeta.label}</span>
      </div>
    </div>
  )
}

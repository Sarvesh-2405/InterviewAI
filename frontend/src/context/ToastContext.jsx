import { createContext, useCallback, useContext, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

let idSeq = 1

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const remove = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const push = useCallback(
    (type, message, duration = 4500) => {
      const id = idSeq++
      setToasts((prev) => [...prev.slice(-4), { id, type, message }])
      if (duration > 0) {
        setTimeout(() => remove(id), duration)
      }
    },
    [remove]
  )

  const toast = {
    success: (msg, dur) => push('success', msg, dur),
    error: (msg, dur = 6000) => push('error', msg, dur),
    info: (msg, dur) => push('info', msg, dur),
  }

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        <AnimatePresence>
          {toasts.map((t) => {
            const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info
            const styles =
              t.type === 'success'
                ? 'border-emerald-500/30 bg-[#0D1614]/95 text-emerald-100'
                : t.type === 'error'
                ? 'border-rose-500/30 bg-[#1A0D12]/95 text-rose-100'
                : 'border-indigo-500/30 bg-[#0E1324]/95 text-slate-100'
            const iconColor =
              t.type === 'success'
                ? 'text-emerald-400'
                : t.type === 'error'
                ? 'text-rose-400'
                : 'text-indigo-400'

            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.96 }}
                className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl backdrop-blur-xl ${styles}`}
              >
                <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${iconColor}`} />
                <p className="text-sm leading-snug flex-1">{t.message}</p>
                <button
                  onClick={() => remove(t.id)}
                  className="text-slate-400 hover:text-white transition-colors"
                  aria-label="Dismiss notification"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}

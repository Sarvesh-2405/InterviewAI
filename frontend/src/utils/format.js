export function formatDuration(seconds = 0) {
  const s = Math.max(0, Math.floor(seconds))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function formatBytes(bytes = 0) {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function formatDate(isoString) {
  if (!isoString) return '—'
  try {
    return new Date(isoString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  } catch {
    return isoString
  }
}

export function scoreColor(score, scale = 100) {
  const pct = scale === 10 ? score * 10 : score
  if (pct >= 75) return 'text-emerald-400'
  if (pct >= 50) return 'text-amber-400'
  return 'text-rose-400'
}

export function scoreBadgeClasses(score, scale = 100) {
  const pct = scale === 10 ? score * 10 : score
  if (pct >= 75) return 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
  if (pct >= 50) return 'bg-amber-500/10 text-amber-300 border-amber-500/25'
  return 'bg-rose-500/10 text-rose-300 border-rose-500/25'
}

export function statusBadgeClasses(status) {
  switch (status) {
    case 'completed':
      return 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
    case 'in_progress':
      return 'bg-indigo-500/10 text-indigo-300 border-indigo-500/25'
    case 'paused':
      return 'bg-amber-500/10 text-amber-300 border-amber-500/25'
    case 'abandoned':
      return 'bg-slate-500/10 text-slate-400 border-slate-500/25'
    default:
      return 'bg-sky-500/10 text-sky-300 border-sky-500/25'
  }
}

export function interviewTypeLabel(type) {
  const map = {
    technical: 'Technical',
    project: 'Project-Based',
    hr: 'HR & Behavioral',
    mixed: 'Mixed',
  }
  return map[type] || type
}

export function qualityLabel(quality) {
  const map = {
    strong: { text: 'Strong Answer', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    partial: { text: 'Partial Answer', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
    weak: { text: 'Needs Depth', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/30' },
    unknown: { text: 'Skipped / Unknown', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  }
  return map[quality] || { text: 'Evaluated', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' }
}

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileBarChart2, History, Play, Plus, Trash2 } from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import { api } from '../services/api'
import {
  formatDate,
  formatDuration,
  interviewTypeLabel,
  scoreBadgeClasses,
  statusBadgeClasses,
} from '../utils/format'

export default function HistoryPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [interviews, setInterviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    api.listInterviews()
      .then(setInterviews)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this interview session and its evaluation history?')) return
    try {
      await api.deleteInterview(id)
      setInterviews((prev) => prev.filter((i) => i.id !== id))
      toast.info('Interview deleted.')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const filtered = interviews.filter((i) => {
    if (filter === 'all') return true
    if (filter === 'completed') return i.status === 'completed'
    return i.status !== 'completed'
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-400">History</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Interview Sessions
          </h1>
          <p className="text-sm text-slate-400 mt-1">Review past evaluations or continue paused interviews.</p>
        </div>
        <Link to="/configure" className="btn-primary">
          <Plus className="h-4 w-4" /> New Interview
        </Link>
      </div>

      <div className="flex gap-2">
        {[
          { id: 'all', label: `All (${interviews.length})` },
          { id: 'completed', label: 'Completed' },
          { id: 'active', label: 'In Progress / Paused' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium border transition-colors ${
              filter === tab.id
                ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-200'
                : 'bg-white/[0.02] border-white/[0.07] text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner size="lg" label="Loading interview history..." />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card-surface p-12 text-center space-y-3">
          <History className="h-8 w-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-300">No matching interviews found</p>
          <Link to="/configure" className="btn-primary inline-flex mt-2">Start Mock Interview</Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((iv) => (
            <div key={iv.id} className="card-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-white/[0.14] transition-colors">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-sm font-semibold text-white">{iv.title}</h3>
                  <span className={`badge capitalize text-[10px] ${statusBadgeClasses(iv.status)}`}>
                    {iv.status.replace('_', ' ')}
                  </span>
                  {iv.overall_score != null && (
                    <span className={`badge font-mono text-[10px] ${scoreBadgeClasses(iv.overall_score)}`}>
                      {iv.overall_score}/100
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {interviewTypeLabel(iv.interview_type)} · {iv.difficulty} · {iv.mode} · {iv.answered_count}/{iv.total_questions} answered · {formatDuration(iv.elapsed_seconds)} · {formatDate(iv.created_at)}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {iv.status === 'completed' ? (
                  <button
                    onClick={() => navigate(`/reports/${iv.id}`)}
                    className="btn-secondary text-xs py-2"
                  >
                    <FileBarChart2 className="h-3.5 w-3.5 text-indigo-300" />
                    Report
                  </button>
                ) : (
                  <button
                    onClick={() => navigate(`/interview/${iv.id}`)}
                    className="btn-primary text-xs py-2"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Resume
                  </button>
                )}
                <button
                  onClick={() => handleDelete(iv.id)}
                  className="btn-ghost p-2 text-slate-500 hover:text-rose-400"
                  title="Delete interview"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

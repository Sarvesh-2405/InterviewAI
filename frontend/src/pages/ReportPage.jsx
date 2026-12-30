import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Info,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import { api } from '../services/api'
import {
  formatDate,
  formatDuration,
  interviewTypeLabel,
  qualityLabel,
  scoreBadgeClasses,
  scoreColor,
} from '../utils/format'

function DarkBarTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="rounded-xl border border-white/[0.12] bg-[#0D111A]/95 px-3 py-2 shadow-xl">
      <p className="text-xs font-semibold text-white">{d.skill}</p>
      <p className="text-xs font-mono text-indigo-300 mt-0.5">{d.score}/100 ({d.questions_count} Q)</p>
    </div>
  )
}

export default function ReportPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()

  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [regenerating, setRegenerating] = useState(false)
  const [retaking, setRetaking] = useState(false)
  const [expandedQ, setExpandedQ] = useState(null)
  const [error, setError] = useState(null)

  const loadReport = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.getReport(id)
      setReport(data)
      if (data.questions?.length > 0) setExpandedQ(data.questions[0].id)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadReport()
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleRegenerate = async () => {
    setRegenerating(true)
    try {
      const data = await api.generateReport(id, true)
      setReport(data)
      toast.success('Report refreshed with Gemma 3:4B.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setRegenerating(false)
    }
  }

  const handleRetake = async () => {
    if (!report?.interview) return
    setRetaking(true)
    try {
      const iv = report.interview
      const created = await api.createInterview({
        resume_id: iv.resume_id,
        interview_type: iv.interview_type,
        difficulty: iv.difficulty,
        total_questions: iv.total_questions,
        mode: iv.mode,
      })
      navigate(`/interview/${created.id}`)
    } catch (err) {
      toast.error(err.message)
      setRetaking(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <LoadingSpinner size="lg" label="Building your performance report..." />
      </div>
    )
  }

  if (error || !report) {
    return (
      <div className="card-surface p-8 text-center space-y-4">
        <AlertTriangle className="h-8 w-8 text-amber-400 mx-auto" />
        <p className="text-sm text-slate-200">{error || 'Report could not be loaded.'}</p>
        <div className="flex justify-center gap-3">
          <Link to="/dashboard" className="btn-secondary">Back to Dashboard</Link>
          <button onClick={loadReport} className="btn-primary">Retry</button>
        </div>
      </div>
    )
  }

  const iv = report.interview
  const radarData = [
    { metric: 'Technical', score: report.technical_score },
    { metric: 'Communication', score: report.communication_score },
    { metric: 'Relevance', score: report.relevance_score },
    { metric: 'Completeness', score: report.completeness_score },
    { metric: 'Overall', score: report.overall_score },
  ]

  const scoreTiles = [
    { label: 'Overall Score', value: report.overall_score, sub: 'out of 100' },
    { label: 'Technical Knowledge', value: report.technical_score, sub: 'Accuracy & concepts' },
    { label: 'Communication', value: report.communication_score, sub: 'Clarity & structure' },
    { label: 'Answer Relevance', value: report.relevance_score, sub: 'Focus on prompt' },
  ]

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-2">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Interview Performance Report
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {iv?.title} · {interviewTypeLabel(iv?.interview_type)} · {iv?.difficulty} · {formatDate(iv?.completed_at || report.created_at)} · {formatDuration(iv?.elapsed_seconds || 0)}
            {iv?.proctor_violations > 0 ? (
              <span className="ml-2 inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                {iv.proctor_violations} Proctoring Alert{iv.proctor_violations > 1 ? 's' : ''}
              </span>
            ) : (
              <span className="ml-2 inline-flex items-center rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                0 Focus Alerts
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button onClick={handleRegenerate} disabled={regenerating} className="btn-secondary text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} />
            Refresh Summary
          </button>
          <button onClick={handleRetake} disabled={retaking || !iv?.resume_id} className="btn-primary text-xs">
            <RotateCcw className="h-3.5 w-3.5" />
            {retaking ? 'Starting...' : 'Retake Interview'}
          </button>
        </div>
      </div>

      {/* Top Score Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {scoreTiles.map((tile, idx) => (
          <motion.div
            key={tile.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            className="card-surface p-5"
          >
            <p className="text-xs font-medium text-slate-400">{tile.label}</p>
            <p className={`text-4xl font-bold font-mono mt-2 ${scoreColor(tile.value)}`}>
              {tile.value}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">{tile.sub}</p>
          </motion.div>
        ))}
      </div>

      {/* Executive Summary */}
      <section className="glass-panel p-6 space-y-3 border-indigo-500/20">
        <h2 className="text-sm font-semibold text-indigo-300 flex items-center gap-2">
          <Sparkles className="h-4 w-4" /> Executive Summary
        </h2>
        <p className="text-sm sm:text-base text-slate-200 leading-relaxed">{report.summary}</p>
        <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-2 border-t border-white/[0.06]">
          <Info className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          {report.disclaimer}
        </p>
      </section>

      {/* Recharts Visualizations */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h2 className="text-base font-semibold text-white mb-1">Competency Radar</h2>
          <p className="text-xs text-slate-400 mb-4">Multi-dimensional evaluation balance</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(255,255,255,0.1)" />
                <PolarAngleAxis dataKey="metric" tick={{ fill: '#cbd5e1', fontSize: 12 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} />
                <Radar
                  name="Score"
                  dataKey="score"
                  stroke="#818CF8"
                  fill="#6366F1"
                  fillOpacity={0.35}
                  strokeWidth={2}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-6">
          <h2 className="text-base font-semibold text-white mb-1">Topic Breakdown</h2>
          <p className="text-xs text-slate-400 mb-4">Average score per resume topic asked</p>
          {report.skill_breakdown?.length > 0 ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.skill_breakdown} layout="vertical" margin={{ top: 4, right: 20, left: 20, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} stroke="#64748b" fontSize={11} />
                  <YAxis type="category" dataKey="skill" stroke="#cbd5e1" fontSize={11} width={110} />
                  <Tooltip content={<DarkBarTooltip />} />
                  <Bar dataKey="score" fill="#6366F1" radius={[0, 6, 6, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-72 flex items-center justify-center text-xs text-slate-500">
              No topic breakdown available.
            </div>
          )}
        </div>
      </div>

      {/* Strong / Weak / Topics to Revise */}
      <div className="grid md:grid-cols-3 gap-5">
        <div className="card-surface p-5 border-emerald-500/20">
          <h3 className="text-sm font-semibold text-emerald-300 flex items-center gap-2 mb-3">
            <CheckCircle2 className="h-4 w-4" /> Strong Areas
          </h3>
          {report.strong_areas?.length > 0 ? (
            <ul className="space-y-2 text-xs text-slate-200">
              {report.strong_areas.map((a, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                  <span>{a}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">Keep practicing to build strong highlight areas.</p>
          )}
        </div>

        <div className="card-surface p-5 border-amber-500/20">
          <h3 className="text-sm font-semibold text-amber-300 flex items-center gap-2 mb-3">
            <Target className="h-4 w-4" /> Weak Areas
          </h3>
          {report.weak_areas?.length > 0 ? (
            <ul className="space-y-2 text-xs text-slate-200">
              {report.weak_areas.map((a, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                  <span>{a}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No major weak spots flagged.</p>
          )}
        </div>

        <div className="card-surface p-5 border-sky-500/20">
          <h3 className="text-sm font-semibold text-sky-300 flex items-center gap-2 mb-3">
            <BookOpen className="h-4 w-4" /> Topics to Revise
          </h3>
          {report.topics_to_revise?.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {report.topics_to_revise.map((t, i) => (
                <span key={i} className="badge bg-sky-500/10 border-sky-500/25 text-sky-200 text-xs">
                  {t}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">All covered topics looked solid.</p>
          )}
        </div>
      </div>

      {/* Personalized Improvement Plan */}
      {report.improvement_plan?.length > 0 && (
        <section className="card-surface p-6 space-y-4">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Compass className="h-4 w-4 text-indigo-400" />
            Personalized Improvement Plan
          </h2>
          <div className="grid md:grid-cols-2 gap-4">
            {report.improvement_plan.map((step, i) => (
              <div key={i} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">{step.topic}</h3>
                  <span
                    className={`badge text-[10px] uppercase ${
                      step.priority === 'high'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/25'
                        : step.priority === 'medium'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/25'
                        : 'bg-sky-500/15 text-sky-300 border-sky-500/25'
                    }`}
                  >
                    {step.priority || 'medium'}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{step.action}</p>
                {step.resource_hint && (
                  <p className="text-[11px] text-indigo-300/80 pt-1">Tip: {step.resource_hint}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Question-by-Question Review */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-white">Question-by-Question Review</h2>
        {(report.questions || []).map((q) => {
          const ev = q.evaluation
          const open = expandedQ === q.id
          const qMeta = ev ? qualityLabel(ev.answer_quality) : null

          return (
            <div key={q.id} className="card-surface overflow-hidden">
              <button
                type="button"
                onClick={() => setExpandedQ(open ? null : q.id)}
                className="w-full p-5 flex items-start justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs text-indigo-300">Q{q.question_number}</span>
                    {q.topic && (
                      <span className="badge bg-white/[0.05] border-white/[0.1] text-slate-300 text-[10px]">
                        {q.topic}
                      </span>
                    )}
                    {q.is_follow_up && (
                      <span className="badge bg-violet-500/15 border-violet-500/25 text-violet-200 text-[10px]">
                        Follow-up
                      </span>
                    )}
                    {qMeta && <span className={`badge text-[10px] ${qMeta.cls}`}>{qMeta.text}</span>}
                  </div>
                  <p className="text-sm font-medium text-white leading-snug">{q.question_text}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {ev && (
                    <span className={`badge font-mono ${scoreBadgeClasses(ev.score, 10)}`}>
                      {ev.score}/10
                    </span>
                  )}
                  {open ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                </div>
              </button>

              {open && (
                <div className="px-5 pb-5 pt-2 border-t border-white/[0.06] space-y-4">
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-white/[0.07] bg-[#090D16] p-4 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Your Answer</p>
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {q.is_skipped || !q.candidate_answer ? '(Question skipped / no answer provided)' : q.candidate_answer}
                      </p>
                    </div>
                    <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-4 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">Ideal Answer</p>
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                        {ev?.ideal_answer || 'No ideal answer available.'}
                      </p>
                    </div>
                  </div>

                  {ev && (
                    <>
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300 mb-1">Feedback</p>
                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{ev.feedback}</p>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="font-semibold text-emerald-300 mb-1">Strengths</p>
                          <ul className="list-disc list-inside text-slate-300 space-y-0.5">
                            {(ev.strengths || []).length > 0
                              ? ev.strengths.map((s, i) => <li key={i}>{s}</li>)
                              : <li className="text-slate-500">None recorded</li>}
                          </ul>
                        </div>
                        <div>
                          <p className="font-semibold text-amber-300 mb-1">Missing Points</p>
                          <ul className="list-disc list-inside text-slate-300 space-y-0.5">
                            {(ev.missing_points || []).length > 0
                              ? ev.missing_points.map((m, i) => <li key={i}>{m}</li>)
                              : <li className="text-slate-500">None noted</li>}
                          </ul>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </section>
    </div>
  )
}

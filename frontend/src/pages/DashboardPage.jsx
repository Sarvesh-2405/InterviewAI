import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  FileText,
  Mic,
  Play,
  Plus,
  TrendingUp,
  AlertTriangle,
} from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useAuth } from '../context/AuthContext'
import { api } from '../services/api'
import {
  formatDate,
  interviewTypeLabel,
  scoreBadgeClasses,
  scoreColor,
  statusBadgeClasses,
} from '../utils/format'

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const pt = payload[0].payload
  return (
    <div className="rounded-xl border border-white/[0.12] bg-[#0D111A]/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md">
      <p className="text-xs font-semibold text-white">{pt.title}</p>
      <p className="text-[11px] text-slate-400 mt-0.5">{pt.date} · {interviewTypeLabel(pt.interview_type)}</p>
      <p className="text-sm font-bold text-indigo-300 font-mono mt-1">{pt.score}/100</p>
    </div>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true
    api.getDashboardStats()
      .then((res) => { if (active) setStats(res) })
      .catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <LoadingSpinner size="lg" label="Loading your analytics..." />
      </div>
    )
  }

  if (error) {
    return (
      <div className="card-surface p-6 border-rose-500/30 bg-rose-500/5 text-rose-200">
        {error}
      </div>
    )
  }

  const statCards = [
    {
      label: 'Completed Interviews',
      value: stats?.completed_interviews ?? 0,
      sub: `${stats?.total_interviews ?? 0} total sessions`,
      icon: CheckCircle2,
      accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    },
    {
      label: 'Average Score',
      value: stats?.average_score != null ? `${stats.average_score}` : '—',
      sub: stats?.highest_score != null ? `Peak: ${stats.highest_score}/100` : 'No scores yet',
      icon: Award,
      accent: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
    },
    {
      label: 'Questions Answered',
      value: stats?.total_questions_answered ?? 0,
      sub: `${stats?.total_practice_minutes ?? 0} min practiced`,
      icon: Clock,
      accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
    },
    {
      label: 'Saved Resumes',
      value: stats?.resumes_count ?? 0,
      sub: 'Ready for tailored Q&A',
      icon: FileText,
      accent: 'text-violet-400 bg-violet-500/10 border-violet-500/20',
    },
  ]

  const firstName = (user?.full_name || 'there').split(' ')[0]

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-400">Overview</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Track your mock interview progress, technical strengths, and areas to sharpen.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/resumes" className="btn-secondary">
            <FileText className="h-4 w-4" />
            Manage Resumes
          </Link>
          <Link to="/configure" className="btn-primary">
            <Plus className="h-4 w-4" />
            Start New Interview
          </Link>
        </div>
      </div>

      {/* Onboarding Banner if no resume yet */}
      {stats?.resumes_count === 0 && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-panel p-6 border-indigo-500/30 bg-gradient-to-r from-indigo-500/10 via-violet-500/5 to-transparent flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-4">
            <div className="h-11 w-11 shrink-0 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Upload your first resume to begin</h3>
              <p className="text-sm text-slate-400 mt-0.5">
                InterviewAI reads your actual PDF resume with PyMuPDF + Gemma 3:4B to generate tailored interview questions.
              </p>
            </div>
          </div>
          <Link to="/resumes" className="btn-primary shrink-0">
            Upload Resume
            <ArrowRight className="h-4 w-4" />
          </Link>
        </motion.div>
      )}

      {/* Stat Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card, i) => {
          const Icon = card.icon
          return (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              className="card-surface p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{card.label}</span>
                <div className={`h-8 w-8 rounded-lg border flex items-center justify-center ${card.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="text-3xl font-bold text-white tracking-tight mt-3 font-mono">{card.value}</p>
              <p className="text-xs text-slate-500 mt-1">{card.sub}</p>
            </motion.div>
          )
        })}
      </div>

      {/* Main Analytics Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Performance Trend */}
        <div className="lg:col-span-8 card-surface p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-indigo-400" />
                Performance Trend
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">Overall score progression (out of 100)</p>
            </div>
          </div>

          {stats?.performance_trend?.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.performance_trend} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366F1" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#818CF8"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#scoreGrad)"
                    dot={{ r: 4, fill: '#6366F1', stroke: '#0D111A', strokeWidth: 2 }}
                    activeDot={{ r: 6, fill: '#A5B4FC' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 rounded-xl border border-dashed border-white/[0.1] flex flex-col items-center justify-center text-center px-6">
              <TrendingUp className="h-8 w-8 text-slate-600 mb-3" />
              <p className="text-sm font-medium text-slate-300">No completed interviews yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Finish a mock interview to unlock your score trend and skill breakdowns.
              </p>
            </div>
          )}
        </div>

        {/* Strong & Weak Skills */}
        <div className="lg:col-span-4 space-y-6">
          <div className="card-surface p-5">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
              <Award className="h-4 w-4 text-emerald-400" />
              Strongest Technical Skills
            </h3>
            {stats?.strongest_skills?.length > 0 ? (
              <div className="space-y-3">
                {stats.strongest_skills.map((s) => (
                  <div key={s.skill}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-200 truncate pr-2">{s.skill}</span>
                      <span className="font-mono text-emerald-300 shrink-0">{s.average_score}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                        style={{ width: `${Math.min(100, s.average_score)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Complete an interview to identify your strongest skills.</p>
            )}
          </div>

          <div className="card-surface p-5">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              Areas Needing Improvement
            </h3>
            {stats?.weakest_skills?.length > 0 ? (
              <div className="space-y-3">
                {stats.weakest_skills.map((s) => (
                  <div key={s.skill}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-200 truncate pr-2">{s.skill}</span>
                      <span className={`font-mono shrink-0 ${scoreColor(s.average_score)}`}>{s.average_score}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500"
                        style={{ width: `${Math.min(100, Math.max(8, s.average_score))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Weak topics from your evaluated answers will appear here.</p>
            )}
          </div>
        </div>
      </div>

      {/* Recent Interviews */}
      <div className="card-surface p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-base font-semibold text-white">Recent Interviews</h2>
            <p className="text-xs text-slate-400 mt-0.5">Resume in-progress sessions or review past reports</p>
          </div>
          <Link to="/history" className="text-xs font-medium text-indigo-400 hover:text-indigo-300">
            View all →
          </Link>
        </div>

        {stats?.recent_interviews?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-white/[0.06]">
                  <th className="pb-3 font-medium">Session</th>
                  <th className="pb-3 font-medium">Type</th>
                  <th className="pb-3 font-medium">Difficulty</th>
                  <th className="pb-3 font-medium">Progress</th>
                  <th className="pb-3 font-medium">Score</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {stats.recent_interviews.map((iv) => (
                  <tr key={iv.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3.5 pr-4">
                      <p className="font-medium text-slate-100">{iv.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{formatDate(iv.created_at)}</p>
                    </td>
                    <td className="py-3.5 pr-4 text-slate-300">{interviewTypeLabel(iv.interview_type)}</td>
                    <td className="py-3.5 pr-4 capitalize text-slate-400">{iv.difficulty}</td>
                    <td className="py-3.5 pr-4 font-mono text-xs text-slate-300">
                      {iv.answered_count}/{iv.total_questions}
                    </td>
                    <td className="py-3.5 pr-4">
                      {iv.overall_score != null ? (
                        <span className={`badge font-mono ${scoreBadgeClasses(iv.overall_score)}`}>
                          {iv.overall_score}
                        </span>
                      ) : (
                        <span className="text-slate-500 text-xs">—</span>
                      )}
                    </td>
                    <td className="py-3.5 pr-4">
                      <span className={`badge capitalize ${statusBadgeClasses(iv.status)}`}>
                        {iv.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 text-right">
                      {iv.status === 'completed' ? (
                        <button
                          onClick={() => navigate(`/reports/${iv.id}`)}
                          className="btn-ghost text-xs text-indigo-300 hover:text-indigo-200"
                        >
                          View Report
                        </button>
                      ) : (
                        <button
                          onClick={() => navigate(`/interview/${iv.id}`)}
                          className="btn-ghost text-xs text-emerald-300 hover:text-emerald-200"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Resume
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center">
            <Mic className="h-8 w-8 text-slate-600 mx-auto mb-3" />
            <p className="text-sm text-slate-300 font-medium">No interview sessions yet</p>
            <p className="text-xs text-slate-500 mt-1">Start your first resume-based mock interview to see results here.</p>
            <Link to="/configure" className="btn-primary mt-5 inline-flex">
              Start Mock Interview
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Code2,
  FileText,
  FolderGit2,
  Layers,
  MessageSquare,
  Mic,
  Sparkles,
  Users,
  CheckCircle2,
} from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import { api } from '../services/api'

const INTERVIEW_TYPES = [
  { id: 'mixed', label: 'Mixed Interview', desc: 'Balanced technical, project, and behavioral questions.', icon: Layers },
  { id: 'technical', label: 'Technical Interview', desc: 'Languages, frameworks, databases, and CS fundamentals.', icon: Code2 },
  { id: 'project', label: 'Project-Based Interview', desc: 'Deep dives into your architecture, trade-offs, and builds.', icon: FolderGit2 },
  { id: 'hr', label: 'HR Interview', desc: 'Behavioral, teamwork, leadership, and situational prompts.', icon: Users },
]

const DIFFICULTIES = [
  { id: 'beginner', label: 'Beginner', desc: 'Core concepts & fundamentals' },
  { id: 'intermediate', label: 'Intermediate', desc: 'Practical usage & trade-offs' },
  { id: 'advanced', label: 'Advanced', desc: 'Architecture, scaling & edge cases' },
]

const QUESTION_COUNTS = [5, 10, 15, 20]

export default function ConfigureInterviewPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()

  const [resumes, setResumes] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedResumeId, setSelectedResumeId] = useState(null)
  const [topics, setTopics] = useState([])
  const [focusTopics, setFocusTopics] = useState([])

  const [interviewType, setInterviewType] = useState('mixed')
  const [difficulty, setDifficulty] = useState('intermediate')
  const [totalQuestions, setTotalQuestions] = useState(5)
  const [mode, setMode] = useState('voice')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let active = true
    api.listResumes()
      .then((list) => {
        if (!active) return
        setResumes(list)
        const preselect = Number(searchParams.get('resumeId'))
        if (preselect && list.some((r) => r.id === preselect)) {
          setSelectedResumeId(preselect)
        } else if (list.length > 0) {
          setSelectedResumeId(list[0].id)
        }
      })
      .catch((err) => toast.error(err.message))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selectedResumeId) {
      setTopics([])
      setFocusTopics([])
      return
    }
    let active = true
    api.getResumeTopics(selectedResumeId)
      .then((res) => { if (active) setTopics((res.topics || []).slice(0, 18)) })
      .catch(() => { if (active) setTopics([]) })
    return () => { active = false }
  }, [selectedResumeId])

  const toggleTopic = (t) => {
    setFocusTopics((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : prev.length < 6 ? [...prev, t] : prev
    )
  }

  const handleStart = async () => {
    if (!selectedResumeId) {
      toast.error('Please upload and select a resume first.')
      return
    }
    setCreating(true)
    try {
      const created = await api.createInterview({
        resume_id: selectedResumeId,
        interview_type: interviewType,
        difficulty,
        total_questions: totalQuestions,
        mode,
        focus_topics: focusTopics,
      })
      navigate(`/interview/${created.id}`)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setCreating(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <LoadingSpinner size="lg" label="Loading your resumes..." />
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-400">Session Setup</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
          Configure Your Mock Interview
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Questions are generated dynamically from your uploaded resume using local Gemma 3:4B.
        </p>
      </div>

      {resumes.length === 0 ? (
        <div className="card-surface p-10 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 border border-indigo-500/25 text-indigo-300">
            <FileText className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold text-white">No resume uploaded yet</h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Upload a PDF resume so InterviewAI can extract your real skills, frameworks, and projects before starting.
          </p>
          <Link to="/resumes" className="btn-primary inline-flex">
            Upload Resume
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Resume */}
          <section className="card-surface p-6 space-y-4">
            <h2 className="text-sm font-semibold text-white">1. Select Resume</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {resumes.map((r) => {
                const active = selectedResumeId === r.id
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => { setSelectedResumeId(r.id); setFocusTopics([]) }}
                    className={`text-left rounded-xl border p-4 transition-all ${
                      active
                        ? 'border-indigo-500/50 bg-indigo-500/12 ring-1 ring-indigo-500/30'
                        : 'border-white/[0.08] bg-white/[0.02] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-300' : 'text-slate-400'}`} />
                        <span className="text-sm font-medium text-white truncate">{r.filename}</span>
                      </div>
                      {r.is_confirmed && <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />}
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 truncate">
                      {r.parsed_data?.candidate_name || 'Candidate resume'} · {(r.parsed_data?.technical_skills?.length || 0) + (r.parsed_data?.frameworks?.length || 0)} skills indexed
                    </p>
                  </button>
                )
              })}
            </div>

            {topics.length > 0 && (
              <div className="pt-3 border-t border-white/[0.06]">
                <p className="text-xs text-slate-400 mb-2.5 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                  Optional focus topics from your resume (pick up to 6):
                </p>
                <div className="flex flex-wrap gap-2">
                  {topics.map((t) => {
                    const chosen = focusTopics.includes(t)
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleTopic(t)}
                        className={`rounded-full px-3 py-1 text-xs border transition-all ${
                          chosen
                            ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                            : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-200 hover:border-white/[0.18]'
                        }`}
                      >
                        {t}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 2. Interview Type */}
          <section className="card-surface p-6 space-y-4">
            <h2 className="text-sm font-semibold text-white">2. Interview Type</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {INTERVIEW_TYPES.map((t) => {
                const Icon = t.icon
                const active = interviewType === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setInterviewType(t.id)}
                    className={`text-left rounded-xl border p-4 transition-all ${
                      active
                        ? 'border-indigo-500/50 bg-indigo-500/12 ring-1 ring-indigo-500/30'
                        : 'border-white/[0.08] bg-white/[0.02] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${active ? 'text-indigo-300' : 'text-slate-400'}`} />
                      <span className="text-sm font-semibold text-white">{t.label}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5">{t.desc}</p>
                  </button>
                )
              })}
            </div>
          </section>

          {/* 3. Difficulty & Length */}
          <div className="grid md:grid-cols-2 gap-6">
            <section className="card-surface p-6 space-y-4">
              <h2 className="text-sm font-semibold text-white">3. Difficulty</h2>
              <div className="space-y-2.5">
                {DIFFICULTIES.map((d) => {
                  const active = difficulty === d.id
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDifficulty(d.id)}
                      className={`w-full text-left rounded-xl border px-4 py-3 transition-all flex items-center justify-between ${
                        active
                          ? 'border-indigo-500/50 bg-indigo-500/12'
                          : 'border-white/[0.08] bg-white/[0.02] hover:border-white/[0.16]'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-medium text-white">{d.label}</p>
                        <p className="text-xs text-slate-400">{d.desc}</p>
                      </div>
                      <span className={`h-3 w-3 rounded-full border-2 ${active ? 'border-indigo-400 bg-indigo-400' : 'border-slate-600'}`} />
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="card-surface p-6 space-y-6">
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-white">4. Number of Questions</h2>
                <div className="grid grid-cols-4 gap-2.5">
                  {QUESTION_COUNTS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTotalQuestions(n)}
                      className={`rounded-xl border py-3 font-mono text-sm font-semibold transition-all ${
                        totalQuestions === n
                          ? 'border-indigo-500/50 bg-indigo-500/20 text-white'
                          : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-white hover:border-white/[0.16]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-white">5. Interview Mode</h2>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setMode('voice')}
                    className={`rounded-xl border p-3.5 text-left transition-all ${
                      mode === 'voice'
                        ? 'border-indigo-500/50 bg-indigo-500/15 text-white'
                        : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-white'
                    }`}
                  >
                    <Mic className="h-4 w-4 mb-1.5 text-indigo-300" />
                    <p className="text-sm font-semibold">Voice</p>
                    <p className="text-[11px] text-slate-400">Kokoro + Whisper</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('text')}
                    className={`rounded-xl border p-3.5 text-left transition-all ${
                      mode === 'text'
                        ? 'border-indigo-500/50 bg-indigo-500/15 text-white'
                        : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-white'
                    }`}
                  >
                    <MessageSquare className="h-4 w-4 mb-1.5 text-sky-300" />
                    <p className="text-sm font-semibold">Text</p>
                    <p className="text-[11px] text-slate-400">Type responses</p>
                  </button>
                </div>
              </div>
            </section>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Link to="/dashboard" className="btn-secondary">Cancel</Link>
            <button onClick={handleStart} disabled={creating} className="btn-primary px-7 py-3 text-sm">
              {creating ? (
                <LoadingSpinner size="sm" label="Creating session..." />
              ) : (
                <>
                  Enter AI Interview Room
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

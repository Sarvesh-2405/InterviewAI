import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  BarChart3,
  Brain,
  CheckCircle2,
  Cpu,
  FileText,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react'
import Logo from '../components/Logo'
import AIAvatar from '../components/AIAvatar'
import { useAuth } from '../context/AuthContext'

const features = [
  {
    icon: FileText,
    title: 'Resume-Grounded Questions',
    desc: 'PyMuPDF extracts your PDF and Gemma 3:4B structures your real skills, frameworks, projects, and experience — never inventing fake credentials.',
  },
  {
    icon: Brain,
    title: 'Dynamic Follow-Up Logic',
    desc: 'Strong answer? Expect a deeper architecture follow-up. Partial? A targeted clarification. Unsure? It moves smoothly to the next topic.',
  },
  {
    icon: Volume2,
    title: 'Natural Voice with Kokoro 82M',
    desc: 'Hear interview questions spoken clearly using locally cached neural TTS, with instant replay, mute controls, and speaking indicators.',
  },
  {
    icon: Mic,
    title: 'Local Speech-to-Text',
    desc: 'Record answers straight from your microphone. Faster-Whisper transcribes them locally so you can review and edit before submitting.',
  },
  {
    icon: BarChart3,
    title: 'Structured Evaluations',
    desc: 'Every response is scored across correctness, relevance, conceptual understanding, completeness, and clarity with ideal model answers.',
  },
  {
    icon: Lock,
    title: '100% Private & Local',
    desc: 'No paid APIs, no cloud LLM calls, no resume data leaving your machine. Optimized for everyday laptops like i5 + RTX 3050.',
  },
]

const steps = [
  {
    num: '01',
    title: 'Upload your resume',
    desc: 'Drop a PDF resume. Review and confirm every extracted skill, language, project, and internship before starting.',
  },
  {
    num: '02',
    title: 'Configure the session',
    desc: 'Choose Technical, Project-Based, HR, or Mixed mode, pick difficulty (Beginner to Advanced), question count, and Voice or Text.',
  },
  {
    num: '03',
    title: 'Interview in real time',
    desc: 'Listen to Kokoro-voiced questions, respond by microphone, verify your Faster-Whisper transcript, and handle dynamic follow-ups.',
  },
  {
    num: '04',
    title: 'Inspect your report',
    desc: 'Explore Recharts analytics, ideal answer comparisons, weak areas, topics to revise, and a personalized study plan.',
  },
]

const stack = [
  { name: 'Gemma 3:4B', role: 'Ollama Local LLM', detail: 'Resume structuring, dynamic Q&A & answer grading', badge: 'GPU / Auto' },
  { name: 'Faster-Whisper', role: 'Speech-to-Text', detail: 'Accurate local transcription of recorded answers', badge: 'CPU int8' },
  { name: 'Kokoro 82M', role: 'Text-to-Speech', detail: 'Natural English interviewer voice synthesis', badge: 'CPU cached' },
  { name: 'PyMuPDF', role: 'PDF Engine', detail: 'Fast reading-order extraction from PDF resumes', badge: 'Instant' },
]

export default function LandingPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const ctaTarget = user ? '/configure' : '/auth?mode=register'

  return (
    <div className="min-h-screen bg-[#07090F] text-slate-100 relative overflow-hidden">
      {/* Background Grids & Glow */}
      <div className="pointer-events-none absolute inset-0 bg-grid-pattern opacity-60" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[620px] radial-spotlight" />

      {/* Header */}
      <header className="relative z-10 border-b border-white/[0.06] bg-[#07090F]/70 backdrop-blur-xl sticky top-0">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <Logo to="/" />
          <nav className="hidden md:flex items-center gap-7 text-sm text-slate-400">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#how-it-works" className="hover:text-white transition-colors">How it works</a>
            <a href="#stack" className="hover:text-white transition-colors">Local AI Stack</a>
          </nav>
          <div className="flex items-center gap-3">
            {user ? (
              <button onClick={() => navigate('/dashboard')} className="btn-primary">
                Open Dashboard
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <Link to="/auth" className="btn-ghost text-slate-300">Log in</Link>
                <Link to="/auth?mode=register" className="btn-primary">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pt-20 pb-24 lg:pt-28">
        <div className="grid lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="lg:col-span-7"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-medium text-indigo-300 mb-6">
              <Sparkles className="h-3.5 w-3.5" />
              100% Local AI · Zero Paid APIs · Privacy-First
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] text-white">
              Mock interviews built from{' '}
              <span className="text-gradient">your actual resume</span>, voiced locally.
            </h1>

            <p className="mt-6 text-lg text-slate-400 leading-relaxed max-w-2xl">
              Upload your PDF resume and practice with a realistic AI interviewer powered by{' '}
              <span className="text-slate-200 font-medium">Gemma 3:4B</span>,{' '}
              <span className="text-slate-200 font-medium">Kokoro 82M</span>, and{' '}
              <span className="text-slate-200 font-medium">Faster-Whisper</span> — all running right on your own laptop.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link to={ctaTarget} className="btn-primary px-6 py-3 text-base">
                Start Mock Interview
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#how-it-works" className="btn-secondary px-5 py-3 text-base">
                See how it works
              </a>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> No cloud keys required
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" /> Resume stays on disk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-sky-400" /> Tuned for 4GB VRAM laptops
              </span>
            </div>
          </motion.div>

          {/* Interactive Hero Preview Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <div className="glass-panel p-6 sm:p-7 relative overflow-hidden">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-6">
                <span className="inline-flex items-center gap-2 font-mono">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  SESSION · PROJECT INTERVIEW
                </span>
                <span className="badge bg-indigo-500/10 text-indigo-300 border-indigo-500/25">Q 2 / 10</span>
              </div>

              <div className="py-4 flex justify-center">
                <AIAvatar state="speaking" size="lg" />
              </div>

              <div className="mt-5 rounded-xl border border-white/[0.08] bg-[#070A12]/80 p-4">
                <p className="text-[11px] uppercase tracking-wider text-indigo-300 font-semibold mb-1.5">
                  Follow-up · RAG Pipeline
                </p>
                <p className="text-sm text-slate-100 leading-relaxed">
                  "You explained embeddings and vector search well. How did you choose your chunk size and overlap strategy when indexing documents?"
                </p>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2.5">
                {[
                  { label: 'Correctness', val: '9.0/10' },
                  { label: 'Relevance', val: '8.5/10' },
                  { label: 'Clarity', val: '8.0/10' },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-center">
                    <p className="text-[10px] text-slate-400">{m.label}</p>
                    <p className="text-sm font-semibold text-emerald-300 mt-0.5 font-mono">{m.val}</p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-20 border-t border-white/[0.06]">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">Capabilities</p>
          <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Built like a real interviewer, not a static quiz.
          </h2>
          <p className="mt-3 text-slate-400">
            Every stage from PDF parsing to voice playback and detailed evaluation runs transparently through modular local services.
          </p>
        </div>

        <div className="mt-12 grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((feat, idx) => {
            const Icon = feat.icon
            return (
              <motion.div
                key={feat.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.05 }}
                className="card-surface p-6 hover:border-indigo-500/30 transition-colors"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/12 border border-indigo-500/20 text-indigo-300 mb-4">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-white">{feat.title}</h3>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{feat.desc}</p>
              </motion.div>
            )
          })}
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-20 border-t border-white/[0.06]">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">Workflow</p>
          <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-white">
            From resume upload to actionable feedback in four steps.
          </h2>
        </div>

        <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {steps.map((s) => (
            <div key={s.num} className="card-surface p-6 relative overflow-hidden">
              <span className="font-mono text-2xl font-bold text-indigo-400/50">{s.num}</span>
              <h3 className="mt-4 text-base font-semibold text-white">{s.title}</h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Local AI Stack */}
      <section id="stack" className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-20 border-t border-white/[0.06]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">Architecture</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Powered by open, locally-hosted AI models.
            </h2>
          </div>
          <span className="badge bg-white/[0.04] border-white/[0.1] text-slate-300 self-start md:self-auto">
            <Cpu className="h-3.5 w-3.5 text-indigo-400" />
            FastAPI · SQLAlchemy · React · Vite
          </span>
        </div>

        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stack.map((item) => (
            <div key={item.name} className="card-surface p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-white">{item.name}</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-300 border border-indigo-500/20">
                  {item.badge}
                </span>
              </div>
              <p className="text-xs text-sky-300/90 mt-1 font-medium">{item.role}</p>
              <p className="text-xs text-slate-400 mt-3 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 pb-24">
        <div className="glass-panel p-10 sm:p-14 text-center relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-indigo-600/15 via-transparent to-violet-600/15" />
          <div className="relative">
            <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Ready to rehearse your next technical interview?
            </h2>
            <p className="mt-4 text-slate-400 max-w-xl mx-auto">
              Create your local account, upload a PDF resume, and start a realistic voice-based mock interview in minutes.
            </p>
            <div className="mt-8 flex justify-center gap-4">
              <Link to={ctaTarget} className="btn-primary px-7 py-3 text-base">
                Start Mock Interview
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/[0.06] py-8 px-5 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <Logo compact />
          <p>InterviewAI — Local-first mock interview platform. AI scores are practice guidance, not definitive measures.</p>
        </div>
      </footer>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Cpu,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Plus,
  Settings,
  X,
} from 'lucide-react'
import Logo from '../components/Logo'
import SystemStatusModal from '../components/SystemStatusModal'
import { useAuth } from '../context/AuthContext'
import { api } from '../services/api'

const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/configure', icon: Mic, label: 'New Interview' },
  { to: '/resumes', icon: FileText, label: 'Resumes' },
  { to: '/history', icon: History, label: 'History' },
  { to: '/settings', icon: Settings, label: 'Local AI & Settings' },
]

export default function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [statusModalOpen, setStatusModalOpen] = useState(false)
  const [aiStatus, setAiStatus] = useState(null)

  useEffect(() => {
    let active = true
    const fetchStatus = () => {
      api.getSystemStatus()
        .then((res) => {
          if (active) setAiStatus(res)
        })
        .catch(() => {
          if (active) setAiStatus({ all_core_ready: false, services: null })
        })
    }
    fetchStatus()
    const onLlmUpdate = (e) => { if (active && e.detail) setAiStatus(e.detail) }
    window.addEventListener('interviewai:llm-updated', onLlmUpdate)
    return () => {
      active = false
      window.removeEventListener('interviewai:llm-updated', onLlmUpdate)
    }
  }, [])

  const llmReady = (aiStatus?.services?.llm || aiStatus?.services?.ollama)?.status === 'ready'
  const activeLabel = aiStatus?.active_provider === 'gemini'
    ? 'Gemini'
    : aiStatus?.active_provider === 'openrouter'
    ? 'OpenRouter'
    : 'Ollama'

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  const initials = (user?.full_name || user?.email || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <div className="min-h-screen bg-[#07090F] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0A0E17] border-r border-white/[0.06] flex flex-col transition-transform duration-200 lg:translate-x-0 lg:static ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.06]">
          <Logo to="/dashboard" />
          <button
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4">
          <button
            onClick={() => {
              setSidebarOpen(false)
              navigate('/configure')
            }}
            className="btn-primary w-full justify-center"
          >
            <Plus className="h-4 w-4" />
            Start Mock Interview
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-indigo-500/12 text-white border border-indigo-500/25 shadow-sm'
                    : 'text-slate-400 border border-transparent hover:bg-white/[0.04] hover:text-slate-100'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Local AI Health Chip */}
        <div className="p-3">
          <button
            onClick={() => setStatusModalOpen(true)}
            className="w-full rounded-xl border border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.06] px-3.5 py-2.5 transition-colors text-left"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-indigo-400" />
                <span className="text-xs font-medium text-slate-200">
                  {aiStatus ? activeLabel : 'AI Engine'}
                </span>
              </div>
              <span
                className={`h-2 w-2 rounded-full ${
                  aiStatus === null
                    ? 'bg-slate-500 animate-pulse'
                    : llmReady
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                    : 'bg-amber-400'
                }`}
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1 truncate">
              {aiStatus === null
                ? 'Checking AI engine...'
                : llmReady
                ? `${aiStatus.active_model || 'Ready'}`
                : 'View setup diagnostics'}
            </p>
          </button>
        </div>

        {/* User Footer */}
        <div className="p-3 border-t border-white/[0.06]">
          <div className="flex items-center gap-3 px-2 py-1.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500/30 to-violet-500/30 border border-indigo-400/30 text-xs font-semibold text-indigo-200">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-100">{user?.full_name}</p>
              <p className="truncate text-[11px] text-slate-400">{user?.email}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Sign out"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-rose-300 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-20 h-14 px-4 flex items-center justify-between bg-[#07090F]/90 backdrop-blur-xl border-b border-white/[0.06]">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/[0.06]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Logo to="/dashboard" />
          </div>
          <button
            onClick={() => setStatusModalOpen(true)}
            className="text-xs text-slate-300 flex items-center gap-1.5 rounded-full border border-white/[0.08] px-2.5 py-1"
          >
            <span className={`h-2 w-2 rounded-full ${llmReady ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            AI
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-10 py-6 lg:py-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <SystemStatusModal open={statusModalOpen} onClose={() => setStatusModalOpen(false)} />
    </div>
  )
}

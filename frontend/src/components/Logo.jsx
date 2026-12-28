import { Link } from 'react-router-dom'

export default function Logo({ to = '/', compact = false }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5 group select-none">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-sky-500 shadow-glow-sm transition-transform duration-200 group-hover:scale-105">
        <div className="flex items-center gap-[3px]">
          <span className="h-2.5 w-[3px] rounded-full bg-white/80" />
          <span className="h-5 w-[3px] rounded-full bg-white" />
          <span className="h-3.5 w-[3px] rounded-full bg-white/90" />
          <span className="h-2 w-[3px] rounded-full bg-white/70" />
        </div>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-[15px] font-bold tracking-tight text-white">
            Interview<span className="text-indigo-400">AI</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400 mt-0.5">
            Local Voice Studio
          </span>
        </div>
      )}
    </Link>
  )
}

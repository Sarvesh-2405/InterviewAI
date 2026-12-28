export default function LoadingSpinner({ size = 'md', label = '' }) {
  const dims = size === 'sm' ? 'h-4 w-4 border-2' : size === 'lg' ? 'h-10 w-10 border-[3px]' : 'h-6 w-6 border-2'
  return (
    <div className="inline-flex items-center gap-2.5 text-slate-400">
      <span
        className={`${dims} animate-spin rounded-full border-indigo-400/25 border-t-indigo-400`}
        role="status"
        aria-label="Loading"
      />
      {label && <span className="text-sm">{label}</span>}
    </div>
  )
}

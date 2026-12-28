import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  ArrowRight,
  Award,
  Briefcase,
  CheckCircle2,
  Code2,
  Database,
  FileText,
  FolderGit2,
  GraduationCap,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  User,
  Wrench,
  X,
} from 'lucide-react'
import LoadingSpinner from '../components/LoadingSpinner'
import { useToast } from '../context/ToastContext'
import { api } from '../services/api'
import { formatBytes, formatDate } from '../utils/format'

const EMPTY_PARSED = {
  candidate_name: '',
  email: '',
  phone: '',
  summary: '',
  education: [],
  technical_skills: [],
  programming_languages: [],
  frameworks: [],
  databases: [],
  tools: [],
  projects: [],
  work_experience: [],
  certifications: [],
}

function TagEditor({ label, icon: Icon, items = [], onChange, placeholder = 'Add item...' }) {
  const [draft, setDraft] = useState('')

  const add = () => {
    const val = draft.trim()
    if (!val) return
    if (!items.some((x) => x.toLowerCase() === val.toLowerCase())) {
      onChange([...items, val])
    }
    setDraft('')
  }

  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-300 mb-3">
        <Icon className="h-3.5 w-3.5 text-indigo-400" />
        {label}
        <span className="ml-auto font-mono text-[10px] text-slate-500">{items.length}</span>
      </label>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {items.length === 0 && <span className="text-xs text-slate-500 italic">None extracted</span>}
        {items.map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/12 border border-indigo-500/25 px-2.5 py-1 text-xs text-indigo-200"
          >
            {item}
            <button
              type="button"
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
              className="text-indigo-300/70 hover:text-white"
              aria-label={`Remove ${item}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          placeholder={placeholder}
          className="input-field py-1.5 text-xs"
        />
        <button type="button" onClick={add} className="btn-secondary py-1.5 px-3 text-xs shrink-0">
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

export default function ResumesPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const fileInputRef = useRef(null)

  const [resumes, setResumes] = useState([])
  const [selected, setSelected] = useState(null)
  const [draftData, setDraftData] = useState(EMPTY_PARSED)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [reparsing, setReparsing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [showRaw, setShowRaw] = useState(false)

  const selectResume = useCallback(async (summary) => {
    try {
      const full = await api.getResume(summary.id)
      setSelected(full)
      setDraftData({ ...EMPTY_PARSED, ...(full.parsed_data || {}) })
    } catch (err) {
      toast.error(err.message)
    }
  }, [toast])

  const loadResumes = useCallback(async (selectId = null) => {
    setLoading(true)
    try {
      const list = await api.listResumes()
      setResumes(list)
      if (selectId) {
        const match = list.find((r) => r.id === selectId)
        if (match) await selectResume(match)
      } else if (list.length > 0 && !selected) {
        await selectResume(list[0])
      }
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }, [selectResume, toast]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadResumes()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleUploadFile = async (file) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Please upload a PDF file.')
      return
    }
    setUploading(true)
    try {
      const uploaded = await api.uploadResume(file)
      toast.success(
        uploaded.parse_status === 'parsed'
          ? 'Resume extracted and structured with Gemma 3:4B! Please verify the details below.'
          : 'PDF text extracted. Review parse notes to structure with Gemma or edit manually.'
      )
      setResumes((prev) => [uploaded, ...prev])
      setSelected(uploaded)
      setDraftData({ ...EMPTY_PARSED, ...(uploaded.parsed_data || {}) })
    } catch (err) {
      toast.error(err.message || 'Resume upload failed.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleReparse = async () => {
    if (!selected) return
    setReparsing(true)
    try {
      const updated = await api.reparseResume(selected.id)
      setSelected(updated)
      setDraftData({ ...EMPTY_PARSED, ...(updated.parsed_data || {}) })
      setResumes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      toast.success('Re-parsed resume with Gemma 3:4B.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setReparsing(false)
    }
  }

  const handleConfirm = async (goToConfigure = false) => {
    if (!selected) return
    setSaving(true)
    try {
      const updated = await api.confirmResume(selected.id, draftData)
      setSelected(updated)
      setResumes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      toast.success('Resume confirmed and saved!')
      if (goToConfigure) navigate(`/configure?resumeId=${updated.id}`)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this resume from your local library?')) return
    try {
      await api.deleteResume(id)
      const nextList = resumes.filter((r) => r.id !== id)
      setResumes(nextList)
      if (selected?.id === id) {
        if (nextList.length > 0) selectResume(nextList[0])
        else {
          setSelected(null)
          setDraftData(EMPTY_PARSED)
        }
      }
      toast.info('Resume deleted.')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const updateField = (key, val) => setDraftData((prev) => ({ ...prev, [key]: val }))

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-400">Resume Library</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
            Upload & Verify Your Resume
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            PyMuPDF extracts your PDF text and Gemma 3:4B structures only the facts present in it.
          </p>
        </div>
        <button onClick={() => fileInputRef.current?.click()} className="btn-primary" disabled={uploading}>
          {uploading ? <LoadingSpinner size="sm" label="Extracting..." /> : <><Upload className="h-4 w-4" /> Upload PDF Resume</>}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => handleUploadFile(e.target.files?.[0])}
        />
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragActive(false)
          handleUploadFile(e.dataTransfer.files?.[0])
        }}
        onClick={() => !uploading && fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
          dragActive
            ? 'border-indigo-400 bg-indigo-500/10'
            : 'border-white/[0.12] bg-[#0D111A]/60 hover:border-indigo-500/40 hover:bg-white/[0.02]'
        }`}
      >
        {uploading ? (
          <div className="py-4 flex flex-col items-center gap-3">
            <LoadingSpinner size="lg" />
            <p className="text-sm font-medium text-white">Extracting PDF & structuring with Gemma 3:4B...</p>
            <p className="text-xs text-slate-400">Local inference can take 10–35 seconds depending on your laptop.</p>
          </div>
        ) : (
          <>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/12 border border-indigo-500/25 text-indigo-300">
              <Upload className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-slate-100">Drop a PDF resume here, or click to browse</p>
            <p className="text-xs text-slate-500 mt-1">Text-based PDF · Max 10 MB · Processed 100% locally</p>
          </>
        )}
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <LoadingSpinner label="Loading resumes..." />
        </div>
      ) : resumes.length > 0 && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left list */}
          <div className="lg:col-span-4 space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 px-1">
              Saved Resumes ({resumes.length})
            </h2>
            {resumes.map((r) => {
              const active = selected?.id === r.id
              return (
                <div
                  key={r.id}
                  onClick={() => selectResume(r)}
                  className={`cursor-pointer rounded-xl border p-4 transition-all ${
                    active
                      ? 'border-indigo-500/40 bg-indigo-500/10'
                      : 'border-white/[0.07] bg-[#0D111A] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="h-9 w-9 shrink-0 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-indigo-300">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{r.filename}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {formatBytes(r.file_size_bytes)} · {formatDate(r.created_at)}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        {r.is_confirmed ? (
                          <span className="badge bg-emerald-500/10 text-emerald-300 border-emerald-500/25 text-[10px] py-0.5">
                            <CheckCircle2 className="h-3 w-3" /> Confirmed
                          </span>
                        ) : (
                          <span className="badge bg-amber-500/10 text-amber-300 border-amber-500/25 text-[10px] py-0.5">
                            Needs Review
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleDelete(r.id) }}
                      className="text-slate-500 hover:text-rose-400 p-1 rounded-lg transition-colors"
                      title="Delete resume"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Right structured review editor */}
          {selected && (
            <motion.div
              key={selected.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="lg:col-span-8 card-surface p-6 space-y-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-white/[0.07]">
                <div>
                  <h2 className="text-lg font-semibold text-white">Confirm Extracted Information</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Verify that all skills and projects match <span className="text-slate-200">{selected.filename}</span>. Nothing is invented.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRaw((s) => !s)}
                    className="btn-ghost text-xs"
                  >
                    {showRaw ? 'Hide Raw Text' : 'View Raw PDF Text'}
                  </button>
                  <button
                    type="button"
                    onClick={handleReparse}
                    disabled={reparsing}
                    className="btn-secondary text-xs py-2"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${reparsing ? 'animate-spin' : ''}`} />
                    Re-parse with Gemma
                  </button>
                </div>
              </div>

              {selected.parse_error && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-200">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Gemma parsing notice</p>
                    <p className="mt-0.5 text-amber-200/80">{selected.parse_error}</p>
                  </div>
                </div>
              )}

              {showRaw && (
                <div className="rounded-xl border border-white/[0.08] bg-[#070A12] p-4 max-h-60 overflow-y-auto">
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-300 leading-relaxed">
                    {selected.raw_text}
                  </pre>
                </div>
              )}

              {/* Candidate Info */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5">
                    <User className="h-3.5 w-3.5 text-indigo-400" /> Candidate Name
                  </label>
                  <input
                    className="input-field"
                    value={draftData.candidate_name || ''}
                    onChange={(e) => updateField('candidate_name', e.target.value)}
                    placeholder="Extracted candidate name"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 mb-1.5 block">Email</label>
                  <input
                    className="input-field"
                    value={draftData.email || ''}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="email@example.com"
                  />
                </div>
              </div>

              {/* Skills Tag Editors */}
              <div className="grid sm:grid-cols-2 gap-4">
                <TagEditor
                  label="Programming Languages"
                  icon={Code2}
                  items={draftData.programming_languages || []}
                  onChange={(v) => updateField('programming_languages', v)}
                  placeholder="e.g. Python, JavaScript"
                />
                <TagEditor
                  label="Frameworks & Libraries"
                  icon={Wrench}
                  items={draftData.frameworks || []}
                  onChange={(v) => updateField('frameworks', v)}
                  placeholder="e.g. React, FastAPI"
                />
                <TagEditor
                  label="Technical Skills"
                  icon={Award}
                  items={draftData.technical_skills || []}
                  onChange={(v) => updateField('technical_skills', v)}
                  placeholder="e.g. RAG, REST APIs"
                />
                <TagEditor
                  label="Databases"
                  icon={Database}
                  items={draftData.databases || []}
                  onChange={(v) => updateField('databases', v)}
                  placeholder="e.g. PostgreSQL, MongoDB"
                />
              </div>

              <TagEditor
                label="Certifications"
                icon={Award}
                items={draftData.certifications || []}
                onChange={(v) => updateField('certifications', v)}
                placeholder="Add certification..."
              />

              {/* Education */}
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 space-y-3">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <GraduationCap className="h-3.5 w-3.5 text-indigo-400" /> Education ({draftData.education?.length || 0})
                </h3>
                {(!draftData.education || draftData.education.length === 0) && (
                  <p className="text-xs text-slate-500 italic">No education entries extracted.</p>
                )}
                {(draftData.education || []).map((ed, idx) => (
                  <div key={idx} className="rounded-lg bg-[#090D16] border border-white/[0.06] p-3 text-xs">
                    <p className="font-semibold text-white">{ed.degree} {ed.field ? `in ${ed.field}` : ''}</p>
                    <p className="text-slate-400 mt-0.5">{ed.institution} {ed.year ? `· ${ed.year}` : ''} {ed.gpa ? `· GPA: ${ed.gpa}` : ''}</p>
                  </div>
                ))}
              </div>

              {/* Projects */}
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 space-y-3">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <FolderGit2 className="h-3.5 w-3.5 text-indigo-400" /> Projects ({draftData.projects?.length || 0})
                </h3>
                {(!draftData.projects || draftData.projects.length === 0) && (
                  <p className="text-xs text-slate-500 italic">No projects extracted.</p>
                )}
                {(draftData.projects || []).map((p, idx) => (
                  <div key={idx} className="rounded-lg bg-[#090D16] border border-white/[0.06] p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-white text-sm">{p.name || 'Untitled Project'}</p>
                      <button
                        type="button"
                        onClick={() => updateField('projects', draftData.projects.filter((_, i) => i !== idx))}
                        className="text-slate-500 hover:text-rose-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {p.description && <p className="text-slate-300 leading-relaxed">{p.description}</p>}
                    {p.technologies?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {p.technologies.map((t, ti) => (
                          <span key={ti} className="px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/20 text-sky-300 text-[10px]">
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Work Experience */}
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 space-y-3">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <Briefcase className="h-3.5 w-3.5 text-indigo-400" /> Work Experience ({draftData.work_experience?.length || 0})
                </h3>
                {(!draftData.work_experience || draftData.work_experience.length === 0) && (
                  <p className="text-xs text-slate-500 italic">No work experience extracted.</p>
                )}
                {(draftData.work_experience || []).map((ex, idx) => (
                  <div key={idx} className="rounded-lg bg-[#090D16] border border-white/[0.06] p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-white">{ex.role} {ex.company ? `· ${ex.company}` : ''}</p>
                      <span className="text-slate-500 font-mono text-[10px]">{ex.duration}</span>
                    </div>
                    {ex.highlights?.length > 0 && (
                      <ul className="list-disc list-inside text-slate-300 space-y-1">
                        {ex.highlights.map((h, hi) => <li key={hi}>{h}</li>)}
                      </ul>
                    )}
                  </div>
                ))}
              </div>

              {/* Confirm Actions */}
              <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => handleConfirm(false)}
                  disabled={saving}
                  className="btn-secondary"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Save & Confirm
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirm(true)}
                  disabled={saving}
                  className="btn-primary"
                >
                  {saving ? <LoadingSpinner size="sm" label="Saving..." /> : <>Confirm & Configure Interview <ArrowRight className="h-4 w-4" /></>}
                </button>
              </div>
            </motion.div>
          )}
        </div>
      )}
    </div>
  )
}

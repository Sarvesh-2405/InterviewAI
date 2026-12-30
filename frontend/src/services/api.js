const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
const WS_BASE = (import.meta.env.VITE_WS_BASE_URL || '').replace(/\/$/, '')

const TOKEN_KEY = 'interviewai_token'

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore storage errors
  }
}

export function resolveMediaUrl(url) {
  if (!url) return null
  if (url.startsWith('http://') || url.startsWith('https://')) return url
  return `${API_BASE}${url}`
}

export function getInterviewWsUrl(interviewId) {
  const token = getStoredToken()
  if (WS_BASE) {
    return `${WS_BASE}/ws/interview/${interviewId}?token=${encodeURIComponent(token || '')}`
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws/interview/${interviewId}?token=${encodeURIComponent(token || '')}`
}

export class ApiError extends Error {
  constructor(message, status, setupInstructions = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.setupInstructions = setupInstructions
  }
}

async function request(path, options = {}) {
  const token = getStoredToken()
  const headers = { ...(options.headers || {}) }

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`
  }
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }

  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    })
  } catch {
    throw new ApiError(
      'Unable to reach the InterviewAI backend server. Make sure FastAPI is running on port 8000.',
      0,
      ['cd backend', 'uvicorn app.main:app --reload --port 8000']
    )
  }

  if (response.status === 204) return null

  let data = null
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null)
  } else {
    const text = await response.text().catch(() => '')
    data = text ? { detail: text } : null
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    let setupInstructions = []
    const detail = data?.detail
    if (typeof detail === 'string') {
      message = detail
    } else if (detail && typeof detail === 'object') {
      message = detail.message || JSON.stringify(detail)
      setupInstructions = detail.setup_instructions || []
    }
    throw new ApiError(message, response.status, setupInstructions)
  }

  return data
}

export const api = {
  // System & Voice
  getSystemStatus: () => request('/api/system/status'),
  getLlmConfig: () => request('/api/system/llm-config'),
  updateLlmConfig: (payload) =>
    request('/api/system/llm-config', { method: 'PUT', body: JSON.stringify(payload) }),
  testLlmConfig: (payload) =>
    request('/api/system/llm-config/test', { method: 'POST', body: JSON.stringify(payload) }),
  synthesizeSpeech: (text, voice = null, speed = null) =>
    request('/api/voice/synthesize', {
      method: 'POST',
      body: JSON.stringify({ text, ...(voice ? { voice } : {}), ...(speed ? { speed } : {}) }),
    }),
  transcribeAudio: (audioBlob, filename = 'answer.webm') => {
    const fd = new FormData()
    fd.append('file', audioBlob, filename)
    return request('/api/voice/transcribe', {
      method: 'POST',
      body: fd,
    })
  },
  verifyVoice: (audioBlob, expectedText, filename = 'voice_check.webm') => {
    const fd = new FormData()
    fd.append('file', audioBlob, filename)
    fd.append('expected_text', expectedText)
    return request('/api/voice/verify', {
      method: 'POST',
      body: fd,
    })
  },

  // Auth
  register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/api/auth/me'),
  updateMe: (payload) => request('/api/auth/me', { method: 'PATCH', body: JSON.stringify(payload) }),

  // Resumes
  uploadResume: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return request('/api/resumes/upload', { method: 'POST', body: fd })
  },
  listResumes: () => request('/api/resumes'),
  getResume: (id) => request(`/api/resumes/${id}`),
  getResumeTopics: (id) => request(`/api/resumes/${id}/topics`),
  reparseResume: (id) => request(`/api/resumes/${id}/reparse`, { method: 'POST' }),
  confirmResume: (id, parsedData) =>
    request(`/api/resumes/${id}/confirm`, {
      method: 'PUT',
      body: JSON.stringify({ parsed_data: parsedData, is_confirmed: true }),
    }),
  deleteResume: (id) => request(`/api/resumes/${id}`, { method: 'DELETE' }),

  // Interviews
  createInterview: (payload) =>
    request('/api/interviews', { method: 'POST', body: JSON.stringify(payload) }),
  listInterviews: () => request('/api/interviews'),
  getInterview: (id) => request(`/api/interviews/${id}`),
  startInterview: (id) => request(`/api/interviews/${id}/start`, { method: 'POST' }),
  submitAnswer: (id, payload) =>
    request(`/api/interviews/${id}/answer`, { method: 'POST', body: JSON.stringify(payload) }),
  nextQuestion: (id) => request(`/api/interviews/${id}/next`, { method: 'POST' }),
  updateInterviewState: (id, action, elapsedSeconds = null) =>
    request(`/api/interviews/${id}/state`, {
      method: 'PATCH',
      body: JSON.stringify({
        action,
        ...(elapsedSeconds !== null ? { elapsed_seconds: elapsedSeconds } : {}),
      }),
    }),
  deleteInterview: (id) => request(`/api/interviews/${id}`, { method: 'DELETE' }),
  logProctorEvent: (id, payload) =>
    request(`/api/interviews/${id}/proctor-event`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Reports & Analytics
  getReport: (interviewId) => request(`/api/reports/interview/${interviewId}`),
  generateReport: (interviewId, force = false) =>
    request(`/api/reports/interview/${interviewId}/generate?force=${force}`, { method: 'POST' }),
  getDashboardStats: () => request('/api/dashboard/stats'),
}

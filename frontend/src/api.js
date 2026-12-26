// The one place where the website talks to the backend.
//
// Usage:   const slots = await api('/slots/earliest')
//          await api('/appointments', { method: 'POST', body: { doctor_id: 1, start } })
//
// After login the token is kept in the browser and sent with every request.

const TOKEN_KEY = 'clinic_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token)
export const clearToken = () => localStorage.removeItem(TOKEN_KEY)

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let response
  try {
    response = await fetch('/api' + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    const error = new Error('Cannot reach the server')
    error.code = 'network'
    throw error
  }
  // 502/503/504 come from the dev server when the backend is not running.
  // Say so plainly instead of the vague "something went wrong".
  if ([502, 503, 504].includes(response.status)) {
    const error = new Error('Cannot reach the server')
    error.code = 'network'
    throw error
  }
  const data = await response.json().catch(() => ({}))

  // The token expired or the account was deactivated: go back to login.
  if (response.status === 401 && token && !path.startsWith('/auth/')) {
    clearToken()
    window.dispatchEvent(new Event('clinic-logout'))
  }
  if (!response.ok) {
    // `code` is a fixed word such as "slot_taken". The pages use it to show
    // the message in the user's language (see errors.* in the locale files).
    const error = new Error(data.message || 'Request failed')
    error.code = data.error || 'server_error'
    error.status = response.status
    throw error
  }
  return data
}

// Builds "?a=1&b=2" from an object, skipping empty values.
export function query(params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value)
  }
  const text = search.toString()
  return text ? '?' + text : ''
}

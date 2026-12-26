// Remembers who is logged in and shares it with every page.
//
// Any component can call:   const { user, login, logout } = useAuth()
import { createContext, useContext, useEffect, useState } from 'react'
import { api, clearToken, getToken, setToken } from './api'
import i18n from './i18n'

const AuthContext = createContext(null)

export const STAFF_ROLES = ['receptionist', 'doctor', 'nurse', 'admin']
export const isStaff = (user) => !!user && STAFF_ROLES.includes(user.role)
export const homeFor = (user) => (isStaff(user) ? '/staff' : '/')

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true) // true until we know who is logged in

  // When the page opens: if a token was saved earlier, ask the server who it is.
  useEffect(() => {
    if (!getToken()) {
      setLoading(false)
      return
    }
    api('/me')
      .then(setUser)
      .catch(() => clearToken())
      .finally(() => setLoading(false))
  }, [])

  // api.js fires this event when the server says the token is no longer valid.
  useEffect(() => {
    const onLogout = () => setUser(null)
    window.addEventListener('clinic-logout', onLogout)
    return () => window.removeEventListener('clinic-logout', onLogout)
  }, [])

  function signedIn({ token, user: account }) {
    setToken(token)
    setUser(account)
    // A patient sees the site in the language saved on their record.
    if (account.patient) i18n.changeLanguage(account.patient.preferred_language)
    return account
  }

  const value = {
    user,
    loading,
    login: async (username, password) =>
      signedIn(await api('/auth/login', { method: 'POST', body: { username, password } })),
    register: async (details) => signedIn(await api('/auth/register', { method: 'POST', body: details })),
    logout: () => {
      clearToken()
      setUser(null)
    },
    // A patient saves their own gender and age.
    saveDetails: async (details) => setUser(await api('/me', { method: 'PATCH', body: details })),
    // Save (or, with an empty value, remove) your own email address.
    saveEmail: async (email) => setUser(await api('/me', { method: 'PATCH', body: { email } })),
    // Switch language everywhere; for a patient, also save it on their record
    // so notifications arrive in the same language.
    setLanguage: async (language) => {
      i18n.changeLanguage(language)
      if (user?.patient) {
        setUser(await api('/me', { method: 'PATCH', body: { preferred_language: language } }))
      }
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

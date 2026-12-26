// The map of the website: which address shows which page, and who may open it.
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { STAFF_ROLES, homeFor, useAuth } from './auth'
import Layout from './components/Layout'
import { Loading } from './components/ui'
import AdminAudit from './pages/AdminAudit'
import AdminDemo from './pages/AdminDemo'
import AdminDoctors from './pages/AdminDoctors'
import AdminUsers from './pages/AdminUsers'
import Appointments from './pages/Appointments'
import Book from './pages/Book'
import Forgot from './pages/Forgot'
import Home from './pages/Home'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Notifications from './pages/Notifications'
import Profile from './pages/Profile'
import Register from './pages/Register'
import Reset from './pages/Reset'
import StaffAttention from './pages/StaffAttention'
import StaffDashboard from './pages/StaffDashboard'
import StaffPatient from './pages/StaffPatient'
import StaffPatients from './pages/StaffPatients'
import StaffReports from './pages/StaffReports'
import StaffSchedule from './pages/StaffSchedule'
import Waitlist from './pages/Waitlist'

// Lets a page open only for the given roles. A visitor who is not logged in
// sees the public landing page at "/", and is sent to login anywhere else.
// A logged-in user with the wrong role is sent to their own home page. The backend checks roles again on every
// request, so this is for convenience, not for security.
function Only({ roles, children }) {
  const { user, loading } = useAuth()
  const { pathname } = useLocation()
  if (loading) return <Loading />
  if (!user) return pathname === '/' ? <Landing /> : <Navigate to="/login" replace />
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />
  return children
}

// Login and register are for visitors; a logged-in user is sent home.
function Visitor({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <Loading />
  return user ? <Navigate to={homeFor(user)} replace /> : children
}

const PATIENT = ['patient']
const ADMIN = ['admin']

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Visitor><Login /></Visitor>} />
      <Route path="/register" element={<Visitor><Register /></Visitor>} />
      <Route path="/forgot" element={<Visitor><Forgot /></Visitor>} />
      <Route path="/reset" element={<Visitor><Reset /></Visitor>} />

      <Route element={<Only roles={PATIENT}><Layout /></Only>}>
        <Route path="/" element={<Home />} />
        <Route path="/book" element={<Book />} />
        <Route path="/appointments" element={<Appointments />} />
        <Route path="/waitlist" element={<Waitlist />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/profile" element={<Profile />} />
      </Route>

      <Route element={<Only roles={STAFF_ROLES}><Layout /></Only>}>
        <Route path="/staff" element={<StaffDashboard />} />
        <Route path="/staff/schedule" element={<StaffSchedule />} />
        <Route path="/staff/patients" element={<StaffPatients />} />
        <Route path="/staff/patients/:patientId" element={<StaffPatient />} />
        <Route path="/staff/patients/:patientId/book" element={<Book />} />
        <Route path="/staff/attention" element={<StaffAttention />} />
        <Route path="/staff/waitlist" element={<Waitlist />} />
        <Route path="/staff/reports" element={<StaffReports />} />
        <Route path="/staff/account" element={<Profile />} />
      </Route>

      <Route element={<Only roles={ADMIN}><Layout /></Only>}>
        <Route path="/admin/users" element={<AdminUsers />} />
        <Route path="/admin/doctors" element={<AdminDoctors />} />
        <Route path="/admin/audit" element={<AdminAudit />} />
        <Route path="/admin/demo" element={<AdminDemo />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

/**
 * ProtectedRoute — wraps routes that require the user to be logged in.
 * Redirects to /login if there is no active session.
 */
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function ProtectedRoute() {
  const { token } = useAuth()
  return token ? <Outlet /> : <Navigate to="/login" replace />
}

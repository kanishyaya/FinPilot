/**
 * RegisterPage — FinPilot Phase 19 redesign.
 */
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { register as registerApi } from '../api/auth'
import { useAuth } from '../context/AuthContext'

export default function RegisterPage() {
  const { login } = useAuth()
  const navigate  = useNavigate()
  const [form, setForm]       = useState({ name: '', email: '', password: '', confirm: '' })
  const [error, setError]     = useState(null)
  const [loading, setLoading] = useState(false)

  function handleChange(e) { setForm({ ...form, [e.target.name]: e.target.value }) }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    if (form.password !== form.confirm) { setError('Passwords do not match.'); return }
    if (form.password.length < 6)       { setError('Password must be at least 6 characters.'); return }
    setLoading(true)
    try {
      const data = await registerApi({ name: form.name, email: form.email, password: form.password })
      login(data)
      navigate('/dashboard')
    } catch (err) {
      setError(err.response?.data?.detail ?? 'Registration failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ backgroundColor: 'var(--fp-bg)' }}>
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse 60% 50% at 50% -10%, rgba(99,102,241,0.08), transparent)' }}
      />
      <div className="w-full max-w-sm relative">
        <div className="text-center mb-8">
          <div
            className="inline-flex w-12 h-12 rounded-2xl items-center justify-center mb-4"
            style={{ background: 'linear-gradient(135deg, #6366F1, #8B5CF6)', boxShadow: '0 4px 16px rgba(99,102,241,0.3)' }}
          >
            <svg width="22" height="22" viewBox="0 0 16 16" fill="none">
              <path d="M2 12L5.5 6.5L8.5 9.5L12 4L14 7" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <h1 className="text-2xl font-bold mb-1" style={{ color: 'var(--fp-text-primary)', letterSpacing: '-0.02em' }}>
            Create your account
          </h1>
          <p className="text-sm" style={{ color: 'var(--fp-text-muted)' }}>Join FinPilot and take control of your finances</p>
        </div>

        <div className="fp-card p-7">
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div>
              <label className="label" htmlFor="name">Full name</label>
              <input id="name" name="name" type="text" required value={form.name} onChange={handleChange} className="input" placeholder="Rahul Sharma" autoComplete="name"/>
            </div>
            <div>
              <label className="label" htmlFor="email">Email address</label>
              <input id="email" name="email" type="email" required value={form.email} onChange={handleChange} className="input" placeholder="you@example.com" autoComplete="email"/>
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input id="password" name="password" type="password" required value={form.password} onChange={handleChange} className="input" placeholder="At least 6 characters" autoComplete="new-password"/>
            </div>
            <div>
              <label className="label" htmlFor="confirm">Confirm password</label>
              <input id="confirm" name="confirm" type="password" required value={form.confirm} onChange={handleChange} className="input" placeholder="••••••••" autoComplete="new-password"/>
            </div>

            {error && <div className="alert alert-error text-sm">{error}</div>}

            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
              {loading ? (
                <span className="flex items-center gap-2 justify-center">
                  <span className="fp-spinner-sm"/> Creating account…
                </span>
              ) : 'Create account'}
            </button>
          </form>
        </div>

        <p className="text-center text-sm mt-5" style={{ color: 'var(--fp-text-muted)' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--fp-accent)', fontWeight: 500 }}>Sign in</Link>
        </p>
      </div>
    </div>
  )
}

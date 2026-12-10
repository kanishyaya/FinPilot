/**
 * Authentication API calls.
 * All functions return the response data directly; errors bubble up.
 */
import axiosClient from './axiosClient'

/** Register a new account. Returns { access_token, user_id, name, email } */
export async function register({ name, email, password }) {
  const { data } = await axiosClient.post('/auth/register', { name, email, password })
  return data
}

/** Log in with email + password. Returns { access_token, user_id, name, email } */
export async function login({ email, password }) {
  const { data } = await axiosClient.post('/auth/login', { email, password })
  return data
}

/** Fetch the current user's profile (uses stored token automatically). */
export async function fetchMe() {
  const { data } = await axiosClient.get('/auth/me')
  return data
}

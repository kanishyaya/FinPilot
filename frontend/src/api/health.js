import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

export async function fetchHealth() {
  const { data } = await api.get('/health')
  return data
}

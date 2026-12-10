import api from './axiosClient'

export const getNetWorthSummary = () => api.get('/net-worth/summary').then(r => r.data)
export const getAssets          = () => api.get('/net-worth/assets').then(r => r.data)
export const createAsset        = (data) => api.post('/net-worth/assets', data).then(r => r.data)
export const updateAsset        = (id, data) => api.put(`/net-worth/assets/${id}`, data).then(r => r.data)
export const deleteAsset        = (id) => api.delete(`/net-worth/assets/${id}`)
export const saveSnapshot       = () => api.post('/net-worth/snapshot').then(r => r.data)
export const getHistory         = (months = 12) => api.get(`/net-worth/history?months=${months}`).then(r => r.data)

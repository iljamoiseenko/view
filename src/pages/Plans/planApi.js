import { api } from '../../api/client'

// A friend without an account gets a key when they answer; it lets the same
// browser see "you" in the plan and change the answer.
const keyName = id => `view_plan_${id}`
const guestHeaders = id => {
  const key = localStorage.getItem(keyName(id))
  return key ? { 'X-Plan-Guest': key } : undefined
}

export const planApi = {
  get: id => api.get(`/plans/${id}`, guestHeaders(id)),
  answer: async (id, body) => {
    const { plan, guestKey } = await api.post(`/plans/${id}/answer`, body, guestHeaders(id))
    if (guestKey) localStorage.setItem(keyName(id), guestKey)
    return plan
  },
  note: (id, note) => api.post(`/plans/${id}/note`, { note }, guestHeaders(id)),
}

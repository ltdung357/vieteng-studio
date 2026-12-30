async function request(url, options = {}, attempt = 0) {
  let res;
  try {
    res = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      ...options
    });
  } catch (networkErr) {
    // Server is waking up (Render Free cold start) — retry a few times quietly
    if (attempt < 4) {
      await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
      return request(url, options, attempt + 1);
    }
    throw new Error('Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.');
  }
  if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 4) {
    await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
    return request(url, options, attempt + 1);
  }
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  if (!res.ok) {
    const msg = (data && data.error) || `Lỗi máy chủ (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  me: () => request('/api/auth/me'),
  login: (username, password) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  register: (username, displayName, password) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify({ username, displayName, password }) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  getCurriculum: () => request('/api/curriculum'),
  getState: () => request('/api/state'),

  recordVocabMode: (wordId, mode) =>
    request('/api/vocab/mode', { method: 'POST', body: JSON.stringify({ wordId, mode }) }),
  reviewVocab: (wordId, rating) =>
    request('/api/vocab/review', { method: 'POST', body: JSON.stringify({ wordId, rating }) }),

  addCustomWord: (payload) =>
    request('/api/vocab/custom', { method: 'POST', body: JSON.stringify(payload) }),
  deleteCustomWord: (id) =>
    request(`/api/vocab/custom/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  saveGrammarProgress: (payload) =>
    request('/api/grammar/progress', { method: 'POST', body: JSON.stringify(payload) }),

  saveSettings: (payload) =>
    request('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),

  getVapidPublicKey: () => request('/api/push/vapid-public-key'),
  subscribePush: (sub) =>
    request('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub) }),
  sendTestPush: () => request('/api/push/test', { method: 'POST' }),

  resetProgress: () => request('/api/reset', { method: 'POST' })
};

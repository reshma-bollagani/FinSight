const store = {
  get: () => JSON.parse(localStorage.getItem('fs_auth') || 'null'),
  set: (v) => {
    if (v) localStorage.setItem('fs_auth', JSON.stringify(v)); else localStorage.removeItem('fs_auth');
    window.dispatchEvent(new Event('fs-session')); // lets the menu and other parts of the page react to login, logout and profile changes
  },
};
async function raw(path, opts = {}, token) {
  const res = await fetch((import.meta.env.VITE_API_URL || '') + '/api' + path, {
    ...opts, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = opts.blob && res.ok ? await res.blob() : opts.text ? await res.text() : await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status, needsVerify: data.needsVerify, needsSignup: data.needsSignup, exists: data.exists, retryAfter: data.retryAfter });
  return data;
}
export async function api(path, opts) {
  const auth = store.get();
  try { return await raw(path, opts, auth?.accessToken); }
  catch (e) {
    if (e.status !== 401 || !auth?.refreshToken) throw e;
    try {
      const t = await raw('/auth/refresh', { method: 'POST', body: { refreshToken: auth.refreshToken } });
      store.set({ ...auth, ...t });
      return await raw(path, opts, t.accessToken);
    } catch { store.set(null); location.href = '/login'; throw e; }
  }
}
export const session = store;
// Tolerates numeric strings (e.g. "1234.00") and never prints NaN.
export const inr = (n) => {
  const v = Number(n);
  return (v < 0 ? '−₹' : '₹') + Math.round(Math.abs(Number.isFinite(v) ? v : 0)).toLocaleString('en-IN');
};

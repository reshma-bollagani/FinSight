import { useEffect, useState } from 'react';
import { api, session } from './api.js';
import { PageHead } from './ui.jsx';
import { validateName, NAME_HINT } from './validate.js';
import { logout } from './Nav.jsx';
import { useNavigate } from 'react-router-dom';

const card = 'card-anim rounded-2xl bg-surface border border-line shadow-[0_4px_24px_-8px_rgba(19,99,223,0.18)] p-5';
const input = 'w-full rounded-xl border border-ink/15 bg-surface px-3.5 py-2.5 text-sm focus:border-leaf focus:ring-4 focus:ring-leaf/15 outline-none transition';
const btn = 'rounded-xl bg-gradient-to-r from-leaf to-[#12B5E5] text-white px-4 py-2.5 text-sm font-semibold shadow-md shadow-leaf/30 hover:brightness-110 active:scale-95 transition disabled:opacity-50';

function useMe() {
  const [me, setMe] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/me').then(setMe).catch((e) => setErr(e.message)); }, []);
  return [me, setMe, err];
}

// Sign-in details and the log out button, shown at the top of the Account page
export function AccountSummary() {
  const [me, , err] = useMe();
  const nav = useNavigate();
  return (
    <div className={`${card} space-y-3`}>
      <h3 className="font-semibold">🔐 Sign-in</h3>
      {err && <p className="text-sm text-rose">{err}</p>}
      {!me && !err && <div className="h-16 rounded-xl skeleton" />}
      {me && (
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-ink/60">Email</dt><dd className="font-medium">{me.email || 'Not added'}</dd></div>
          <div><dt className="text-ink/60">Mobile</dt><dd className="font-medium">{me.phone || 'Not added'}</dd></div>
          <div><dt className="text-ink/60">Status</dt><dd className="font-medium text-gain">{me.verified ? '✓ Verified' : 'Not verified'}</dd></div>
        </dl>
      )}
      <button type="button" onClick={() => logout(nav)} className="rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-rose transition hover:bg-rose/10">Log out</button>
    </div>
  );
}

export function ProfilePage() {
  const [me, setMe, loadErr] = useMe();
  const [name, setName] = useState('');
  const [msg, setMsg] = useState({ ok: false, text: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (me) setName(me.name); }, [me]);
  const save = async (e) => {
    e.preventDefault();
    const bad = validateName(name);
    if (bad) return setMsg({ ok: false, text: bad });
    setBusy(true); setMsg({ ok: false, text: '' });
    try {
      const u = await api('/me', { method: 'PATCH', body: { name: name.trim() } });
      setMe({ ...me, ...u }); session.set({ ...session.get(), user: { ...session.get().user, ...u } });
      setMsg({ ok: true, text: 'Profile updated.' });
    } catch (e2) { setMsg({ ok: false, text: e2.message }); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-6">
      <PageHead title="Profile" sub="How FinSight addresses you" />
      <form onSubmit={save} className={`${card} max-w-xl space-y-4`} noValidate>
        {loadErr && <p className="text-sm text-rose">{loadErr}</p>}
        <label className="block text-sm font-medium">Full name
          <input className={`${input} mt-1`} value={name} onChange={(e) => { setName(e.target.value); setMsg({ ok: false, text: '' }); }} maxLength={60} autoComplete="name" aria-invalid={!msg.ok && !!msg.text} />
        </label>
        <p className="text-xs text-ink/50">{NAME_HINT}</p>
        {me && <div className="grid gap-3 text-sm sm:grid-cols-2"><div><div className="text-ink/60">Email</div><div className="font-medium">{me.email || 'Not added'}</div></div><div><div className="text-ink/60">Mobile</div><div className="font-medium">{me.phone || 'Not added'}</div></div></div>}
        <p className="text-xs text-ink/50">Your email and mobile number are verified with a one-time code, so they can only be changed by signing in with a different one.</p>
        {msg.text && <p className={`text-sm ${msg.ok ? 'text-gain' : 'text-rose'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <button className={btn} disabled={busy || !me}>{busy ? 'Saving…' : 'Save profile'}</button>
      </form>
    </div>
  );
}

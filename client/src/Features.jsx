import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, inr } from './api.js';
import { VerifiedBadge } from './Planner.jsx';
import { AccountSummary } from './Account.jsx';
import { Logo, ThemeToggle, PageHead, Empty, HelpNote } from './ui.jsx';

const card = 'card-anim rounded-2xl bg-surface border border-line shadow-[0_4px_24px_-8px_rgba(19,99,223,0.18)] p-5';
const input = 'w-full rounded-xl border border-ink/15 bg-surface px-3.5 py-2.5 text-sm focus:border-leaf focus:ring-4 focus:ring-leaf/15 outline-none transition';
const btn = 'rounded-xl bg-gradient-to-r from-leaf to-[#12B5E5] text-white px-4 py-2.5 text-sm font-semibold shadow-md shadow-leaf/30 hover:brightness-110 active:scale-95 transition disabled:opacity-50';
const ghost = 'rounded-xl border border-line px-4 py-2.5 text-sm font-medium hover:bg-leaf-soft transition disabled:opacity-50';

// ---------- Forgot / reset password ----------
function AuthFrame({ title, children }) {
  return (
    <div className="grid min-h-screen place-items-center bg-[#07142E] p-4">
      <div className="paper page-in w-full max-w-md rounded-3xl bg-surface p-8 shadow-2xl">
        <div className="flex items-center justify-between"><Link to="/"><Logo /></Link><ThemeToggle /></div>
        <h1 className="mt-6 text-3xl font-bold">{title}</h1>
        <div className="mt-4 space-y-4">{children}</div>
      </div>
    </div>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api('/auth/forgot', { method: 'POST', body: { email } }); setDone(true); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <AuthFrame title="Forgot your password?">
      {done ? <p className="rounded-xl bg-gain-soft p-4 text-sm">If an account exists for <b>{email}</b>, a reset link is on its way. It works for 30 minutes. Check your spam folder too.</p> : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-ink/60">Enter your email and we will send you a link to choose a new one.</p>
          <input className={input} type="email" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          {err && <p className="text-sm text-rose" role="alert">{err}</p>}
          <button className={`${btn} w-full py-3`} disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
      <Link to="/login" className="block text-center text-sm text-leaf">Back to log in</Link>
    </AuthFrame>
  );
}

export function ResetPassword() {
  const [q] = useSearchParams();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const token = q.get('token') || '';
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/auth/reset', { method: 'POST', body: { token, password: pw } }); setOk(true); setTimeout(() => nav('/login'), 1800); } catch (e) { setErr(e.message); }
  };
  return (
    <AuthFrame title="Choose a new password">
      {ok ? <p className="rounded-xl bg-gain-soft p-4 text-sm">Password changed. Taking you to log in…</p> : (
        <form onSubmit={submit} className="space-y-4">
          <input className={input} type="password" placeholder="New password (8+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} autoComplete="new-password" />
          {err && <p className="text-sm text-rose" role="alert">{err}</p>}
          <button className={`${btn} w-full py-3`} disabled={!token}>Save new password</button>
          {!token && <p className="text-sm text-rose">This link is missing its token. Request a new one.</p>}
        </form>
      )}
    </AuthFrame>
  );
}

// ---------- Why did this change? ----------
export function ExplainPanel() {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setOpen(true); if (d) return;
    setBusy(true); setErr('');
    try { setD(await api('/explain')); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const max = Math.max(1, ...(d?.drivers || []).map((x) => Math.abs(x.delta)));
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-semibold">Why did this change?</h3><p className="text-sm text-ink/60">Compares this month with the same day last month.</p></div>
        <button className={btn} onClick={open ? () => setOpen(false) : go}>{open ? 'Hide' : '🔍 Explain my numbers'}</button>
      </div>
      {open && (
        <div className="mt-4 space-y-3">
          {busy && <div className="h-20 rounded-xl skeleton" />}
          {err && <p className="text-sm text-rose">{err}</p>}
          {d && <>
            <p className="font-medium">{d.headline}</p>
            {d.narrative && <p className="rounded-xl bg-leaf-soft p-3 text-sm">✨ {d.narrative} <VerifiedBadge verified={d.verified} /></p>}
            {d.drivers.map((x) => (
              <div key={x.category} className="text-sm">
                <div className="flex justify-between"><span>{x.category}</span><span className={x.delta > 0 ? 'text-rose' : 'text-gain'}>{x.delta > 0 ? '+' : '−'}{inr(Math.abs(x.delta))}{x.pct !== null && ` (${x.pct > 0 ? '+' : ''}${x.pct}%)`}</span></div>
                <div className="mt-1 h-2 rounded-full bg-ink/10"><div className="h-full rounded-full" style={{ width: `${Math.max(4, (Math.abs(x.delta) / max) * 100)}%`, background: x.delta > 0 ? '#E5405E' : '#12A06B' }} /></div>
              </div>
            ))}
            {d.notes.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-ink/70">{d.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          </>}
        </div>
      )}
    </div>
  );
}

// ---------- Quick add + receipt scan ----------
async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82).split(',')[1];
}

export function QuickAdd({ cats, onSaved }) {
  const [text, setText] = useState('');
  const [draft, setDraft] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const wrap = async (fn) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const parse = (e) => { e.preventDefault(); if (text.trim()) wrap(async () => setDraft(await api('/transactions/parse', { method: 'POST', body: { text } }))); };
  const scan = (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (file) wrap(async () => setDraft(await api('/transactions/receipt', { method: 'POST', body: { image: await shrinkImage(file), mimeType: 'image/jpeg' } })));
  };
  const save = () => wrap(async () => {
    await api('/transactions', { method: 'POST', body: { type: draft.type, amount: +draft.amount, description: draft.description, date: draft.date, categoryId: +draft.categoryId } });
    setDraft(null); setText(''); onSaved();
  });
  const set = (k) => (e) => setDraft({ ...draft, [k]: e.target.value });
  return (
    <div className={card}>
      <form onSubmit={parse} className="flex flex-wrap gap-3">
        <input className={`${input} flex-1 min-w-[220px]`} placeholder='Quick add: "chai 40" or "Swiggy 450 yesterday"' value={text} onChange={(e) => setText(e.target.value)} maxLength={200} />
        <button className={btn} disabled={busy || !text.trim()}>Add</button>
        <label className={`${ghost} cursor-pointer ${busy ? 'opacity-50' : ''}`}>📷 Scan receipt<input type="file" accept="image/*" capture="environment" className="hidden" onChange={scan} disabled={busy} /></label>
      </form>
      {busy && <p className="mt-3 text-sm text-ink/60">Working on it…</p>}
      {err && <p className="mt-3 text-sm text-rose" role="alert">{err}</p>}
      {draft && (
        <div className="mt-4 rounded-xl border border-leaf/30 bg-leaf-soft p-4">
          <p className="mb-3 text-sm font-semibold">Check and confirm</p>
          <div className="grid gap-3 sm:grid-cols-5">
            <select className={input} value={draft.type} onChange={set('type')}><option value="expense">Expense</option><option value="income">Income</option></select>
            <input className={`${input} sm:col-span-2`} value={draft.description} onChange={set('description')} maxLength={120} />
            <input className={input} type="number" step="0.01" min="0.01" value={draft.amount} onChange={set('amount')} />
            <input className={input} type="date" value={draft.date} onChange={set('date')} />
            <select className={`${input} sm:col-span-2`} value={draft.categoryId} onChange={set('categoryId')}>{cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select>
          </div>
          <div className="mt-3 flex items-center gap-3"><button className={btn} onClick={save} disabled={busy}>Save transaction</button><button className={ghost} onClick={() => setDraft(null)}>Discard</button><span className="text-xs text-ink/50">Category chosen by {draft.source}</span></div>
        </div>
      )}
    </div>
  );
}

// ---------- Spending calendar ----------
const HEAT = ['bg-ink/5', 'bg-leaf/20', 'bg-leaf/40', 'bg-leaf/65', 'bg-leaf text-white'];
export function CalendarPage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [d, setD] = useState(null);
  const [sel, setSel] = useState(null);
  useEffect(() => { setD(null); setSel(null); api('/calendar?month=' + month).then(setD); }, [month]);
  const shift = (n) => { const [y, m] = month.split('-').map(Number); setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)); };
  const [y, m] = month.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const byDate = useMemo(() => Object.fromEntries((d?.days || []).map((x) => [x.date, x])), [d]);
  const picked = sel && byDate[sel];
  return (
    <div className="space-y-6">
      <PageHead title="Calendar" sub="See which days your money moved" />
      <HelpNote id="calendar" title="What is the calendar for?">
        <p>It shows your spending <b>day by day</b>. Each day shows the amount spent, and darker days mean heavier spending, so you can spot expensive days (weekends, salary day, festivals) at a glance.</p>
        <p>Use the arrows to move between months. Tap a day to see its transactions. Days with no entry are blank. If every day is blank, add a few transactions first.</p>
      </HelpNote>
      <div className={card}>
        <div className="mb-4 flex items-center justify-between">
          <button className={ghost} onClick={() => shift(-1)} aria-label="Previous month">←</button>
          <div className="text-center"><div className="font-display text-xl font-bold">{new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</div>{d && <div className="text-sm text-ink/60">{inr(d.total)} spent</div>}</div>
          <button className={ghost} onClick={() => shift(1)} aria-label="Next month">→</button>
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center text-xs text-ink/50">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => <div key={x}>{x}</div>)}</div>
        <div className="mt-1.5 grid grid-cols-7 gap-1.5">
          {Array.from({ length: lead }, (_, i) => <div key={'l' + i} />)}
          {Array.from({ length: days }, (_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, '0')}`, e = byDate[date];
            return (
              <button key={date} onClick={() => setSel(date)} className={`aspect-square rounded-xl p-1 text-xs transition hover:scale-105 ${HEAT[e?.level || 0]} ${sel === date ? 'ring-2 ring-coin' : ''}`} title={e ? `${inr(e.spent)} spent` : 'No spending'}>
                <div className="font-semibold">{i + 1}</div>{e?.spent > 0 && <div className="hidden text-[10px] sm:block">{inr(e.spent)}</div>}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex items-center gap-2 text-xs text-ink/50">Less {HEAT.map((h, i) => <span key={i} className={`size-4 rounded ${h.split(' ')[0]}`} />)} More</div>
      </div>
      {!d && <div className="h-24 rounded-2xl skeleton" />}
      {d && d.days.length === 0 && <div className={card}><Empty title="Nothing this month" text="Add transactions and they will show up here." /></div>}
      {sel && <div className={card}>
        <h3 className="mb-2 font-semibold">{new Date(sel + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</h3>
        {!picked ? <p className="text-sm text-ink/60">No transactions on this day.</p> : picked.items.map((t) => (
          <div key={t.id} className="flex items-center justify-between border-b border-ink/5 py-2 text-sm last:border-0"><span><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: t.color }} />{t.description} <span className="text-ink/50">· {t.category}</span></span><b className={t.type === 'income' ? 'text-gain' : ''}>{t.type === 'income' ? '+' : '−'}{inr(t.amount)}</b></div>
        ))}
      </div>}
    </div>
  );
}

// ---------- Household ----------
export function HouseholdPage() {
  const [d, setD] = useState(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [cats, setCats] = useState([]);
  const [b, setB] = useState({ category: 'Food', amount: '' });
  const [err, setErr] = useState('');
  const load = () => api('/household').then(setD);
  useEffect(() => { load(); api('/categories').then(setCats); }, []);
  const run = (fn) => async (e) => { e?.preventDefault(); setErr(''); try { await fn(); await load(); } catch (x) { setErr(x.message); } };
  if (!d) return <div className="h-48 rounded-2xl skeleton" />;
  if (!d.household) return (
    <div className="space-y-6">
      <PageHead title="Household" sub="Share budgets with a partner or flatmates. Only transactions you mark as shared are visible." />
      <HelpNote id="household" title="How does a household work?">
        <p><b>Start a household</b> gives you an invite code. Send it to your partner or flatmates, and they enter it under <b>Join with a code</b>.</p>
        <p>Members see shared budgets and shared spending for the month. Only transactions you tick <b>Share with household</b> on are visible to others. Everything else stays private to you.</p>
        <p>Use it for rent, groceries and bills you split. You can try it with a second account.</p>
      </HelpNote>
      {err && <p className="text-sm text-rose" role="alert">{err}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <form onSubmit={run(() => api('/household', { method: 'POST', body: { name } }))} className={`${card} space-y-3`}><h3 className="font-semibold">Start a household</h3><input className={input} placeholder="e.g. Flat 4B" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={40} /><button className={btn}>Create</button></form>
        <form onSubmit={run(() => api('/household/join', { method: 'POST', body: { code } }))} className={`${card} space-y-3`}><h3 className="font-semibold">Join with a code</h3><input className={`${input} font-mono uppercase tracking-widest`} placeholder="INVITE CODE" value={code} onChange={(e) => setCode(e.target.value)} required minLength={4} maxLength={12} /><button className={btn}>Join</button></form>
      </div>
    </div>
  );
  return (
    <div className="space-y-6">
      <PageHead title={d.household.name} sub="Shared budgets and shared spending this month" />
      {err && <p className="text-sm text-rose" role="alert">{err}</p>}
      <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
        <div><div className="text-sm text-ink/60">Invite code</div><div className="font-mono text-2xl font-bold tracking-widest">{d.household.inviteCode}</div></div>
        <div className="flex gap-2"><button className={ghost} onClick={() => navigator.clipboard?.writeText(d.household.inviteCode)}>Copy</button><button className={ghost} onClick={run(async () => { if (confirm('Leave this household?')) await api('/household/leave', { method: 'POST' }); })}>Leave</button></div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className={card}><h3 className="mb-3 font-semibold">Who paid what</h3>
          {d.members.map((m) => <div key={m.id} className="flex justify-between border-b border-ink/5 py-2 text-sm last:border-0"><span>{m.name}{m.you && ' (you)'}</span><span>{inr(m.paid)} <span className={m.balance >= 0 ? 'text-gain' : 'text-rose'}>{m.balance >= 0 ? 'is owed' : 'owes'} {inr(Math.abs(m.balance))}</span></span></div>)}
          <p className="mt-3 text-xs text-ink/50">Balances assume an equal split of {inr(d.total)} shared spending.</p></div>
        <div className={card}><h3 className="mb-3 font-semibold">Shared budgets</h3>
          {d.budgets.length === 0 && <p className="text-sm text-ink/60">No shared budgets yet.</p>}
          {d.budgets.map((x) => <div key={x.category} className="mb-3"><div className="flex justify-between text-sm"><span>{x.category}</span><span>{inr(x.spent)} / {inr(x.budget)}</span></div><div className="mt-1 h-2 rounded-full bg-ink/10"><div className="h-full rounded-full" style={{ width: Math.min(100, x.pct) + '%', background: x.pct >= 100 ? '#E5405E' : x.pct >= 80 ? '#FFB020' : '#1363DF' }} /></div></div>)}
          <form onSubmit={run(() => api('/household/budget', { method: 'PUT', body: { category: b.category, amount: +b.amount } }).then(() => setB({ ...b, amount: '' })))} className="mt-3 flex gap-2">
            <select className={input} value={b.category} onChange={(e) => setB({ ...b, category: e.target.value })}>{cats.filter((c) => c.type === 'expense').map((c) => <option key={c.id}>{c.name}</option>)}</select>
            <input className={input} type="number" min="1" placeholder="Limit" value={b.amount} onChange={(e) => setB({ ...b, amount: e.target.value })} required /><button className={btn}>Set</button></form></div>
      </div>
      <div className={card}><h3 className="mb-2 font-semibold">Recent shared spending</h3>
        {d.recent.length === 0 && <Empty title="Nothing shared yet" text='Tick "Share with household" when you add a transaction.' />}
        {d.recent.map((t) => <div key={t.id} className="flex justify-between border-b border-ink/5 py-2 text-sm last:border-0"><span>{t.description} <span className="text-ink/50">· {t.who} · {t.category} · {t.date}</span></span><b>{inr(t.amount)}</b></div>)}</div>
    </div>
  );
}

// ---------- Settings: notifications + install ----------
const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };

export function SettingsPage() {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [installEvt, setInstallEvt] = useState(window.__installPrompt || null);
  useEffect(() => {
    if (!supported) return;
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setOn(!!s)).catch(() => {});
    const h = (e) => { e.preventDefault(); window.__installPrompt = e; setInstallEvt(e); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  const enable = async () => {
    setBusy(true); setMsg('');
    try {
      const { publicKey } = await api('/push/key');
      if (!publicKey) throw new Error('Push is not configured on this server yet (VAPID keys missing).');
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser settings.');
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) }));
      await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
      setOn(true); setMsg('Notifications are on for this device.');
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
      setOn(false); setMsg('Notifications are off for this device.');
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const test = async () => { try { await api('/push/test', { method: 'POST' }); setMsg('Sent. You should see it in a moment.'); } catch (e) { setMsg(e.message); } };
  return (
    <div className="space-y-6">
      <PageHead title="Account" sub="Sign-in, alerts and installing FinSight on your phone" />
      <AccountSummary />
      <div className={`${card} space-y-3`}>
        <h3 className="font-semibold">🔔 Alerts</h3>
        <p className="text-sm text-ink/60">Get a push notification when a budget reaches 80% or 100%, plus a weekly "your week in numbers" summary. Email alerts are sent too if your account has an email.</p>
        {!supported ? <p className="text-sm text-rose">This browser does not support push notifications. On iPhone, add FinSight to your Home Screen first.</p> : (
          <div className="flex flex-wrap gap-3">{on ? <><button className={ghost} onClick={disable} disabled={busy}>Turn off on this device</button><button className={btn} onClick={test}>Send a test</button></> : <button className={btn} onClick={enable} disabled={busy}>Turn on notifications</button>}</div>
        )}
        {msg && <p className="text-sm text-leaf" role="status">{msg}</p>}
      </div>
      <div className={`${card} space-y-3`}>
        <h3 className="font-semibold">📱 Install the app</h3>
        <p className="text-sm text-ink/60">FinSight works like an app from your home screen: full screen, its own icon, and it opens even on a weak connection.</p>
        {installEvt ? <button className={btn} onClick={async () => { installEvt.prompt(); await installEvt.userChoice; setInstallEvt(null); window.__installPrompt = null; }}>Install FinSight</button> : <p className="text-sm text-ink/60">On Android Chrome use the browser menu, then "Install app". On iPhone Safari tap Share, then "Add to Home Screen".</p>}
      </div>
    </div>
  );
}

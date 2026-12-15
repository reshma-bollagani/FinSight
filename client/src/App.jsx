import { useEffect, useState, useRef } from 'react';
import { Routes, Route, Navigate, NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import Landing from './Landing.jsx';
import Login from './Login.jsx';
import { Logo, ThemeToggle, PageHead, Empty } from './ui.jsx';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Tooltip, Legend, Filler } from 'chart.js';
import { Line, Doughnut } from 'react-chartjs-2';
import { api, session, inr } from './api.js';
import { Analytics, Goals, DataPage, Recurring, Insights, Reports } from './Extra.jsx';
import { AccountMenu } from './Nav.jsx';
import { ProfilePage } from './Account.jsx';
import { PlannerPage, AnomaliesPage, ReviewPage, VerifiedBadge } from './Planner.jsx';
import { ForgotPassword, ResetPassword, ExplainPanel, QuickAdd, CalendarPage, HouseholdPage, SettingsPage } from './Features.jsx';

ChartJS.defaults.color = '#7a8aa6';
ChartJS.defaults.borderColor = 'rgba(128,128,128,.15)';
ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Tooltip, Legend, Filler);

const card = 'card-anim rounded-2xl bg-surface border border-line shadow-[0_4px_24px_-8px_rgba(19,99,223,0.18)] p-5';
const input = 'w-full rounded-xl border border-ink/15 bg-surface px-3.5 py-2.5 text-sm focus:border-leaf focus:ring-4 focus:ring-leaf/15 outline-none transition';
const btn = 'rounded-xl bg-gradient-to-r from-leaf to-[#12B5E5] text-white px-4 py-2.5 text-sm font-semibold shadow-md shadow-leaf/30 hover:brightness-110 active:scale-95 transition disabled:opacity-50';

function Shell({ children }) {
  const nav = useNavigate();
  const loc = useLocation();
  const links = [['/', 'Home', '🏠'], ['/transactions', 'Transactions', '🧾'], ['/budgets', 'Budgets', '🎯'], ['/analytics', 'Analytics', '📊'], ['/assistant', 'Assistant', '✨'], ['/planner', 'Planner', '🧭'], ['/anomalies', 'Unusual', '🚨'], ['/review', 'Review', '📝'], ['/reports', 'Reports', '📄'], ['/goals', 'Goals', '🏆'], ['/calendar', 'Calendar', '📅'], ['/household', 'Household', '👥'], ['/recurring', 'Recurring', '🔁'], ['/data', 'Import & export', '📥']];
  const cls = ({ isActive }) => `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm ${isActive ? 'bg-leaf-soft text-leaf font-semibold' : 'text-ink/70 hover:bg-ink/5'}`;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden lg:flex flex-col gap-1 w-64 p-5 sticky top-0 h-screen bg-surface border-r border-ink/10">
        <div className="mb-3 px-2 flex items-center justify-between"><Link to="/"><Logo /></Link><ThemeToggle /></div>
        {links.map(([to, label, icon]) => <NavLink key={to} to={to} end={to === '/'} className={cls}><span>{icon}</span>{label}</NavLink>)}
      </aside>
      <main className="flex-1 min-w-0 p-5 pb-24 lg:p-10 max-w-6xl w-full"><div className="mb-5 flex items-center justify-between gap-3"><div className="lg:hidden"><Logo size={30} /></div><div className="flex items-center gap-3 ml-auto"><div className="lg:hidden"><ThemeToggle /></div><AccountMenu compact={false} className="w-auto min-w-[10rem] max-w-[14rem]" /></div></div><div key={loc.pathname} className="page-in">{children}</div></main>
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-10 bg-surface border-t border-ink/10 flex justify-around py-2">
        {links.slice(0, 5).map(([to, label, icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex flex-col items-center text-[11px] px-2 ${isActive ? 'text-leaf font-semibold' : 'text-ink/60'}`}><span className="text-lg">{icon}</span>{label}</NavLink>
        ))}
      </nav>
    </div>
  );
}

function Stat({ label, value, tone }) {
  return <div className={card}><div className="text-sm text-ink/60">{label}</div><div className={`font-display text-3xl font-bold mt-1 ${tone || ''}`}>{value}</div></div>;
}

function CountUp({ v }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf, t0;
    const step = (t) => { t0 ??= t; const p = Math.min(1, (t - t0) / 900); setN(v * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return inr(n);
}

// One-time nudge so notifications are discoverable (they used to live only on the Account page).
function NotifyPrompt() {
  const can = typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && Notification.permission === 'default';
  const [hide, setHide] = useState(() => { try { return localStorage.getItem('fs-notify-nudge') === '1'; } catch { return false; } });
  if (!can || hide) return null;
  const close = () => { setHide(true); try { localStorage.setItem('fs-notify-nudge', '1'); } catch { /* optional */ } };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-leaf-soft/60 px-4 py-3 text-sm" data-testid="notify-nudge">
      <span>🔔 Get an alert when a budget reaches 80% or 100%, plus a weekly summary.</span>
      <span className="flex gap-2"><Link to="/account" className="rounded-xl bg-leaf px-3 py-1.5 font-semibold text-white">Turn on notifications</Link><button type="button" onClick={close} className="rounded-xl px-3 py-1.5 text-ink/60 hover:bg-ink/5">Not now</button></span>
    </div>
  );
}

function Dashboard() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/dashboard').then(setD); }, []);
  if (!d) return <div className="space-y-4"><div className="h-44 rounded-3xl skeleton" /><div className="h-28 rounded-3xl skeleton" /><div className="h-64 rounded-3xl skeleton" /></div>;
  const { current, forecast, trend, categories, budgets, recent } = d;
  const total = budgets.reduce((s, b) => s + b.budget, 0);
  const pct = total ? Math.min(100, Math.round((current.expense / total) * 100)) : 0;
  const name = (session.get()?.user?.name || '').split(' ')[0];
  const mini = (label, v) => <div><div className="text-xs text-white/60">{label}</div><div className="font-semibold"><CountUp v={v} /></div></div>;
  return (
    <div className="space-y-6">
      <NotifyPrompt />
      <div><p className="text-sm text-ink/60">{new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p><h1 className="text-3xl font-bold">Hi {name} 👋</h1></div>
      <div className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 rounded-3xl bg-gradient-to-br from-leaf to-[#0B2E7A] text-white p-6">
          <div className="text-sm text-white/70">Forecast for this month</div>
          <div className="font-display text-4xl font-bold mt-1">{forecast.enough ? <CountUp v={forecast.projected} /> : 'Gathering data…'}</div>
          <div className="text-sm text-white/70 mt-1">{forecast.enough ? (forecast.overBy ? `${inr(forecast.overBy)} over your budget` : 'Within your budget') : 'Shown from day 4 of the month'}</div>
          <div className="flex gap-8 mt-6">{mini('Expenses', current.expense)}{mini('Income', current.income)}{mini('Saved', current.income - current.expense)}</div>
        </div>
        <div className="lg:col-span-2 rounded-3xl bg-gain-soft p-6">
          <div className="text-sm text-ink/60">Left to spend</div>
          {total ? <>
            <div className="mt-1"><span className="font-display text-3xl font-bold">{inr(Math.max(0, total - current.expense))}</span><span className="text-sm text-ink/60"> of {inr(total)}</span></div>
            <div className="h-3 rounded-full bg-surface mt-4 overflow-hidden"><div className="fill h-full rounded-full" style={{ width: pct + '%', background: pct >= 100 ? '#e5484d' : pct >= 80 ? '#f5a524' : '#1f9d6b' }} /></div>
            <p className="text-xs text-ink/60 mt-2">{pct}% of your total budget used</p>
          </> : <p className="text-sm mt-2">Set category budgets to see how much you have left.</p>}
        </div>
      </div>
      <Insights />
      <ExplainPanel />
      <div className="grid lg:grid-cols-5 gap-4">
        <div className={`${card} lg:col-span-3`}>
          <h3 className="font-semibold mb-3">Income vs expense</h3>
          <Line data={{ labels: trend.map((t) => t.month), datasets: [
            { label: 'Income', data: trend.map((t) => t.income), borderColor: '#1f9d6b', backgroundColor: '#1f9d6b22', fill: true, tension: 0.35 },
            { label: 'Expense', data: trend.map((t) => t.expense), borderColor: '#1363DF', tension: 0.35 }] }} options={{ plugins: { legend: { position: 'bottom' } } }} />
        </div>
        <div className={`${card} lg:col-span-2`}>
          <h3 className="font-semibold mb-3">Where it went</h3>
          {categories.length ? <Doughnut data={{ labels: categories.map((c) => c.category), datasets: [{ data: categories.map((c) => c.spent), backgroundColor: categories.map((c) => c.color) }] }} options={{ plugins: { legend: { position: 'bottom' } } }} /> : <p className="text-sm text-ink/60">Add an expense to see your breakdown.</p>}
        </div>
      </div>
      <div className={card}>
        <h3 className="font-semibold mb-3">Recent</h3>
        {recent.length === 0 && <Empty title="No transactions yet" text="Add your first one under Transactions." />}
        {recent.map((t) => <Row key={t.id} t={t} />)}
      </div>
    </div>
  );
}

function Row({ t, onDelete }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-ink/5 last:border-0">
      <div className="size-10 rounded-xl grid place-items-center text-lg" style={{ background: t.category.color + '22' }}>{t.category.icon}</div>
      <div className="flex-1 min-w-0"><div className="font-medium truncate">{t.description}</div><div className="text-xs text-ink/50">{t.category.name} · {t.date.slice(0, 10)}{t.shared && ' · 👥 shared'}</div></div>
      <div className={`font-semibold ${t.type === 'income' ? 'text-gain' : ''}`}>{t.type === 'income' ? '+' : '−'}{inr(t.amount)}</div>
      {onDelete && <button aria-label="Delete" className="text-ink/40 hover:text-rose px-2" onClick={() => onDelete(t.id)}>✕</button>}
    </div>
  );
}

function Transactions() {
  const [cats, setCats] = useState([]);
  const [data, setData] = useState({ items: [], pages: 1 });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [f, setF] = useState({ type: 'expense', amount: '', description: '', date: new Date().toISOString().slice(0, 10), categoryId: '', shared: false });
  const [hint, setHint] = useState('');
  const [err, setErr] = useState('');
  const load = () => api(`/transactions?page=${page}&q=${encodeURIComponent(q)}`).then(setData);
  useEffect(() => { api('/categories').then(setCats); }, []);
  useEffect(() => { load(); }, [page, q]);
  const suggest = async () => {
    if (f.description.length < 3 || f.type === 'income') return;
    const s = await api('/transactions/suggest?q=' + encodeURIComponent(f.description));
    setF((p) => ({ ...p, categoryId: s.categoryId })); setHint(`Suggested by ${s.source}`);
  };
  const add = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await api('/transactions', { method: 'POST', body: { ...f, amount: +f.amount, categoryId: f.categoryId ? +f.categoryId : (cats.find((c) => c.name === 'Other')?.id) } });
      setF({ ...f, amount: '', description: '' }); setHint(''); load();
    } catch (e) { setErr(e.message); }
  };
  return (
    <div className="space-y-6">
      <PageHead title="Transactions" sub="Every rupee in and out" />
      <QuickAdd cats={cats} onSaved={load} />
      <form onSubmit={add} className={`${card} grid sm:grid-cols-6 gap-3`}>
        <select className={input} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="expense">Expense</option><option value="income">Income</option></select>
        <input className={`${input} sm:col-span-2`} placeholder="e.g. Swiggy dinner" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} onBlur={suggest} required />
        <input className={input} type="number" min="1" step="0.01" placeholder="Amount" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />
        <select className={input} value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>
          <option value="">Auto category</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
        <input className={input} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        <div className="sm:col-span-6 flex flex-wrap items-center gap-4"><button className={btn}>Add transaction</button><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.shared} onChange={(e) => setF({ ...f, shared: e.target.checked })} />Share with household</label>{hint && <span className="text-sm text-leaf">{hint}. Pick another category to change it.</span>}{err && <span className="text-sm text-rose">{err}</span>}</div>
      </form>
      <div className={card}>
        <input className={`${input} mb-3`} placeholder="Search transactions" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        {data.items.length === 0 && <Empty title="No transactions yet" text="Add your first one above." />}
        {data.items.map((t) => <Row key={t.id} t={t} onDelete={async (id) => { await api('/transactions/' + id, { method: 'DELETE' }); load(); }} />)}
        <div className="flex justify-between items-center mt-4 text-sm">
          <button className="text-leaf disabled:opacity-30" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {data.pages || 1}</span>
          <button className="text-leaf disabled:opacity-30" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>
    </div>
  );
}

function Budgets() {
  const [cats, setCats] = useState([]);
  const [rows, setRows] = useState([]);
  const [sel, setSel] = useState('');
  const [amt, setAmt] = useState('');
  const load = () => api('/budgets').then(setRows);
  useEffect(() => { api('/categories').then(setCats); load(); }, []);
  const toggle = async (id, essential) => { await api('/categories/' + id, { method: 'PATCH', body: { essential } }); load(); };
  const save = async (e) => { e.preventDefault(); await api('/budgets', { method: 'PUT', body: { categoryId: +sel, amount: +amt } }); setAmt(''); load(); };
  return (
    <div className="space-y-6">
      <PageHead title="Budgets" sub="Set limits, stay ahead" />
      <form onSubmit={save} className={`${card} flex flex-wrap gap-3`}>
        <select className={`${input} sm:w-56`} value={sel} onChange={(e) => setSel(e.target.value)} required><option value="">Choose category</option>{cats.filter((c) => c.type === 'expense').map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select>
        <input className={`${input} sm:w-40`} type="number" min="1" placeholder="Monthly limit" value={amt} onChange={(e) => setAmt(e.target.value)} required />
        <button className={btn}>Save budget</button>
      </form>
      {rows.length === 0 && <Empty title="No budgets yet" text="Set a monthly limit for a category above." />}
      <div className="grid sm:grid-cols-2 gap-4">
        {rows.map((b) => (
          <div key={b.categoryId} className={card}>
            <div className="flex justify-between"><b>{b.icon} {b.category}{b.essential && <span title="Protected: advice will never suggest cutting this"> 🛡</span>}</b><span className="text-sm">{inr(b.spent)} / {inr(b.budget)}</span></div>
            <div className="h-2.5 rounded-full bg-ink/10 mt-3 overflow-hidden"><div className="fill h-full rounded-full" style={{ width: Math.min(b.pct, 100) + '%', background: b.pct >= 100 ? '#d64550' : b.pct >= 80 ? '#FFB020' : '#1363DF' }} /></div>
            <label className="flex items-center gap-2 text-xs mt-2 text-ink/60 cursor-pointer"><input type="checkbox" checked={!!b.essential} onChange={(e) => toggle(b.categoryId, e.target.checked)} /> Essential (never suggest cutting)</label>
            <p className="text-xs mt-2 text-ink/60">{b.pct >= 100 ? 'Over budget' : b.pct >= 80 ? 'Close to the limit' : `${100 - b.pct}% left`}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Assistant() {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef();
  const [ai, setAi] = useState(null);
  useEffect(() => { api('/chat').then(setMsgs); api('/ai/status').then(setAi).catch(() => setAi({ ok: false, error: 'Cannot reach the server' })); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);
  const send = async (m) => {
    if (!m.trim() || busy) return;
    setMsgs((p) => [...p, { role: 'user', content: m }]); setText(''); setBusy(true);
    try { const r = await api('/chat', { method: 'POST', body: { message: m } }); setMsgs((p) => [...p, { role: 'assistant', content: r.reply, verification: r.verification }]); }
    catch (e) { setMsgs((p) => [...p, { role: 'assistant', content: e.message }]); }
    setBusy(false);
  };
  const ideas = ['Am I overspending this month?', 'How much can I spend per day for the rest of the month?', 'Which category should I cut first?', 'Compare this month with last month so far'];
  return (
    <div className="flex flex-col h-[calc(100vh-5rem)]">
      <PageHead title="Assistant" sub="Reads your latest data on every question" />
      {ai && <div className={`rounded-xl px-4 py-2 text-sm ${ai.ok ? "bg-gain-soft text-gain" : "bg-rose/10 text-rose"}`}>{ai.ok ? `✓ AI connected (${ai.model})` : `AI problem: ${ai.error}. Answers will use your data without AI wording.`}</div>}
      <div className={`${card} flex-1 overflow-y-auto space-y-3`}>
        {msgs.length === 0 && <div className="space-y-2"><p className="text-sm text-ink/60">Ask about your spending. Try one:</p>{ideas.map((i) => <button key={i} onClick={() => send(i)} className="block text-left text-sm rounded-xl bg-leaf-soft px-3.5 py-2">{i}</button>)}</div>}
        {msgs.map((m, i) => <div key={i} className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${m.role === 'user' ? 'ml-auto bg-leaf text-white' : 'bg-paper'}`}>{m.content}{m.role === 'assistant' && <div><VerifiedBadge v={m.verification} /></div>}</div>)}
        {busy && <div className="text-sm text-ink/50">Looking at your numbers…</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-3 mt-3">
        <input className={input} placeholder="Ask about your spending" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
        <button className={btn} disabled={busy}>Send</button>
      </form>
      <p className="text-xs text-ink/50 mt-2">Informational only, not financial advice. The assistant sees totals, not your full history.</p>
    </div>
  );
}

const Private = ({ children }) => (session.get() ? <Shell>{children}</Shell> : <Navigate to="/login" replace />);

const Home = () => (session.get() ? <Private><Dashboard /></Private> : <Landing />);

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Home />} />
      <Route path="/transactions" element={<Private><Transactions /></Private>} />
      <Route path="/budgets" element={<Private><Budgets /></Private>} />
      <Route path="/assistant" element={<Private><Assistant /></Private>} />
      <Route path="/planner" element={<Private><PlannerPage /></Private>} />
      <Route path="/anomalies" element={<Private><AnomaliesPage /></Private>} />
      <Route path="/review" element={<Private><ReviewPage /></Private>} />
      <Route path="/analytics" element={<Private><Analytics /></Private>} />
      <Route path="/goals" element={<Private><Goals /></Private>} />
      <Route path="/data" element={<Private><DataPage /></Private>} />
      <Route path="/reports" element={<Private><Reports /></Private>} />
      <Route path="/recurring" element={<Private><Recurring /></Private>} />
      <Route path="/calendar" element={<Private><CalendarPage /></Private>} />
      <Route path="/household" element={<Private><HouseholdPage /></Private>} />
      <Route path="/account" element={<Private><SettingsPage /></Private>} />
      <Route path="/profile" element={<Private><ProfilePage /></Private>} />
      <Route path="/settings" element={<Navigate to="/account" replace />} />
      <Route path="/forgot" element={<ForgotPassword />} />
      <Route path="/reset" element={<ResetPassword />} />
    </Routes>
  );
}

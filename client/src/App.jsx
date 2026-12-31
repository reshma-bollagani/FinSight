import { useEffect, useState, useRef } from 'react';
import { Routes, Route, Navigate, NavLink, Link, useLocation } from 'react-router-dom';
import Landing from './Landing.jsx';
import Login from './Login.jsx';
import { Logo, ThemeToggle, PageHead, Empty } from './ui.jsx';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Tooltip, Legend, Filler } from 'chart.js';
import { Line, Doughnut } from 'react-chartjs-2';
import { LayoutDashboard, Receipt, Target, BarChart3, MessageSquareText, Compass, TriangleAlert, ClipboardList, FileText, Trophy, CalendarDays, Users, Repeat, ArrowDownUp, ShieldCheck, Send, Sparkles, MoreHorizontal, X } from 'lucide-react';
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

// Sidebar structure: headings, then pages. Each page has a short subtitle and an optional badge.
export const NAV = [
  { group: 'Daily finance', items: [
    { to: '/', label: 'Overview', sub: 'Your month at a glance', Icon: LayoutDashboard, short: 'Home' },
    { to: '/transactions', label: 'Transactions', sub: 'Full ledger history', Icon: Receipt },
    { to: '/budgets', label: 'Budgets', sub: 'Spending limits', Icon: Target },
    { to: '/recurring', label: 'Recurring', sub: 'Subscriptions and bills', Icon: Repeat },
  ] },
  { group: 'AI intelligence', items: [
    { to: '/assistant', label: 'Ask FinSight', sub: 'Copilot chat', Icon: MessageSquareText, badge: 'AI', short: 'Ask' },
    { to: '/anomalies', label: 'Unusual spending', sub: 'Anomaly detection', Icon: TriangleAlert, badge: 'Scan' },
    { to: '/planner', label: 'Planner', sub: 'Can I afford it? Cash forecast', Icon: Compass },
  ] },
  { group: 'Planning', items: [
    { to: '/goals', label: 'Goals', sub: 'Savings milestones', Icon: Trophy },
    { to: '/review', label: 'Monthly review', sub: 'Period summary', Icon: ClipboardList },
    { to: '/calendar', label: 'Calendar', sub: 'Day-by-day spending', Icon: CalendarDays },
  ] },
  { group: 'Insights and data', items: [
    { to: '/analytics', label: 'Analytics', sub: 'Patterns in your spending', Icon: BarChart3 },
    { to: '/reports', label: 'Reports', sub: 'Printable PDF summaries', Icon: FileText },
    { to: '/household', label: 'Household', sub: 'Shared budgets', Icon: Users },
    { to: '/data', label: 'Import and export', sub: 'CSV in, CSV out', Icon: ArrowDownUp },
  ] },
];
const PHONE_TABS = ['/', '/transactions', '/budgets', '/assistant'];

function NavItem({ it, onNavigate }) {
  const { Icon } = it;
  return (
    <NavLink to={it.to} end={it.to === '/'} onClick={onNavigate} className={({ isActive }) => `group flex items-center gap-3 rounded-2xl px-2.5 py-2 transition ${isActive ? 'bg-leaf text-white shadow-md shadow-leaf/25' : 'text-ink hover:bg-ink/5'}`}>
      {({ isActive }) => (<>
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${isActive ? 'bg-white/20' : 'bg-leaf-soft text-leaf'}`}><Icon size={18} strokeWidth={2} aria-hidden="true" /></span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-semibold">{it.label}</span>
          <span className={`block truncate text-xs ${isActive ? 'text-white/75' : 'text-ink/50'}`}>{it.sub}</span>
        </span>
        {it.badge && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-leaf-soft text-leaf'}`}>{it.badge}</span>}
      </>)}
    </NavLink>
  );
}

function NavGroups({ onNavigate }) {
  return NAV.map((g) => (
    <div key={g.group} className="mb-3">
      <div className="px-3 pb-1.5 pt-2 text-[11px] font-bold uppercase tracking-[.14em] text-ink/45">{g.group}</div>
      <div className="space-y-1">{g.items.map((it) => <NavItem key={it.to} it={it} onNavigate={onNavigate} />)}</div>
    </div>
  ));
}

function Shell({ children }) {
  const loc = useLocation();
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); }, [loc.pathname]);
  const flat = NAV.flatMap((g) => g.items);
  const tabs = PHONE_TABS.map((to) => flat.find((i) => i.to === to));
  const tab = ({ isActive }) => `flex flex-col items-center gap-0.5 px-2 text-[11px] ${isActive ? 'text-leaf font-semibold' : 'text-ink/60'}`;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden lg:flex flex-col w-72 shrink-0 p-4 sticky top-0 h-screen overflow-y-auto bg-surface border-r border-ink/10" aria-label="Main navigation">
        <div className="mb-3 flex items-center justify-between px-2"><Link to="/"><Logo /></Link><ThemeToggle /></div>
        <NavGroups />
      </aside>
      <main className="flex-1 min-w-0 p-5 pb-24 lg:p-10 max-w-6xl w-full"><div className="mb-5 flex items-center justify-between gap-3"><div className="lg:hidden"><Logo size={30} /></div><div className="flex items-center gap-3 ml-auto"><div className="lg:hidden"><ThemeToggle /></div><AccountMenu compact={false} className="w-auto min-w-[10rem] max-w-[14rem]" /></div></div><div key={loc.pathname} className="page-in">{children}</div></main>
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-10 bg-surface border-t border-ink/10 flex justify-around py-2" aria-label="Quick navigation">
        {tabs.map((it) => <NavLink key={it.to} to={it.to} end={it.to === '/'} className={tab}><it.Icon size={20} aria-hidden="true" />{it.short || it.label}</NavLink>)}
        <button type="button" onClick={() => setMore(true)} className="flex flex-col items-center gap-0.5 px-2 text-[11px] text-ink/60"><MoreHorizontal size={20} aria-hidden="true" />More</button>
      </nav>
      {more && (
        <div className="lg:hidden fixed inset-0 z-20 flex items-end bg-black/50" onClick={() => setMore(false)}>
          <div role="dialog" aria-label="All pages" className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl bg-surface p-4 pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="mb-1 flex items-center justify-between px-2"><span className="font-semibold">All pages</span><button type="button" aria-label="Close" onClick={() => setMore(false)} className="grid size-9 place-items-center rounded-xl hover:bg-ink/5"><X size={18} /></button></div>
            <NavGroups onNavigate={() => setMore(false)} />
          </div>
        </div>
      )}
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

const SUGGESTED = ['Am I overspending this month?', 'How much can I spend per day for the rest of the month?', 'Can I afford to buy a ₹15,000 laptop?', 'Why did my spending change this month?', 'Which category should I cut first?', 'What are my subscriptions?'];
const clock = (v) => new Date(v || Date.now()).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function Copilot({ time, children }) {
  return (
    <div className="w-fit max-w-[85%]">
      <div className="mb-1 flex items-center gap-2 text-xs text-ink/55"><span className="grid size-6 place-items-center rounded-full bg-leaf-soft text-leaf"><Sparkles size={13} aria-hidden="true" /></span><span className="font-semibold text-ink/80">FinSight Copilot</span><span>{time}</span></div>
      {children}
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
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [msgs, busy]);
  const send = async (m) => {
    if (!m.trim() || busy) return;
    setMsgs((p) => [...p, { role: 'user', content: m, createdAt: new Date().toISOString() }]); setText(''); setBusy(true);
    try { const r = await api('/chat', { method: 'POST', body: { message: m } }); setMsgs((p) => [...p, { role: 'assistant', content: r.reply, verification: r.verification, createdAt: new Date().toISOString() }]); }
    catch (e) { setMsgs((p) => [...p, { role: 'assistant', content: e.message, createdAt: new Date().toISOString() }]); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className={`${card} !p-0`}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf"><MessageSquareText size={22} aria-hidden="true" /></span>
            <div>
              <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold tracking-tight">Ask FinSight</h1><span className="inline-flex items-center gap-1.5 rounded-full bg-gain-soft px-2.5 py-0.5 text-xs font-semibold text-gain"><span className="size-1.5 rounded-full bg-gain" aria-hidden="true" />Verified numbers</span></div>
              <p className="mt-0.5 text-sm text-ink/60">Numbers are calculated by FinSight from your data, then explained in plain words.</p>
              {ai && <p className={`mt-0.5 text-xs ${ai.ok ? 'text-gain' : 'text-rose'}`}>{ai.ok ? `✓ AI connected (${ai.model})` : `AI problem: ${ai.error}. Answers will use your data without AI wording.`}</p>}
            </div>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-sm text-ink/65"><ShieldCheck size={16} className="text-leaf" aria-hidden="true" />Claim verifier: <b className="text-ink/80">±1%</b></span>
        </div>
        <div className="border-t border-line p-5">
          <div className="mb-2.5 text-[11px] font-bold uppercase tracking-[.14em] text-ink/45">Suggested questions</div>
          <div className="flex flex-wrap gap-2">{SUGGESTED.map((q) => <button key={q} type="button" disabled={busy} onClick={() => send(q)} className="rounded-full border border-line px-3.5 py-1.5 text-left text-sm transition hover:border-leaf hover:bg-leaf-soft disabled:opacity-50">{q} <span aria-hidden="true" className="text-ink/40">→</span></button>)}</div>
        </div>
      </div>
      <div className={`${card} min-h-[20rem] max-h-[62vh] space-y-5 overflow-y-auto`} aria-live="polite">
        {msgs.length === 0 && (
          <Copilot time={clock()}>
            <div className="rounded-2xl rounded-tl-md border border-line bg-paper px-4 py-3 text-sm leading-relaxed">
              Hello! I am <b>FinSight</b>, your finance copilot. Every total, forecast and budget figure I give you is calculated by FinSight from your own transactions, and each number in my answers is checked against your data before it reaches your screen.
              <p className="mt-2">Ask about your category spending, check whether you can afford a purchase, or find out what changed in your month.</p>
            </div>
          </Copilot>
        )}
        {msgs.map((m, i) => m.role === 'user'
          ? <div key={i} className="ml-auto w-fit max-w-[80%]"><div className="whitespace-pre-wrap rounded-2xl rounded-tr-md bg-leaf px-4 py-2.5 text-sm text-white">{m.content}</div><div className="mt-1 text-right text-xs text-ink/45">{clock(m.createdAt)}</div></div>
          : <Copilot key={i} time={clock(m.createdAt)}><div className="whitespace-pre-wrap rounded-2xl rounded-tl-md border border-line bg-paper px-4 py-3 text-sm leading-relaxed">{m.content}<div><VerifiedBadge v={m.verification} /></div></div></Copilot>)}
        {busy && <Copilot time={clock()}><div className="rounded-2xl rounded-tl-md border border-line bg-paper px-4 py-3 text-sm text-ink/55">Looking at your numbers…</div></Copilot>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-3">
        <input className={input} placeholder="Ask about your spending" aria-label="Ask about your spending" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
        <button className={`${btn} inline-flex items-center gap-2`} disabled={busy}><Send size={16} aria-hidden="true" />Send</button>
      </form>
      <p className="text-xs text-ink/50">Informational only, not financial advice. The assistant sees your totals, not your full history.</p>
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

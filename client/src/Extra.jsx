import { useEffect, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { api, inr } from './api.js';
import { PageHead, Empty } from './ui.jsx';
import { VerifiedBadge } from './Planner.jsx';

const card = 'card-anim rounded-2xl bg-surface border border-line shadow-[0_4px_24px_-8px_rgba(19,99,223,0.18)] p-5';
const input = 'w-full rounded-xl border border-ink/15 bg-surface px-3.5 py-2.5 text-sm focus:border-leaf focus:ring-4 focus:ring-leaf/15 outline-none transition';
const btn = 'rounded-xl bg-gradient-to-r from-leaf to-[#12B5E5] text-white px-4 py-2.5 text-sm font-semibold shadow-md shadow-leaf/30 hover:brightness-110 active:scale-95 transition disabled:opacity-50';
const legend = { plugins: { legend: { position: 'bottom' } } };

export function Analytics() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/analytics').then(setD); }, []);
  if (!d) return <p className="text-ink/60">Crunching your numbers…</p>;
  return (
    <div className="space-y-6">
      <PageHead title="Analytics" sub="Patterns in your spending" />
      <div className="grid sm:grid-cols-3 gap-4">
        <div className={card}><div className="text-sm text-ink/60">Savings rate this month</div><div className="font-display text-3xl font-bold mt-1">{d.savingsRate === null ? 'No income yet' : d.savingsRate + '%'}</div></div>
        <div className={card}><div className="text-sm text-ink/60">Income</div><div className="font-display text-3xl font-bold mt-1 text-gain">{inr(d.income)}</div></div>
        <div className={card}><div className="text-sm text-ink/60">Expenses</div><div className="font-display text-3xl font-bold mt-1">{inr(d.expense)}</div></div>
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <div className={card}><h3 className="font-semibold mb-3">This month vs last month</h3>
          <Bar data={{ labels: d.mom.map((m) => m.category), datasets: [{ label: 'Last month', data: d.mom.map((m) => m.previous), backgroundColor: '#D5E2F5' }, { label: 'This month', data: d.mom.map((m) => m.current), backgroundColor: '#1363DF' }] }} options={legend} /></div>
        <div className={card}><h3 className="font-semibold mb-3">Spending by weekday (last 90 days)</h3>
          <Bar data={{ labels: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], datasets: [{ data: d.weekday, backgroundColor: '#FFB020' }] }} options={{ plugins: { legend: { display: false } } }} /></div>
      </div>
      <div className={card}><h3 className="font-semibold mb-3">Category trends, last 6 months</h3>
        {d.trends.length ? <Line data={{ labels: d.months, datasets: d.trends.map((t) => ({ label: t.category, data: t.values, borderColor: t.color, backgroundColor: t.color, tension: 0.3 })) }} options={legend} /> : <p className="text-sm text-ink/60">Add expenses to see trends.</p>}</div>
    </div>
  );
}

function GoalCard({ g, reload }) {
  const [amt, setAmt] = useState('');
  return (
    <div className={card}>
      <div className="flex justify-between items-start"><b className="text-lg">{g.name}</b><button aria-label="Delete goal" className="text-ink/40 hover:text-rose" onClick={async () => { await api('/goals/' + g.id, { method: 'DELETE' }); reload(); }}>✕</button></div>
      <div className="text-sm text-ink/60 mt-1">{inr(g.saved)} of {inr(g.target)} · due {g.deadline.slice(0, 10)}</div>
      <div className="h-2.5 rounded-full bg-ink/10 mt-3 overflow-hidden"><div className="fill h-full rounded-full bg-leaf" style={{ width: g.pct + '%' }} /></div>
      <p className="text-sm mt-3">{g.remaining === 0 ? 'Goal reached 🎉' : g.overdue ? `Deadline passed. ${inr(g.remaining)} still to go.` : `Save ${inr(g.requiredMonthly)} a month for ${g.monthsLeft} more month${g.monthsLeft > 1 ? 's' : ''}.`}</p>
      <form className="flex gap-2 mt-3" onSubmit={async (e) => { e.preventDefault(); await api(`/goals/${g.id}/add`, { method: 'POST', body: { amount: +amt } }); setAmt(''); reload(); }}>
        <input className={input} type="number" min="1" placeholder="Add savings" value={amt} onChange={(e) => setAmt(e.target.value)} required /><button className={btn}>Add</button>
      </form>
    </div>
  );
}

export function Goals() {
  const [goals, setGoals] = useState([]);
  const [f, setF] = useState({ name: '', target: '', deadline: '' });
  const [err, setErr] = useState('');
  const load = () => api('/goals').then(setGoals);
  useEffect(() => { load(); }, []);
  const add = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/goals', { method: 'POST', body: { ...f, target: +f.target } }); setF({ name: '', target: '', deadline: '' }); load(); } catch (e) { setErr(e.message); }
  };
  return (
    <div className="space-y-6">
      <PageHead title="Savings goals" sub="Save towards what matters" />
      <form onSubmit={add} className={`${card} grid sm:grid-cols-4 gap-3`}>
        <input className={input} placeholder="Goal, e.g. New laptop" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <input className={input} type="number" min="1" placeholder="Target amount" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} required />
        <input className={input} type="date" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} required />
        <button className={btn}>Create goal</button>
        {err && <p className="text-sm text-rose sm:col-span-4">{err}</p>}
      </form>
      {goals.length === 0 && <Empty title="No goals yet" text="Set a target and a deadline to see what to save each month." />}
      <div className="grid sm:grid-cols-2 gap-4">{goals.map((g) => <GoalCard key={g.id} g={g} reload={load} />)}</div>
    </div>
  );
}

// ---- CSV helpers ----
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}
const toISO = (s) => {
  const m = s.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/); // bank style DD/MM/YYYY
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s); return isNaN(d) ? null : d.toISOString().slice(0, 10);
};
const num = (s) => parseFloat(String(s || '').replace(/[₹,\s]/g, '')) || 0;

export function DataPage() {
  const [table, setTable] = useState(null);
  const [map, setMap] = useState({ date: 0, desc: 1, amount: 2, credit: 3 });
  const [mode, setMode] = useState('sign');
  const [result, setResult] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const build = () => table.slice(1).map((r) => {
    const date = toISO(r[map.date] || ''), description = (r[map.desc] || '').trim();
    let a = num(r[map.amount]), type = 'expense';
    if (mode === 'split') { const cr = num(r[map.credit]); if (cr > 0) { a = cr; type = 'income'; } else a = Math.abs(a); }
    else if (mode === 'sign') { if (a > 0) type = 'income'; a = Math.abs(a); }
    else a = Math.abs(a);
    return date && description && a > 0 ? { date, description, amount: a, type } : null;
  }).filter(Boolean);
  const rows = table ? build() : [];
  const cols = table ? table[0].map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>) : null;
  const sel = (k, label) => <label className="text-sm">{label}<select className={`${input} mt-1`} value={map[k]} onChange={(e) => setMap({ ...map, [k]: +e.target.value })}>{cols}</select></label>;
  const doImport = async () => {
    try { const r = await api('/import', { method: 'POST', body: { rows } }); setResult(`Imported ${r.imported} transactions. Skipped ${r.duplicates} duplicates.`); setTable(null); }
    catch (e) { setResult(e.message); }
  };
  const download = async () => {
    const csv = await api('/export?month=' + month, { text: true });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `finsight-${month}.csv`; a.click();
  };
  return (
    <div className="space-y-6">
      <PageHead title="Import & export" sub="Bring your bank data in, take your reports out" />
      <div className={card}>
        <h3 className="font-semibold mb-1">Import a bank statement</h3>
        <p className="text-sm text-ink/60 mb-3">Upload a CSV, match the columns, and check the preview. Rows you already imported are skipped.</p>
        <input type="file" accept=".csv" onChange={async (e) => { const f = e.target.files[0]; if (f) { setTable(parseCSV(await f.text())); setResult(''); } }} />
        {table && (
          <div className="mt-4 space-y-4">
            <div className="grid sm:grid-cols-5 gap-3">
              {sel('date', 'Date')}{sel('desc', 'Description')}{sel('amount', mode === 'split' ? 'Debit' : 'Amount')}{mode === 'split' && sel('credit', 'Credit')}
              <label className="text-sm">Amounts are<select className={`${input} mt-1`} value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="sign">Negative = expense</option><option value="split">Debit / Credit columns</option><option value="expense">All expenses</option></select></label>
            </div>
            <div className="overflow-x-auto text-sm"><table className="w-full"><thead><tr className="text-left text-ink/50"><th>Date</th><th>Description</th><th>Type</th><th className="text-right">Amount</th></tr></thead>
              <tbody>{rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t border-ink/5"><td>{r.date}</td><td>{r.description}</td><td>{r.type}</td><td className="text-right">{inr(r.amount)}</td></tr>)}</tbody></table></div>
            {rows.length === 0 && <p className="text-sm text-rose">No valid rows found. Check the column mapping.</p>}
            <button className={btn} disabled={!rows.length} onClick={doImport}>Import {rows.length} transactions</button>
          </div>
        )}
        {result && <p className="text-sm text-leaf mt-3" role="status">{result}</p>}
      </div>
      <div className={`${card} flex flex-wrap items-end gap-3`}>
        <div><h3 className="font-semibold mb-1">Export a month</h3><input className={input} type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
        <button className={btn} onClick={download}>Download CSV</button>
      </div>
    </div>
  );
}

export function Recurring() {
  const [cats, setCats] = useState([]);
  const [rules, setRules] = useState([]);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ type: 'expense', description: '', amount: '', categoryId: '', frequency: 'monthly', nextRun: new Date().toISOString().slice(0, 10) });
  const [found, setFound] = useState([]);
  const detect = () => api('/recurring/detect').then(setFound).catch(() => setFound([]));
  const load = () => api('/recurring').then(setRules);
  useEffect(() => { api('/categories').then(setCats); load(); detect(); }, []);
  const track = async (x) => {
    setErr('');
    try { await api('/recurring', { method: 'POST', body: { type: x.type, description: x.description, amount: x.amount, categoryId: x.categoryId, frequency: x.frequency, nextRun: x.nextRun } }); load(); detect(); }
    catch (e) { setErr(e.message); }
  };
  const add = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/recurring', { method: 'POST', body: { ...f, amount: +f.amount, categoryId: +f.categoryId } }); setF({ ...f, description: '', amount: '' }); load(); }
    catch (e) { setErr(e.message); }
  };
  return (
    <div className="space-y-6">
      <PageHead title="Recurring" sub="Bills and income on autopilot" />
      {found.length > 0 && (
        <div className={card}>
          <h3 className="font-semibold">🔎 Found in your history</h3>
          <p className="text-sm text-ink/60">These repeat on a regular pattern but are not tracked yet.</p>
          <div className="mt-3 divide-y divide-line">{found.slice(0, 8).map((x) => (
            <div key={x.description + x.frequency} className="flex flex-wrap items-center gap-3 py-2.5">
              <div className="flex-1 min-w-0"><div className="font-medium truncate">{x.description}</div><div className="text-xs text-ink/50">{x.type === 'income' ? '+' : ''}{inr(x.amount)} {x.frequency} · seen {x.occurrences} times · next {String(x.nextRun).slice(0, 10)} · {Math.round(x.confidence * 100)}% sure</div></div>
              <button type="button" className="rounded-xl border border-line px-3 py-1.5 text-xs font-medium hover:bg-leaf-soft" onClick={() => track(x)}>Track this</button>
            </div>))}</div>
        </div>
      )}
      <form onSubmit={add} className={`${card} grid sm:grid-cols-6 gap-3`}>
        <select className={input} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="expense">Expense</option><option value="income">Income</option></select>
        <input className={`${input} sm:col-span-2`} placeholder="e.g. Netflix" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required />
        <input className={input} type="number" min="1" placeholder="Amount" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />
        <select className={input} value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} required><option value="">Category</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select>
        <select className={input} value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value })}><option value="monthly">Monthly</option><option value="weekly">Weekly</option></select>
        <label className="text-sm sm:col-span-3">First date<input className={`${input} mt-1`} type="date" value={f.nextRun} onChange={(e) => setF({ ...f, nextRun: e.target.value })} /></label>
        <div className="sm:col-span-3 flex items-end gap-4"><button className={btn}>Add recurring</button>{err && <span className="text-sm text-rose">{err}</span>}</div>
      </form>
      <div className={card}>
        {rules.length === 0 && <Empty title="Nothing scheduled" text="Add rent or a subscription above." />}
        {rules.map((r) => {
          const c = cats.find((x) => x.id === r.categoryId);
          return (
            <div key={r.id} className={`flex items-center gap-3 py-2.5 border-b border-ink/5 last:border-0 ${r.active ? '' : 'opacity-50'}`}>
              <div className="size-10 rounded-xl grid place-items-center text-lg bg-leaf-soft">{c?.icon || '🔁'}</div>
              <div className="flex-1 min-w-0"><div className="font-medium truncate">{r.description}{!r.active && ' (paused)'}</div><div className="text-xs text-ink/50">{r.frequency} · next {r.nextRun.slice(0, 10)}</div></div>
              <div className={`font-semibold ${r.type === 'income' ? 'text-gain' : ''}`}>{r.type === 'income' ? '+' : '−'}{inr(r.amount)}</div>
              <button className="text-sm text-leaf px-2" onClick={async () => { await api(`/recurring/${r.id}/toggle`, { method: 'PATCH' }); load(); }}>{r.active ? 'Pause' : 'Resume'}</button>
              <button aria-label="Delete" className="text-ink/40 hover:text-rose px-2" onClick={async () => { await api('/recurring/' + r.id, { method: 'DELETE' }); load(); }}>✕</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const tone = { danger: 'border-rose/40 bg-rose/5', warn: 'border-coin/50 bg-coin/10', good: 'border-gain/30 bg-gain-soft', tip: 'border-ink/10 bg-surface' };
const icon = { danger: '🚨', warn: '⚠️', good: '✅', tip: '💡' };

export function Insights() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const load = (refresh) => {
    setBusy(true); setNote('');
    api('/insights' + (refresh ? '?refresh=1' : '')).then((r) => { setD(r); if (refresh) setNote('Checked again just now. ' + (r.insights?.length === 1 && r.insights[0].title === 'All clear' ? 'Nothing has changed, so the result is the same.' : 'Results are up to date.')); }).catch(() => { setD(null); if (refresh) setNote('Could not refresh. Please try again.'); }).finally(() => setBusy(false));
  };
  useEffect(() => { load(false); }, []);
  return (
    <div className="rounded-3xl bg-surface border border-ink/10 p-6">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold">✨ AI insights</h3>
        <button className="text-sm text-leaf disabled:opacity-50" disabled={busy} onClick={() => load(true)}>{busy ? 'Analysing…' : 'Refresh'}</button>
      </div>
      {note && <p className="mb-2 text-xs text-ink/60" role="status">{note}{d?.generatedAt && ` (${new Date(d.generatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})`}</p>}
      {!d && <p className="text-sm text-ink/60">{busy ? 'Analysing your spending…' : 'Insights are unavailable right now.'}</p>}
      {d?.summary && <p className="text-sm leading-relaxed bg-leaf-soft rounded-2xl p-4 mb-3">{d.summary}<span className="block text-xs text-ink/50 mt-2">Written by Gemini from your totals. Not financial advice.</span><VerifiedBadge verified={d.verified} /></p>}
      <div className="grid sm:grid-cols-2 gap-3">
        {d?.insights.map((i, k) => <div key={k} className={`rounded-2xl border p-4 ${tone[i.severity] || tone.tip}`}><div className="font-semibold text-sm">{icon[i.severity]} {i.title}</div><p className="text-sm text-ink/70 mt-1">{i.body}</p></div>)}
      </div>
    </div>
  );
}

const periods = [['week', 'This week'], ['lastweek', 'Last week'], ['month', 'This month'], ['lastmonth', 'Last month'], ['quarter', 'Last 3 months'], ['year', 'This year'], ['custom', 'Custom']];

export function Reports() {
  const [period, setPeriod] = useState('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const qs = `period=${period}${period === 'custom' ? `&from=${from}&to=${to}` : ''}`;
  useEffect(() => {
    if (period === 'custom' && (!from || !to)) return;
    setD(null); setErr('');
    api(`/reports?${qs}&format=json`).then(setD).catch((e) => setErr(e.message));
  }, [qs]);
  const download = async () => {
    setBusy(true); setErr('');
    try {
      const blob = await api(`/reports?${qs}&format=pdf`, { blob: true });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `finsight-${period}-report.pdf`; a.click();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const max = d?.byCategory?.[0]?.spent || 1;
  return (
    <div className="space-y-6">
      <PageHead title="Reports" sub="Download a clean PDF of any period" />
      <div className="flex flex-wrap gap-2">{periods.map(([k, l]) => <button key={k} onClick={() => setPeriod(k)} className={`rounded-full border px-4 py-1.5 text-sm transition ${period === k ? 'border-leaf bg-leaf text-white' : 'border-line bg-surface hover:border-leaf'}`}>{l}</button>)}</div>
      {period === 'custom' && <div className="flex flex-wrap gap-3"><input className={input} style={{ maxWidth: 200 }} type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><input className={input} style={{ maxWidth: 200 }} type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>}
      {err && <p className="text-sm text-rose" role="alert">{err}</p>}
      {d && (
        <>
          <div className={card}>
            <p className="text-sm text-ink/60">{d.label}</p>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <div><div className="text-sm text-ink/60">Income</div><div className="font-display text-3xl font-bold text-gain">{inr(d.income)}</div></div>
              <div><div className="text-sm text-ink/60">Expenses</div><div className="font-display text-3xl font-bold">{inr(d.expense)}</div></div>
              <div><div className="text-sm text-ink/60">Net saved</div><div className={`font-display text-3xl font-bold ${d.net < 0 ? 'text-rose' : 'text-gain'}`}>{inr(d.net)}</div></div>
            </div>
            <p className="mt-3 text-sm text-ink/60">{d.count} transactions{d.rate !== null && ` · savings rate ${d.rate}%`}</p>
          </div>
          <div className={card}>
            <h3 className="mb-3 font-semibold">Spending by category</h3>
            {d.byCategory.length === 0 ? <Empty title="No expenses in this period" text="Pick another period or add some transactions." /> : d.byCategory.map((c) => (
              <div key={c.category} className="flex items-center gap-3 py-1.5 text-sm"><span className="w-28 truncate">{c.category}</span><div className="h-2.5 flex-1 rounded-full bg-leaf-soft"><div className="fill h-full rounded-full" style={{ width: (c.spent / max) * 100 + '%', background: c.color }} /></div><span className="w-24 text-right">{inr(c.spent)}</span></div>
            ))}
          </div>
          <button className={btn} disabled={busy} onClick={download}>{busy ? 'Preparing PDF…' : '📄 Download PDF report'}</button>
        </>
      )}
    </div>
  );
}

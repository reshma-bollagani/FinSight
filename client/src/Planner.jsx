import { useEffect, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { api, inr } from './api.js';
import { PageHead, Empty, HelpNote } from './ui.jsx';

const card = 'card-anim rounded-2xl bg-surface border border-line shadow-[0_4px_24px_-8px_rgba(19,99,223,0.18)] p-5';
const input = 'w-full rounded-xl border border-ink/15 bg-surface px-3.5 py-2.5 text-sm focus:border-leaf focus:ring-4 focus:ring-leaf/15 outline-none transition';
const btn = 'rounded-xl bg-gradient-to-r from-leaf to-[#12B5E5] text-white px-4 py-2.5 text-sm font-semibold shadow-md shadow-leaf/30 hover:brightness-110 active:scale-95 transition disabled:opacity-50';
const ghost = 'rounded-xl border border-line px-3 py-1.5 text-xs font-medium hover:bg-leaf-soft transition disabled:opacity-50';

// Shows whether every figure in an AI answer was matched against the user's own data.
// `v` is the server's verification result ({ok, checked, unsupported}); `verified` is the simple boolean form.
export function VerifiedBadge({ v, verified }) {
  if (v) {
    if (!v.checked) return null;
    return v.ok
      ? <span className="inline-block mt-1.5 text-[11px] rounded-full bg-gain-soft text-gain px-2 py-0.5">✓ {v.verifiedCount ?? v.checked} figures checked against your data</span>
      : <span className="inline-block mt-1.5 text-[11px] rounded-full bg-rose/10 text-rose px-2 py-0.5" title={(v.unsupported || []).map((u) => u.token).join(', ')}>⚠ {v.unsupported.length} figure{v.unsupported.length === 1 ? '' : 's'} could not be verified</span>;
  }
  return verified ? <span className="inline-block text-[11px] rounded-full bg-gain-soft text-gain px-2 py-0.5">✓ numbers verified against your data</span> : null;
}

const VERDICT = {
  safe: ['Yes, you can afford it', 'bg-gain-soft text-gain'],
  tight: ['Tight', 'bg-amber-100 text-amber-700'],
  not_affordable: ['Not right now', 'bg-rose/10 text-rose'],
};

function Affordability() {
  const [amount, setAmount] = useState('');
  const [balance, setBalance] = useState('');
  const [out, setOut] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { setOut(await api('/affordability', { method: 'POST', body: { amount: +amount, ...(balance ? { balance: +balance } : {}) } })); }
    catch (x) { setErr(x.message); setOut(null); } finally { setBusy(false); }
  };
  return (
    <div className={card}>
      <h3 className="font-semibold">Can I afford it?</h3>
      <p className="text-sm text-ink/60">Checks the price against your balance, bills due in the next 30 days and goal savings.</p>
      <form onSubmit={go} className="flex flex-wrap gap-3 mt-4">
        <input className={`${input} sm:w-44`} type="number" min="1" placeholder="Price (₹)" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        <input className={`${input} sm:w-56`} type="number" min="1" placeholder="Your balance (optional)" value={balance} onChange={(e) => setBalance(e.target.value)} />
        <button className={btn} disabled={busy}>{busy ? 'Checking…' : 'Check'}</button>
      </form>
      {err && <p className="text-sm text-rose mt-3">{err}</p>}
      {out && (
        <div className="mt-4 space-y-3">
          <div className={`rounded-xl px-4 py-3 text-sm ${VERDICT[out.verdict][1]}`}><b>{VERDICT[out.verdict][0]}.</b> {out.summary}</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            {[['Balance', out.balance], ['Bills due (30 days)', -out.obligations], ['Goal savings', -out.goalsReserved], ['Left after buying', out.after]].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-paper p-3"><div className="text-xs text-ink/60">{k}</div><div className="font-semibold">{inr(v)}</div></div>
            ))}
          </div>
          {out.monthsToRecover && <p className="text-sm text-ink/70">At your current monthly surplus it would take about {out.monthsToRecover} month{out.monthsToRecover > 1 ? 's' : ''} to rebuild the {inr(out.buffer)} buffer.</p>}
          <ul className="text-xs text-ink/55 list-disc pl-5 space-y-1">{out.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Cashflow() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [balance, setBalance] = useState('');
  const load = (b) => api('/forecast/cashflow' + (b ? `?balance=${b}` : '')).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err) return <div className={card}><p className="text-sm text-rose">{err}</p></div>;
  if (!d) return <div className={card}><p className="text-sm text-ink/60">Building your forecast…</p></div>;
  const labels = d.series.map((p) => p.date.slice(5));
  return (
    <div className={card}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h3 className="font-semibold">Cash-flow forecast</h3><p className="text-sm text-ink/60">Starting from {inr(d.startBalance)}{d.balanceEstimated ? ' (estimated)' : ''}. The shaded band is the likely range.</p></div>
        <form onSubmit={(e) => { e.preventDefault(); load(balance); }} className="flex gap-2">
          <input className={`${input} w-40`} type="number" placeholder="Actual balance" value={balance} onChange={(e) => setBalance(e.target.value)} />
          <button className={ghost}>Update</button>
        </form>
      </div>
      {d.lowData && <p className="text-xs rounded-lg bg-amber-100 text-amber-700 px-3 py-2 mt-3">Less than three weeks of history, so treat this as rough.</p>}
      <div className="grid grid-cols-3 gap-3 mt-4">
        {d.horizons.map((h) => (
          <div key={h.day} className="rounded-xl bg-paper p-3">
            <div className="text-xs text-ink/60">In {h.day} days</div>
            <div className={`font-display text-xl font-bold ${h.balance < 0 ? 'text-rose' : ''}`}>{inr(h.balance)}</div>
            <div className="text-[11px] text-ink/50">{inr(h.low)} to {inr(h.high)}</div>
          </div>
        ))}
      </div>
      {d.runwayDays !== null && <p className="text-sm rounded-xl bg-rose/10 text-rose px-4 py-2.5 mt-3">At this pace your balance could go below zero in about {d.runwayDays} days.</p>}
      <div className="mt-4 h-64">
        <Line data={{ labels, datasets: [
          { label: 'High', data: d.series.map((p) => p.high), borderColor: 'transparent', backgroundColor: 'rgba(19,99,223,.12)', fill: '+1', pointRadius: 0 },
          { label: 'Low', data: d.series.map((p) => p.low), borderColor: 'transparent', backgroundColor: 'transparent', pointRadius: 0 },
          { label: 'Expected balance', data: d.series.map((p) => p.balance), borderColor: '#1363DF', backgroundColor: '#1363DF', tension: 0.3, pointRadius: 2, fill: false },
        ] }} options={{ maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { filter: (i) => i.text !== 'Low' && i.text !== 'High' } } } }} />
      </div>
      <p className="text-xs text-ink/55 mt-3">Assumes about {inr(d.dailyVariableSpend)} a day of everyday spending and {inr(d.dailyTypicalIncome)} a day of typical income, plus your scheduled recurring payments.</p>
      <h4 className="font-semibold text-sm mt-4">Next 30 days of scheduled payments</h4>
      {d.upcoming.length === 0 ? <p className="text-sm text-ink/60 mt-1">No recurring payments are scheduled.</p> : (
        <ul className="mt-2 divide-y divide-line text-sm">{d.upcoming.map((u, i) => <li key={i} className="flex justify-between py-1.5"><span>{u.date} · {u.description}</span><span className={u.type === 'income' ? 'text-gain' : ''}>{u.type === 'income' ? '+' : '-'}{inr(u.amount)}</span></li>)}</ul>
      )}
    </div>
  );
}

export function PlannerPage() {
  return (
    <div className="space-y-6">
      <PageHead title="Planner" sub="Look ahead before you spend" />
      <Affordability />
      <Cashflow />
    </div>
  );
}

// ---------- Anomalies ----------
const TYPE = { large: 'Unusually large', duplicate: 'Possible duplicate', new_merchant: 'New big merchant', spike: 'Category spike' };
const STATUS_TABS = ['new', 'reviewed', 'confirmed', 'dismissed'];

export function AnomaliesPage() {
  const [tab, setTab] = useState('new');
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const load = (t = tab) => api('/anomalies?status=' + t).then(setD);
  useEffect(() => { load(tab); }, [tab]);
  const scan = async () => {
    setBusy(true); setMsg('');
    try { const r = await api('/anomalies/scan', { method: 'POST' }); setMsg(r.created ? `${r.created} new finding${r.created > 1 ? 's' : ''}.` : 'Nothing new found.'); await load(); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const set = async (id, status) => { await api('/anomalies/' + id, { method: 'PATCH', body: { status } }); load(); };
  return (
    <div className="space-y-6">
      <PageHead title="Unusual spending" sub="Large, duplicate and out-of-pattern charges" />
      <HelpNote id="unusual" title="What is “Unusual” and how does it work?">
        <p>FinSight scans your transactions for charges that look wrong: a <b>much larger than normal</b> amount for that category, a <b>possible duplicate</b> (same shop and amount close together), or a <b>new merchant</b> with a big charge.</p>
        <p>Press <b>Scan now</b> to check. For each finding choose <b>This was me</b> (it was fine), <b>Mark reviewed</b> or <b>Dismiss</b>; you can <b>Reopen</b> it later. It uses simple maths on your own history, no AI guessing. You need a few weeks of transactions before it has a pattern to compare against.</p>
      </HelpNote>
      <div className={`${card} flex flex-wrap items-center gap-3 justify-between`}>
        <div className="flex gap-2 flex-wrap">
          {STATUS_TABS.map((s) => <button key={s} onClick={() => setTab(s)} className={`rounded-full px-3.5 py-1.5 text-sm capitalize ${tab === s ? 'bg-leaf text-white' : 'bg-paper'}`}>{s}{d?.counts ? ` (${d.counts[s]})` : ''}</button>)}
        </div>
        <div className="flex items-center gap-3">{msg && <span className="text-sm text-ink/60">{msg}</span>}<button className={btn} onClick={scan} disabled={busy}>{busy ? 'Scanning…' : 'Scan now'}</button></div>
      </div>
      {!d ? <p className="text-ink/60">Loading…</p> : d.items.length === 0 ? <Empty title={`Nothing in "${tab}"`} text={tab === 'new' ? 'Nothing looks unusual right now. New transactions are checked automatically.' : 'Findings you mark this way will appear here.'} /> : (
        <div className="space-y-3">
          {d.items.map((a) => (
            <div key={a.id} className={card}>
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <span className={`text-[11px] rounded-full px-2 py-0.5 mr-2 ${a.severity === 'high' ? 'bg-rose/10 text-rose' : 'bg-amber-100 text-amber-700'}`}>{TYPE[a.type] || a.type}</span>
                  <b>{a.title}</b>
                  <p className="text-sm text-ink/65 mt-1">{a.detail}</p>
                  {a.transaction && <p className="text-xs text-ink/50 mt-1">{new Date(a.transaction.date).toISOString().slice(0, 10)} · {a.transaction.description} · {a.transaction.category?.name}</p>}
                </div>
                <div className="font-display text-lg font-bold">{inr(a.amount)}</div>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {a.status !== 'confirmed' && <button className={ghost} onClick={() => set(a.id, 'confirmed')}>This was me</button>}
                {a.status !== 'reviewed' && a.status !== 'confirmed' && <button className={ghost} onClick={() => set(a.id, 'reviewed')}>Mark reviewed</button>}
                {a.status !== 'dismissed' && <button className={ghost} onClick={() => set(a.id, 'dismissed')}>Dismiss</button>}
                {a.status !== 'new' && <button className={ghost} onClick={() => set(a.id, 'new')}>Reopen</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Monthly review ----------
const lastMonth = () => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 1, 1)).toISOString().slice(0, 7); };

export function ReviewPage() {
  const [month, setMonth] = useState(lastMonth());
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { setD(null); setErr(''); api('/review?month=' + month).then(setD).catch((e) => setErr(e.message)); }, [month]);
  return (
    <div className="space-y-6">
      <PageHead title="Monthly review" sub="What happened, what changed, what to do next" />
      <div className={card}><input type="month" className={`${input} sm:w-48`} value={month} max={new Date().toISOString().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
      {err && <p className="text-sm text-rose">{err}</p>}
      {!d && !err && <p className="text-ink/60">Reviewing {month}…</p>}
      {d && (
        <>
          <div className="grid sm:grid-cols-4 gap-4">
            {[['Income', inr(d.income)], ['Spending', inr(d.spending)], ['Net', inr(d.net)], ['Savings rate', d.savingsRate === null ? '–' : d.savingsRate + '%']].map(([k, v]) => <div key={k} className={card}><div className="text-sm text-ink/60">{k}</div><div className="font-display text-2xl font-bold mt-1">{v}</div></div>)}
          </div>
          {d.narrative && <div className={card}><p className="text-sm leading-relaxed">{d.narrative}</p><VerifiedBadge verified={d.verified} /></div>}
          {d.notes.length > 0 && <div className={card}><h3 className="font-semibold mb-2">Highlights</h3><ul className="list-disc pl-5 text-sm space-y-1.5">{d.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div>}
          {d.shifts.length > 0 && (
            <div className={card}>
              <h3 className="font-semibold mb-2">Biggest changes vs {d.previousMonth}</h3>
              <table className="w-full text-sm"><tbody>{d.shifts.map((s) => (
                <tr key={s.category} className="border-t border-line first:border-0"><td className="py-2">{s.essential && <span title="Protected category">🛡 </span>}{s.category}</td><td className="text-right text-ink/60">{inr(s.previous)} → {inr(s.current)}</td><td className={`text-right font-medium ${s.delta > 0 ? 'text-rose' : 'text-gain'}`}>{s.delta > 0 ? '+' : '-'}{inr(Math.abs(s.delta))}</td></tr>
              ))}</tbody></table>
            </div>
          )}
          {d.trimCandidate && <div className={`${card} text-sm`}>If you want to trim one thing, start with <b>{d.trimCandidate.category}</b>, which rose by {inr(d.trimCandidate.increase)}.</div>}
        </>
      )}
    </div>
  );
}

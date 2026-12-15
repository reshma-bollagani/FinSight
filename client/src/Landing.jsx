import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo, ThemeToggle } from './ui.jsx';
import { AccountMenu } from './Nav.jsx';
import { session } from './api.js';

// Every figure on this page is sample data, labelled as such. The planner demo below uses the same rule as the real app.
const inr = (n) => (n < 0 ? '−' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
const btn = 'inline-block rounded-xl bg-gradient-to-r from-[#1363DF] to-[#12B5E5] text-white px-6 py-3 font-semibold shadow-lg hover:brightness-110 active:scale-95 transition';
const ghostBtn = 'inline-block rounded-xl border border-line bg-surface px-6 py-3 font-semibold transition hover:shadow-md';

function Reveal({ children, className = '', delay = 0 }) {
  const ref = useRef();
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { ref.current.classList.add('in'); io.disconnect(); } }, { threshold: 0.12 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: delay + 'ms' }}>{children}</div>;
}

const Sample = () => <span className="rounded-full border border-coin/60 bg-coin/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink/70">Sample data</span>;
const Flag = ({ tone, children }) => <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone === 'rose' ? 'bg-rose/10 text-rose' : tone === 'gain' ? 'bg-gain-soft text-gain' : 'bg-coin/20 text-ink'}`}>{children}</span>;
const Row = ({ left, sub, right, flag }) => (
  <div className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3.5 py-2.5 text-sm">
    <div className="min-w-0"><div className="truncate font-medium">{left}</div>{sub && <div className="truncate text-xs text-ink/55">{sub}</div>}</div>
    <div className="flex shrink-0 items-center gap-2">{flag}<b>{right}</b></div>
  </div>
);

// ---------- Hero: a small dashboard with a forecast band, an anomaly and a found subscription ----------
function HeroDashboard() {
  return (
    <div className="relative mx-auto w-full min-w-0 max-w-md">
      <div className="rounded-3xl border border-line bg-surface p-5 shadow-2xl">
        <div className="flex items-center justify-between"><div className="text-xs text-ink/60">Balance in 30 days</div><Sample /></div>
        <div className="font-display text-4xl font-bold">₹41,200</div>
        <div className="text-xs text-ink/55">Likely range ₹36,900 to ₹45,500</div>
        <svg viewBox="0 0 300 100" className="mt-3 w-full" role="img" aria-label="Sample cash-flow forecast with a likely range">
          <path d="M150 52 L190 48 L230 40 L270 34 L300 30 L300 72 L270 70 L230 66 L190 62 L150 58 Z" fill="#1363DF" opacity=".16" />
          <path d="M150 55 L190 55 L230 53 L270 52 L300 51" fill="none" stroke="#1363DF" strokeWidth="3" strokeLinecap="round" strokeDasharray="6 6" />
          <path d="M0 62 L30 56 L60 64 L90 50 L120 54 L150 55" fill="none" stroke="#1363DF" strokeWidth="3" strokeLinecap="round" />
          <line x1="150" y1="8" x2="150" y2="92" stroke="currentColor" strokeOpacity=".25" strokeDasharray="3 4" />
          <text x="154" y="18" fontSize="9" fill="currentColor" opacity=".55">today</text>
        </svg>
        <div className="mt-3 space-y-2">
          <Row left="Croma laptop bag" sub="6× your usual Shopping purchase" right="₹9,400" flag={<Flag tone="rose">Unusual</Flag>} />
          <Row left="Airtel broadband" sub="Repeats monthly · seen 4 times" right="₹799" flag={<Flag tone="gain">Subscription</Flag>} />
        </div>
      </div>
      <div className="float absolute -bottom-4 -left-4 hidden rounded-2xl bg-surface px-3 py-2 text-xs font-medium shadow-xl sm:block" style={{ animationDelay: '1s' }}>🛡 Rent is protected from cut advice</div>
      <div className="float absolute -right-3 -top-4 hidden rounded-2xl bg-surface px-3 py-2 text-xs font-medium shadow-xl sm:block" style={{ animationDelay: '2s' }}>✓ 4 figures checked against your data</div>
    </div>
  );
}

// ---------- Feature previews (sample data) ----------
function SpendingPreview() {
  const cats = [['Food', 4200, 5000, '#E5405E'], ['Transport', 2100, 3000, '#FFB020'], ['Shopping', 1500, 4000, '#12A06B']];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[['Spent so far', '₹7,800'], ['Projected', '₹23,400'], ['Daily average', '₹780']].map(([k, v]) => <div key={k} className="rounded-xl bg-paper p-2.5"><div className="text-[11px] text-ink/55">{k}</div><div className="font-display text-lg font-bold">{v}</div></div>)}
      </div>
      {cats.map(([n, s, b, c]) => <div key={n}><div className="flex justify-between text-xs"><span>{n}</span><span>{inr(s)} of {inr(b)}</span></div><div className="mt-1 h-2.5 rounded-full bg-leaf-soft"><div className="fill h-full rounded-full" style={{ width: `${(s / b) * 100}%`, background: c }} /></div></div>)}
      <div className="rounded-xl border border-line p-3 text-sm">✨ You are on pace to spend ₹23,400 this month, ₹1,100 more than the same point last month. Food is the main reason.<div className="mt-1.5"><Flag tone="gain">✓ every figure matched your data</Flag></div></div>
    </div>
  );
}
function AnomalyPreview() {
  return (
    <div className="space-y-2">
      <Row left="Croma laptop bag" sub="₹9,400 is 6× your Shopping average (₹1,550)" right="₹9,400" flag={<Flag tone="rose">Large</Flag>} />
      <Row left="Shopping this month" sub="₹10,900 vs ₹3,100 average of the last 3 months" right="3.5×" flag={<Flag>Category spike</Flag>} />
      <Row left="Premium Jewellers" sub="First time seen, and 8× your typical purchase" right="₹14,500" flag={<Flag>New merchant</Flag>} />
      <div className="flex flex-wrap gap-2 pt-1 text-xs">{['New', 'Reviewed', 'Confirmed', 'Dismissed'].map((s, i) => <span key={s} className={`rounded-full px-3 py-1 ${i === 0 ? 'bg-leaf text-white' : 'bg-paper'}`}>{s}</span>)}</div>
      <p className="text-xs text-ink/55">Mark a finding “This was me” or dismiss it. A dismissed finding never comes back on the next scan.</p>
    </div>
  );
}
function DuplicatePreview() {
  return (
    <div className="space-y-2">
      <Row left="Uber to office" sub="Today, 9:12 am" right="₹320" />
      <div className="mx-auto h-4 w-px bg-rose/50" />
      <Row left="Uber to office" sub="Today, 9:14 am · same amount, 2 minutes later" right="₹320" flag={<Flag tone="rose">Possible duplicate</Flag>} />
      <p className="rounded-xl bg-paper p-3 text-xs text-ink/70">Matching is done on the cleaned-up description (case, spacing and punctuation ignored) plus the exact amount, inside a 72-hour window. A real repeat purchase can be confirmed in one tap.</p>
    </div>
  );
}
function RecurringPreview() {
  const rows = [['Airtel broadband', '₹799 monthly · seen 4 times · next 6 Dec', 90], ['Netflix', '₹649 monthly · seen 5 times · next 7 Dec', 100], ['Tiffin service', '₹300 weekly · seen 6 times', 80]];
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-ink/60">Found in your history, not tracked yet</div>
      {rows.map(([n, d, c]) => <div key={n} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3.5 py-2.5 text-sm"><div className="min-w-0"><div className="font-medium">{n}</div><div className="truncate text-xs text-ink/55">{d} · {c}% sure</div></div><span className="shrink-0 rounded-lg border border-line px-2.5 py-1 text-xs font-medium">Track this</span></div>)}
      <p className="text-xs text-ink/55">Needs at least 3 charges with regular gaps and amounts within 10% of each other.</p>
    </div>
  );
}
function BudgetPreview() {
  const rows = [['Food', 4200, 5000, false], ['Shopping', 5100, 4000, false], ['Rent', 18000, 16000, true]];
  return (
    <div className="space-y-3">
      {rows.map(([n, s, b, ess]) => (
        <div key={n}>
          <div className="flex justify-between text-sm"><span className="font-medium">{ess && '🛡 '}{n}{ess && <span className="ml-2 rounded-full bg-leaf-soft px-2 py-0.5 text-[10px] font-semibold text-leaf">ESSENTIAL</span>}</span><span className="text-xs">{inr(s)} / {inr(b)}</span></div>
          <div className="mt-1 h-2.5 rounded-full bg-leaf-soft"><div className="fill h-full rounded-full" style={{ width: Math.min(100, (s / b) * 100) + '%', background: s > b ? '#E5405E' : '#1363DF' }} /></div>
        </div>
      ))}
      <div className="rounded-xl border border-line p-3 text-sm">💡 Shopping is over budget: cut back there first. <b>Rent</b> is over its limit too, but it is marked essential, so the advice is to raise the budget instead.</div>
    </div>
  );
}

// The same rule the real planner uses: free = balance - bills due in 30 days - goal savings; safe if what is left stays above the buffer.
function PlannerPreview() {
  const [price, setPrice] = useState(42000);
  const S = { balance: 84000, bills: 12350, goals: 6000, buffer: 10000 };
  const free = S.balance - S.bills - S.goals, after = free - price;
  const v = after >= S.buffer ? ['Yes, you can afford it', 'bg-gain-soft text-gain'] : after >= 0 ? ['Tight', 'bg-coin/20 text-ink'] : ['Not right now', 'bg-rose/10 text-rose'];
  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">Try a purchase: <b className="font-display text-lg">{inr(price)}</b>
        <input type="range" min="5000" max="90000" step="1000" value={price} onChange={(e) => setPrice(+e.target.value)} className="mt-2 w-full accent-[#1363DF]" aria-label="Purchase price" />
      </label>
      <div className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${v[1]}`}>{v[0]}. {inr(after)} would be left{after < S.buffer ? `, ${inr(S.buffer - Math.max(after, 0))} short of your ${inr(S.buffer)} buffer` : ''}.</div>
      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        {[['Balance', S.balance], ['Bills due in 30 days', -S.bills], ['Goal savings', -S.goals], ['Spare before buying', free]].map(([k, n]) => <div key={k} className="rounded-xl bg-paper p-2.5"><div className="text-ink/55">{k}</div><div className="text-sm font-bold">{inr(n)}</div></div>)}
      </div>
      <p className="text-xs text-ink/55">Plus a 30, 60 and 90-day balance forecast with a best and worst case, built from your recurring payments and everyday spending pattern.</p>
    </div>
  );
}
function AssistantPreview() {
  return (
    <div className="space-y-2.5 text-sm">
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl bg-leaf px-4 py-2.5 text-white">Can I afford a ₹42,000 phone this month?</div>
      <div className="max-w-[92%] rounded-2xl bg-paper px-4 py-2.5">After bills due in the next 30 days and your goal savings you have ₹65,650 spare, so ₹23,650 would remain, above your ₹10,000 buffer. Yes, with room to spare.
        <div className="mt-1.5 flex flex-wrap gap-1.5"><Flag tone="gain">✓ 4 figures checked against your data</Flag><span className="text-[11px] text-ink/50">used: check_affordability</span></div>
      </div>
      <p className="text-xs text-ink/55">The assistant reads fresh data on every question and calls the same calculators as the rest of the app. If the AI service is down, you still get a computed answer.</p>
    </div>
  );
}

const FEATURES = [
  { id: 'intel', icon: '✨', title: 'Spending Intelligence', Preview: SpendingPreview,
    what: 'Reads your month so far and tells you where you will land, which categories are driving it, and what you can safely spend per day.',
    how: 'Code computes the pace, projection and comparison with the same day last month. The AI only words the result, and a claim verifier checks every rupee amount and percentage against your data. If one does not match, that sentence is discarded.',
    problem: '₹7,800 spent means nothing without knowing it is day 9 of 30. FinSight judges you by pace, not by raw totals.' },
  { id: 'anom', icon: '🚨', title: 'Unusual Transaction Detection', Preview: AnomalyPreview,
    what: 'Flags charges that do not look like you: a purchase far above your norm, a category that suddenly spikes, or a big first-time merchant.',
    how: 'Transparent rules, not a black box. A charge is large at 3× the category average, a spike is 2× the last three months, and a new merchant must be at least 3× your median spend. Each finding explains itself and moves through new, reviewed, confirmed or dismissed.',
    problem: 'Mistakes and fraud hide in a long statement. You hear about the one purchase that matters, the moment it is added.' },
  { id: 'dup', icon: '👯', title: 'Duplicate Detection', Preview: DuplicatePreview,
    what: 'Catches the same payment recorded or charged twice.',
    how: 'Descriptions are normalised, then matched with the exact amount inside a 72-hour window. Findings go to the same review list, so you can confirm a real repeat or dismiss it.',
    problem: 'Double charges and double entries quietly inflate your spending, and nobody reads every line.' },
  { id: 'rec', icon: '🔁', title: 'Subscription Discovery', Preview: RecurringPreview,
    what: 'Finds the subscriptions and bills hiding in your history and lets you track them with one click.',
    how: 'Looks for the same merchant at least three times, with weekly or monthly gaps and amounts within 10%. Tracked items become scheduled payments that feed your forecast and your calendar.',
    problem: 'Forgotten subscriptions are small, regular leaks. Seeing them together is the first step to deciding which to keep.' },
  { id: 'bud', icon: '🛡', title: 'Budgets and Essential Protection', Preview: BudgetPreview,
    what: 'Per-category budgets with live progress, plus a way to mark categories such as Rent, Bills and Health as essential.',
    how: 'Essential categories are excluded from every “cut back” suggestion in insights, the assistant and the monthly review. If one runs over, the advice is to raise its budget.',
    problem: 'Generic budgeting apps tell you to cut the rent. FinSight knows what is not negotiable.' },
  { id: 'plan', icon: '🧭', title: 'Purchase Planner and Forecast', Preview: PlannerPreview,
    what: 'Answers “can I afford this?” and shows your likely balance 30, 60 and 90 days from now.',
    how: 'Spare money is your balance minus bills due in the next 30 days minus goal savings. The result is safe, tight or not affordable against a safety buffer. The forecast schedules your recurring payments and models everyday spending with a likely range.',
    problem: 'Affordability is about next month’s commitments, not just today’s balance.' },
  { id: 'chat', icon: '💬', title: 'Conversational Assistant', Preview: AssistantPreview,
    what: 'Ask questions in plain English and get answers from your own numbers.',
    how: 'Your latest data is loaded on every message. The model can call tools for budget status, forecasts, affordability and unusual spending, and its reply is verified against that data. It retries once if a figure is wrong, and flags the reply if it still is.',
    problem: 'Dashboards need you to know what to look for. Asking is faster, as long as you can trust the answer.' },
];

function FeatureExplorer() {
  const [id, setId] = useState('intel');
  const f = FEATURES.find((x) => x.id === id);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div role="tablist" aria-label="FinSight features" aria-orientation="vertical" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
        {FEATURES.map((x) => (
          <button key={x.id} role="tab" id={`tab-${x.id}`} aria-selected={id === x.id} aria-controls="feature-panel" onClick={() => setId(x.id)}
            className={`flex shrink-0 items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${id === x.id ? 'border-leaf bg-surface text-leaf shadow-lg' : 'border-line text-ink/70 hover:bg-surface'}`}>
            <span className="text-xl" aria-hidden="true">{x.icon}</span><span className="whitespace-nowrap lg:whitespace-normal">{x.title}</span>
          </button>
        ))}
      </div>
      <div id="feature-panel" role="tabpanel" aria-labelledby={`tab-${id}`} className="grid grid-cols-1 gap-6 rounded-3xl border border-line bg-surface p-5 sm:p-6 md:grid-cols-2">
        <div key={id + 'text'} className="page-in space-y-4">
          <h3 className="text-2xl font-bold">{f.icon} {f.title}</h3>
          {[['What it does', f.what], ['How it works', f.how], ['The problem it solves', f.problem]].map(([k, v]) => (
            <div key={k}><div className="text-xs font-semibold uppercase tracking-wider text-leaf">{k}</div><p className="mt-1 text-sm leading-relaxed text-ink/75">{v}</p></div>
          ))}
        </div>
        <div key={id + 'preview'} className="page-in min-w-0 rounded-2xl border border-line p-4">
          <div className="mb-3 flex items-center justify-between"><span className="text-xs font-medium text-ink/60">Preview</span><Sample /></div>
          <f.Preview />
        </div>
      </div>
    </div>
  );
}

// ---------- How it works: from one typed line to a verified recommendation ----------
const STEPS = [
  { t: 'Capture', d: 'Type a spend like a text message, import a bank CSV, or photograph a receipt. Receipt photos are read by AI, then you confirm before anything is saved.' },
  { t: 'Categorise', d: 'Rules you have taught it run first, then an AI suggestion. Correct a category once and FinSight remembers it for that merchant.' },
  { t: 'Detect', d: 'Each new expense is checked against your history for unusual size, duplicates and new merchants. You are told about that purchase straight away.' },
  { t: 'Discover', d: 'Repeating charges are grouped into subscriptions, and your scheduled payments feed a 30, 60 and 90-day forecast with a likely range.' },
  { t: 'Recommend', d: 'Code computes every number. The AI turns them into plain advice. A verifier then checks each figure, and anything that does not match your data never reaches you.' },
];
function StepPanel({ i }) {
  if (i === 0) return (
    <div className="space-y-3 text-sm"><div className="rounded-xl border border-line px-4 py-3 font-mono">Swiggy dinner 450<span className="animate-pulse">|</span></div>
      <div className="grid grid-cols-3 gap-2 text-xs">{[['Amount', '₹450'], ['Description', 'Swiggy dinner'], ['Date', 'Today']].map(([k, v]) => <div key={k} className="rounded-xl bg-paper p-2.5"><div className="text-ink/55">{k}</div><div className="font-semibold">{v}</div></div>)}</div>
      <div className="flex flex-wrap gap-2 text-xs">{['⌨️ Quick add', '📥 CSV import', '🧾 Receipt photo'].map((x) => <span key={x} className="rounded-full bg-leaf-soft px-3 py-1">{x}</span>)}</div></div>);
  if (i === 1) return (
    <div className="space-y-2 text-sm">{[['Swiggy dinner', '🍔 Food', 'learned from your earlier correction'], ['Metro recharge', '🚇 Transport', 'matched your keyword rule'], ['Pharmacy', '💊 Health', 'suggested by AI, you can change it']].map(([a, b, c]) => <Row key={a} left={a} sub={c} right={b} />)}</div>);
  if (i === 2) return (
    <div className="space-y-2 text-sm"><Row left="Uber to office · ₹320" sub="9:12 am" right="" /><Row left="Uber to office · ₹320" sub="9:14 am, same amount" right="" flag={<Flag tone="rose">Duplicate?</Flag>} /><Row left="Croma laptop bag" sub="6× your Shopping average" right="₹9,400" flag={<Flag tone="rose">Unusual</Flag>} /></div>);
  if (i === 3) return (
    <div className="space-y-2 text-sm"><Row left="Airtel broadband" sub="Monthly · seen 4 times" right="₹799" flag={<Flag tone="gain">Track this</Flag>} /><Row left="Forecast in 30 days" sub="Likely range ₹36,900 to ₹45,500" right="₹41,200" /><Row left="Runway" sub="No day below zero in 90 days" right="✓" /></div>);
  return (
    <div className="space-y-3 text-sm"><div className="rounded-2xl border border-line p-4">✨ Shopping is ₹1,100 above its budget this month. Pausing it keeps you close to your ₹23,400 projection.<div className="mt-2"><Flag tone="gain">✓ 2 figures checked against your data</Flag></div></div>
      <div className="rounded-2xl border border-rose/40 bg-rose/5 p-4 text-xs text-ink/70">If the AI had written “₹1,400 above”, the check would fail, that sentence would be dropped, and you would see the computed text instead.</div></div>);
}
function HowItWorks() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => { if (paused || still) return; const t = setTimeout(() => setI((i + 1) % STEPS.length), 5500); return () => clearTimeout(t); }, [i, paused, still]);
  return (
    <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-5">
        {STEPS.map((s, k) => (
          <li key={s.t}>
            <button onClick={() => { setI(k); setPaused(true); }} aria-current={i === k ? 'step' : undefined}
              className={`h-full w-full rounded-2xl border p-4 text-left transition ${i === k ? 'border-leaf bg-surface shadow-lg' : k < i ? 'border-leaf/30 bg-leaf-soft/50' : 'border-line opacity-70 hover:opacity-100'}`}>
              <span className="font-display text-2xl font-bold text-coin">0{k + 1}</span><div className="mt-1 font-semibold">{s.t}</div>
              {i === k && !paused && !still && <div className="mt-3 h-1 overflow-hidden rounded bg-leaf-soft"><div key={i} className="fill h-full w-full bg-leaf" style={{ animationDuration: '5.5s', animationTimingFunction: 'linear' }} /></div>}
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-5 grid grid-cols-1 gap-5 rounded-3xl border border-line bg-surface p-5 sm:p-6 md:grid-cols-2" aria-live="polite">
        <div key={i + 't'} className="page-in"><h3 className="text-2xl font-bold">{STEPS[i].t}</h3><p className="mt-2 text-sm leading-relaxed text-ink/70">{STEPS[i].d}</p></div>
        <div key={i + 'p'} className="page-in min-w-0 rounded-2xl border border-line p-4"><div className="mb-3 flex justify-end"><Sample /></div><StepPanel i={i} /></div>
      </div>
    </div>
  );
}

const TRUST = [['🔐', 'Verified sign-in', 'Email and mobile numbers are proven with one-time codes.'], ['✓', 'Checked numbers', 'Every figure the AI writes is matched against your data.'], ['🛟', 'Works without AI', 'If the AI is unavailable you still get computed answers.'], ['📱', 'Installable', 'Add it to your phone’s home screen as an app.']];

const SAFE = [
  ['🔐', 'Proven sign-in', 'Email and mobile numbers are verified with one-time codes. Codes expire in 10 minutes and lock after 5 wrong tries.'],
  ['🧮', 'Code does the maths', 'Every total, forecast and percentage is computed by code. The AI only puts it into words.'],
  ['✅', 'Figures are checked', 'Each number in an AI reply is matched against your data. If one does not match, the reply is flagged or dropped.'],
  ['🙈', 'Your data stays yours', 'Passwords are hashed, tokens are never logged, and household sharing only shows what you tick as shared.'],
];
const FAQ = [
  ['Is it really free?', 'Yes. You can sign up with email, mobile or Google and use every feature.'],
  ['Does it work without the AI?', 'Yes. If the AI is busy or unavailable you still get answers computed straight from your data.'],
  ['How does FinSight know what looks unusual?', 'It compares each charge with your own history for that category, and flags large, duplicate or out-of-pattern ones for you to review.'],
  ['Can I share budgets with family?', 'Yes. Start a household, share the invite code, and tick Share on the transactions you want others to see.'],
  ['Will it nudge me about my budget?', 'Yes. Turn on notifications to be alerted at 80% and 100% of a budget, plus a weekly summary.'],
];

function Safety() {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{SAFE.map(([i, t, d]) => <div key={t} className="min-w-0 rounded-2xl border border-line bg-surface p-5"><div className="text-2xl" aria-hidden="true">{i}</div><h3 className="mt-3 font-semibold">{t}</h3><p className="mt-1 text-sm text-ink/65">{d}</p></div>)}</div>;
}

function Faq() {
  return <div className="mx-auto max-w-3xl divide-y divide-line rounded-2xl border border-line bg-surface">{FAQ.map(([q, a]) => <details key={q} className="group px-5 py-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold">{q}<span className="text-ink/40 transition group-open:rotate-45" aria-hidden="true">+</span></summary><p className="mt-2 text-sm text-ink/70">{a}</p></details>)}</div>;
}

export default function Landing() {
  const signedIn = !!session.get();
  return (
    <div className="overflow-x-hidden">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <Link to="/" aria-label="FinSight home"><Logo /></Link>
          <nav className="hidden gap-8 text-sm text-ink/70 md:flex" aria-label="Page sections"><a href="#features" className="hover:text-leaf">Features</a><a href="#how" className="hover:text-leaf">How it works</a><a href="#safety" className="hover:text-leaf">Safety</a><a href="#faq" className="hover:text-leaf">FAQ</a></nav>
          <div className="flex items-center gap-2 sm:gap-3"><ThemeToggle />{!signedIn && <Link to="/login?mode=signup" className={`${btn} max-sm:hidden !px-4 !py-2 text-sm`}>Get started</Link>}<AccountMenu className="shrink-0 !px-3 !py-1.5" /></div>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-5 py-14 lg:grid-cols-2 lg:py-20">
        <div className="page-in min-w-0">
          <span className="inline-block rounded-full border border-line bg-surface px-4 py-1.5 text-sm font-medium text-leaf">AI personal finance, with the receipts</span>
          <h1 className="mt-5 text-4xl font-bold leading-[1.06] sm:text-5xl lg:text-6xl">Know where your money goes, and <span className="relative inline-block text-leaf">where it is headed.<svg className="absolute -bottom-2 left-0 w-full" height="10" viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true"><path d="M2 7 Q50 0 100 5 T198 4" stroke="#FFB020" strokeWidth="4" fill="none" strokeLinecap="round" /></svg></span></h1>
          <p className="mt-6 max-w-xl text-lg text-ink/70">FinSight reads your transactions, flags what looks wrong, finds the subscriptions you forgot, and tells you what you can afford. Code does the maths. AI only explains it, and every figure is checked against your data first.</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link to="/login?mode=signup" className={btn}>Get started</Link><a href="#features" className={ghostBtn}>Explore features</a></div>
          <p className="mt-5 text-sm text-ink/55">Free to use. Sign up with email, mobile or Google.</p>
        </div>
        <HeroDashboard />
      </section>

      <section aria-label="Why FinSight is different" className="border-y border-line bg-surface/50">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 px-5 py-6 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map(([i, t, d]) => <div key={t} className="flex gap-3"><span className="text-xl" aria-hidden="true">{i}</span><div><div className="text-sm font-semibold">{t}</div><div className="text-xs text-ink/60">{d}</div></div></div>)}
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-20">
        <Reveal><h2 className="max-w-2xl text-3xl font-bold sm:text-4xl lg:text-5xl">Seven things a spreadsheet will never tell you</h2><p className="mt-3 max-w-2xl text-ink/65">Pick a feature to see what it does, how it works and the problem it solves. The previews use sample data.</p></Reveal>
        <Reveal className="mt-8"><FeatureExplorer /></Reveal>
      </section>

      <section id="how" className="scroll-mt-16 border-y border-line bg-surface/60 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal><h2 className="max-w-2xl text-3xl font-bold sm:text-4xl lg:text-5xl">From one typed line to advice you can trust</h2><p className="mt-3 max-w-2xl text-ink/65">Follow a transaction through the five stages FinSight runs on your data.</p></Reveal>
          <Reveal className="mt-8"><HowItWorks /></Reveal>
        </div>
      </section>

      <section id="safety" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-20">
        <Reveal><h2 className="max-w-2xl text-3xl font-bold sm:text-4xl lg:text-5xl">Built so you can trust the numbers</h2><p className="mt-3 max-w-2xl text-ink/65">Money apps should be boring about safety. Here is what FinSight does to earn that.</p></Reveal>
        <Reveal className="mt-8"><Safety /></Reveal>
      </section>

      <section id="faq" className="scroll-mt-16 border-y border-line bg-surface/60 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal><h2 className="text-center text-3xl font-bold sm:text-4xl lg:text-5xl">Questions, answered</h2></Reveal>
          <Reveal className="mt-8"><Faq /></Reveal>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-20">
        <Reveal><div className="relative overflow-hidden rounded-[2rem] bg-[#07142E] px-6 py-14 text-center text-white">
          <div className="blob absolute -right-10 -top-10 size-56 rounded-full bg-coin/30 blur-2xl" />
          <h2 className="relative text-3xl font-bold sm:text-4xl lg:text-5xl">Close the month with no surprises</h2>
          <p className="relative mt-3 text-white/70">Create an account in under a minute. Your first code arrives by email or SMS.</p>
          <Link to="/login?mode=signup" className="relative mt-7 inline-block rounded-xl bg-coin px-7 py-3 font-semibold text-[#07142E] transition hover:scale-105">Create your account</Link>
        </div></Reveal>
      </section>
      <footer className="pb-10 text-center text-sm text-ink/50">© FinSight · AI insights are informational, not financial advice. Figures shown on this page are sample data.</footer>
    </div>
  );
}

import { useState } from 'react';

export function Logo({ size = 36, text = true }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill="#1363DF" />
        <circle cx="19" cy="19" r="9" fill="none" stroke="#fff" strokeWidth="2.6" />
        <path d="M13.5 21l4-4 3 2.5 4.5-5" fill="none" stroke="#F5A524" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M26 26l6 6" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      </svg>
      {text && <span className="font-display text-2xl font-bold tracking-tight">FinSight</span>}
    </span>
  );
}

export function ThemeToggle({ className = '' }) {
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'));
  const flip = () => {
    const d = !dark; setDark(d);
    document.documentElement.classList.toggle('dark', d);
    localStorage.setItem('fs_theme', d ? 'dark' : 'light');
  };
  return <button onClick={flip} aria-label="Toggle dark mode" className={`size-9 rounded-xl grid place-items-center bg-leaf-soft hover:scale-105 transition ${className}`}>{dark ? '☀️' : '🌙'}</button>;
}

export function PageHead({ title, sub }) {
  return <div className="mb-2"><h1 className="text-4xl font-bold tracking-tight">{title}</h1>{sub && <p className="text-ink/60 mt-1">{sub}</p>}</div>;
}

// A short "what is this page and how does it work" note. Open by default the first time, then it
// remembers that you closed it (per page, per browser). Always one click away via the title.
export function HelpNote({ id, title = 'What is this page for?', children }) {
  const key = 'fs-help-' + id;
  const read = () => { try { return localStorage.getItem(key) !== 'closed'; } catch { return true; } };
  const [open, setOpen] = useState(read);
  const toggle = () => { const n = !open; setOpen(n); try { localStorage.setItem(key, n ? 'open' : 'closed'); } catch { /* optional */ } };
  return (
    <aside className="mb-4 rounded-2xl border border-line bg-leaf-soft/60 px-4 py-3 text-sm" data-testid={'help-' + id}>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left font-semibold">
        <span>💡 {title}</span><span className="text-xs text-ink/50" aria-hidden="true">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && <div className="mt-2 space-y-2 text-ink/75">{children}</div>}
    </aside>
  );
}

export function Empty({ title, text }) {
  return (
    <div className="text-center py-10">
      <svg className="mx-auto mb-4" width="120" height="90" viewBox="0 0 120 90" fill="none" aria-hidden="true">
        <rect x="22" y="14" width="76" height="62" rx="10" className="fill-leaf-soft" />
        <rect x="34" y="28" width="40" height="6" rx="3" className="fill-leaf" opacity=".5" />
        <rect x="34" y="42" width="52" height="6" rx="3" className="fill-leaf" opacity=".3" />
        <rect x="34" y="56" width="28" height="6" rx="3" className="fill-leaf" opacity=".3" />
        <circle cx="92" cy="66" r="14" className="fill-coin" />
        <text x="92" y="72" textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff">₹</text>
      </svg>
      <div className="font-semibold">{title}</div>
      <p className="text-sm text-ink/60 mt-1">{text}</p>
    </div>
  );
}

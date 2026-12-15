import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, session } from './api.js';

const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-leaf-soft';

export async function logout(navigate) {
  try { await api('/auth/logout', { method: 'POST' }); } catch { /* the local session is cleared either way */ }
  session.set(null);
  navigate('/');
}

// The one account control used everywhere (landing page and app). It reacts to the signed-in state:
// Sits at the top right. signed out -> a Log in link; signed in -> your name with Account, Profile and Log out.
export function AccountMenu({ compact = false, className = '', align = 'right' }) {
  const [open, setOpen] = useState(false);
  const box = useRef();
  const nav = useNavigate();
  const loc = useLocation();
  const [, rerender] = useState(0);
  const auth = session.get();
  useEffect(() => { const f = () => rerender((n) => n + 1); window.addEventListener('fs-session', f); return () => window.removeEventListener('fs-session', f); }, []);
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!auth) return <Link to="/login" className={`rounded-xl border border-line px-4 py-2 text-sm font-semibold transition hover:bg-leaf-soft ${className}`}>Log in</Link>;

  const name = auth.user?.name || 'Account';
  return (
    <div ref={box} className={`relative ${className}`}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 rounded-2xl bg-leaf-soft px-2.5 py-2 text-left transition hover:brightness-95">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-leaf text-sm font-semibold text-white" aria-hidden="true">{name[0].toUpperCase()}</span>
        {!compact && <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>}
        <span className="text-xs text-ink/50" aria-hidden="true">{open ? '▲' : '▼'}</span>
        {compact && <span className="sr-only">{name}, account menu</span>}
      </button>
      {open && (
        <div role="menu" className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full z-30 mt-2 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-xl`}>
          <div className="px-3 pb-1.5 pt-1 text-xs text-ink/50">{auth.user?.email || auth.user?.phone || ''}</div>
          <Link role="menuitem" to="/account" className={item}>⚙️ Account</Link>
          <Link role="menuitem" to="/profile" className={item}>👤 Profile</Link>
          <button role="menuitem" type="button" onClick={() => logout(nav)} className={`${item} text-rose`}>↩︎ Log out</button>
        </div>
      )}
    </div>
  );
}

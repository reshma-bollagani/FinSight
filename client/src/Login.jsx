import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, session } from './api.js';
import { Logo, ThemeToggle } from './ui.jsx';
import { validateName, NAME_HINT } from './validate.js';

const chips = [['☕ Chai', '−₹40'], ['🛵 Swiggy', '−₹450'], ['💼 Salary', '+₹60,000'], ['🚨 Food at 92%', ''], ['🎬 Netflix', '−₹649'], ['🏠 Rent', '−₹15,000'], ['✨ Save ₹180 a day', ''], ['🚌 Metro', '−₹60']];
const input = 'w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm focus:border-leaf focus:ring-4 focus:ring-leaf/15 outline-none transition';
const primary = 'w-full rounded-xl bg-gradient-to-r from-[#1363DF] to-[#12B5E5] py-3 font-semibold text-white shadow-lg shadow-[#1363DF]/30 transition hover:brightness-110 active:scale-95 disabled:opacity-60';

function GoogleButton({ onCredential, onMissing }) {
  const ref = useRef();
  const [id, setId] = useState(null);
  useEffect(() => { api('/config').then((c) => setId(c.googleClientId || '')).catch(() => setId('')); }, []);
  useEffect(() => {
    if (!id || !ref.current) return;
    const init = () => {
      window.google.accounts.id.initialize({ client_id: id, callback: (r) => onCredential(r.credential) });
      window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 336, text: 'continue_with', shape: 'pill' });
    };
    if (window.google?.accounts) return init();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = init;
    document.head.appendChild(s);
  }, [id]);
  return id ? <div ref={ref} className="flex min-h-[44px] justify-center" /> : (
    <button type="button" onClick={onMissing} className="flex w-full items-center justify-center gap-3 rounded-full border border-line bg-surface py-2.5 text-sm font-medium transition hover:shadow-md">
      <span className="text-lg font-bold text-[#4285F4]">G</span>Continue with Google
    </button>
  );
}

const shortPhone = (p) => { const d = p.replace(/\D/g, '').slice(-10); return `+91 ${d.slice(0, 5)} ${d.slice(5)}`; };

export default function Login() {
  const nav = useNavigate();
  const [mode, setMode] = useState(new URLSearchParams(useLocation().search).get('mode') === 'signup' ? 'signup' : 'login');
  const [method, setMethod] = useState('email');
  const [step, setStep] = useState('enter'); // enter -> code
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [cool, setCool] = useState(0);
  const [err, setErr] = useState('');
  const [nameErr, setNameErr] = useState('');
  const [hint, setHint] = useState(null); // { text, action } shown when login/signup does not match the account
  const [busy, setBusy] = useState(false);
  const [cfg, setCfg] = useState({ demo: false, otp: { email: 'demo', phone: 'demo' } });
  useEffect(() => { api('/config').then((c) => setCfg((o) => ({ ...o, ...c, otp: c.otp || o.otp }))).catch(() => {}); }, []);
  useEffect(() => { if (!cool) return; const t = setTimeout(() => setCool(cool - 1), 1000); return () => clearTimeout(t); }, [cool]);

  const channel = method === 'email' ? 'email' : 'phone';
  const target = method === 'email' ? email.trim() : phone;
  const deliver = cfg.otp?.[channel] || 'demo';
  const done = (d) => { session.set(d); nav('/'); };
  const reset = () => { setErr(''); setHint(null); setNameErr(''); };
  const back = () => { setStep('enter'); setCode(''); setDevCode(''); setCool(0); reset(); };
  const switchMode = (m) => { setMode(m); setStep('enter'); setCode(''); setDevCode(''); setUsePassword(false); reset(); };

  const sendOtp = async (e) => {
    e?.preventDefault(); reset();
    if (mode === 'signup') { const m = validateName(name); if (m) return setNameErr(m); } // no request until the name is valid
    setBusy(true);
    try {
      const r = await api('/auth/otp/send', { method: 'POST', body: { channel, target, mode } });
      setStep('code'); setCool(r.cooldown || 30); setCode(''); setDevCode(r.devCode || '');
    } catch (e2) { setErr(e2.message); if (e2.retryAfter) setCool(Math.min(e2.retryAfter, 120)); }
    finally { setBusy(false); }
  };
  const verifyOtp = async (e) => {
    e.preventDefault(); reset(); setBusy(true);
    try { done(await api('/auth/otp/verify', { method: 'POST', body: { channel, target, code, mode, ...(mode === 'signup' && { name: name.trim() }) } })); }
    catch (e2) {
      setErr(e2.message);
      if (e2.needsSignup) setHint({ text: 'Want to create one?', label: 'Create an account', go: () => switchMode('signup') });
      if (e2.exists) setHint({ text: 'Already registered.', label: 'Log in instead', go: () => switchMode('login') });
    } finally { setBusy(false); }
  };
  const passwordLogin = async (e) => {
    e.preventDefault(); reset(); setBusy(true);
    try { done(await api('/auth/login', { method: 'POST', body: { email, password } })); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const tryDemo = async () => { reset(); setBusy(true); try { done(await api('/demo/login', { method: 'POST' })); } catch (e2) { setErr(e2.message); setBusy(false); } };
  const google = async (credential) => { reset(); try { done(await api('/auth/google', { method: 'POST', body: { credential } })); } catch (e2) { setErr(e2.message); } };

  const targetField = method === 'email'
    ? <input className={input} type="email" placeholder="Email address" aria-label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
    : <div className="flex gap-2"><span className="grid place-items-center rounded-xl border border-line bg-leaf-soft px-3 text-sm font-medium">🇮🇳 +91</span><input className={input} inputMode="tel" placeholder="10-digit mobile number" aria-label="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+\s-]/g, ''))} required autoComplete="tel-national" /></div>;
  const canSend = method === 'email' ? /\S+@\S+\.\S+/.test(email) : phone.replace(/\D/g, '').length >= 10;

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-[#07142E] p-4">
      <div className="absolute inset-0" style={{ background: 'radial-gradient(700px 480px at 15% 15%, #1363DF77, transparent), radial-gradient(560px 460px at 88% 85%, #12B5E566, transparent), radial-gradient(400px 300px at 70% 10%, #FFB02033, transparent)' }} />
      {chips.map(([a, b], i) => (
        <div key={i} className="drift absolute whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm text-white/80 backdrop-blur"
          style={{ left: `${(i * 13 + 3) % 80}%`, animationDelay: `-${i * 2.7}s`, animationDuration: `${18 + (i % 4) * 4}s` }}>
          {a} <b className={b.startsWith('+') ? 'text-[#5FE3B0]' : 'text-[#FFC76B]'}>{b}</b>
        </div>
      ))}
      <div className="absolute right-4 top-4 z-10"><ThemeToggle /></div>

      <div className="paper zig page-in relative z-10 w-full max-w-md rounded-t-3xl bg-surface p-8 shadow-2xl">
        <div className="flex items-center justify-between"><Link to="/"><Logo /></Link><Link to="/" className="text-xs text-ink/50 hover:text-leaf">← Home</Link></div>
        <div className="mt-6 space-y-4">
          <div role="tablist" aria-label="Log in or create an account" className="grid grid-cols-2 rounded-xl bg-leaf-soft p-1 text-sm font-semibold">
            {[['login', 'Log in'], ['signup', 'Create account']].map(([m, l]) => (
              <button type="button" role="tab" aria-selected={mode === m} key={m} onClick={() => switchMode(m)} className={`rounded-lg py-2 transition ${mode === m ? 'bg-surface text-leaf shadow' : 'text-ink/60'}`}>{l}</button>
            ))}
          </div>
          <div>
            <h1 className="text-3xl font-bold">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
            <p className="mt-1 text-sm text-ink/60">{mode === 'login' ? 'Log in with a one-time code sent to your email or phone.' : 'We verify your email or phone with a one-time code before the account is created.'}</p>
          </div>

          {step === 'enter' && (
            <>
              <GoogleButton onCredential={google} onMissing={() => setErr('Google sign-in needs GOOGLE_CLIENT_ID in your .env file.')} />
              <div className="flex items-center gap-3 text-xs text-ink/40"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
              <div role="tablist" aria-label="Verify with" className="grid grid-cols-2 gap-2 text-sm">
                {[['email', '✉️ Email'], ['phone', '📱 Mobile']].map(([m, l]) => (
                  <button type="button" role="tab" aria-selected={method === m} key={m} onClick={() => { setMethod(m); setUsePassword(false); reset(); }} className={`rounded-xl border py-2 transition ${method === m ? 'border-leaf bg-leaf-soft font-semibold text-leaf' : 'border-line text-ink/60'}`}>{l}</button>
                ))}
              </div>
            </>
          )}

          {step === 'enter' && !usePassword && (
            <form onSubmit={sendOtp} className="space-y-4" noValidate>
              {mode === 'signup' && (
                <div>
                  <input className={`${input} ${nameErr ? 'border-rose' : ''}`} placeholder="Full name" aria-label="Full name" aria-invalid={!!nameErr} aria-describedby="name-help" value={name} onChange={(e) => { setName(e.target.value); setNameErr(''); }} required autoComplete="name" maxLength={60} />
                  <p id="name-help" className={`mt-1 text-xs ${nameErr ? 'text-rose' : 'text-ink/50'}`} role={nameErr ? 'alert' : undefined}>{nameErr || NAME_HINT}</p>
                </div>
              )}
              {targetField}
              {deliver === 'demo' && <p className="rounded-xl border border-coin/50 bg-coin/10 p-3 text-xs text-ink/70">Demo mode: no real {method === 'email' ? 'email' : 'SMS'} is sent. The code will be shown on this screen for testing. Real accounts are verified through an email or SMS provider.</p>}
              {deliver === 'off' && <p className="rounded-xl bg-rose/10 p-3 text-xs text-rose">{method === 'email' ? 'Email' : 'SMS'} verification is not set up on this server, so codes cannot be sent.</p>}
              {err && <p className="text-sm text-rose" role="alert">{err}</p>}
              <button disabled={busy || !canSend || deliver === 'off' || cool > 0} className={primary}>{busy ? 'Sending…' : cool > 0 ? `Wait ${cool}s` : 'Send verification code'}</button>
              {mode === 'login' && method === 'email' && <div className="text-center"><button type="button" onClick={() => { setUsePassword(true); reset(); }} className="text-xs text-leaf">Use my password instead</button></div>}
              <p className="text-center text-xs text-ink/50">{mode === 'login' ? <>New here? <button type="button" onClick={() => switchMode('signup')} className="text-leaf">Create an account</button></> : <>Already have an account? <button type="button" onClick={() => switchMode('login')} className="text-leaf">Log in</button></>}</p>
            </form>
          )}

          {step === 'enter' && usePassword && (
            <form onSubmit={passwordLogin} className="space-y-4">
              {targetField}
              <input className={input} type="password" placeholder="Password" aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
              <div className="text-right"><Link to="/forgot" className="text-xs text-leaf">Forgot password?</Link></div>
              {err && <p className="text-sm text-rose" role="alert">{err}</p>}
              <button disabled={busy} className={primary}>{busy ? 'Please wait…' : 'Log in'}</button>
              <div className="text-center"><button type="button" onClick={() => { setUsePassword(false); reset(); }} className="text-xs text-leaf">Use a one-time code instead</button></div>
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={verifyOtp} className="space-y-4">
              <p className="text-sm text-ink/60">Enter the 6-digit code sent to <b>{method === 'email' ? email.trim() : shortPhone(phone)}</b>. It expires in 10 minutes.</p>
              {devCode && <div className="rounded-xl border border-coin/50 bg-coin/10 p-3 text-sm" data-testid="demo-code">Demo mode: your code is <b className="font-mono text-lg tracking-widest">{devCode}</b><span className="block text-xs text-ink/60">Shown here only because no {method === 'email' ? 'email' : 'SMS'} provider is configured.</span></div>}
              <input className={`${input} text-center font-mono text-2xl tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" aria-label="Verification code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus required />
              {err && <p className="text-sm text-rose" role="alert">{err}{hint && <> {hint.text} <button type="button" onClick={hint.go} className="font-semibold underline">{hint.label}</button></>}</p>}
              <button disabled={busy || code.length < 6} className={primary}>{busy ? 'Checking…' : mode === 'signup' ? 'Verify and create account' : 'Verify and log in'}</button>
              <div className="flex justify-between text-sm">
                <button type="button" disabled={cool > 0 || busy} onClick={sendOtp} className="text-leaf disabled:text-ink/40">{cool > 0 ? `Resend in ${cool}s` : 'Resend code'}</button>
                <button type="button" onClick={back} className="text-ink/60">{method === 'email' ? 'Change email' : 'Change number'}</button>
              </div>
            </form>
          )}
          {cfg.demo && step === 'enter' && <button type="button" onClick={tryDemo} disabled={busy} className="w-full rounded-xl border border-dashed border-leaf/50 py-2.5 text-sm font-medium text-leaf transition hover:bg-leaf-soft disabled:opacity-60">👀 Try the demo account (sample data, no sign-up)</button>}
        </div>
      </div>
    </div>
  );
}

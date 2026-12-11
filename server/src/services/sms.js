import { otpEchoAllowed } from '../config.js';

const twilioOn = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SID);

async function twilio(path, params) {
  const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
  const r = await fetch(`https://verify.twilio.com/v2/Services/${process.env.TWILIO_VERIFY_SID}/${path}`, {
    method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(10000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.message || 'SMS provider error'), { status: r.status });
  return d;
}

// Real SMS goes through Twilio Verify (Twilio generates and checks the code). The on-screen demo mode lives in services/otp.js.
export function createSms() {
  return {
    mode: () => (twilioOn() ? 'twilio' : otpEchoAllowed() ? 'demo' : 'off'),
    start: (phone) => twilio('Verifications', { To: phone, Channel: 'sms' }),
    check: async (phone, code) => { try { return (await twilio('VerificationCheck', { To: phone, Code: code })).status === 'approved'; } catch { return false; } },
  };
}

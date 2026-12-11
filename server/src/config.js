const DEV_SECRETS = new Set(['dev_access_secret_change_me', 'dev_refresh_secret_change_me', 'change_me_access', 'change_me_refresh']);
export const isProd = () => process.env.NODE_ENV === 'production';
// The on-screen OTP is a demo convenience. It can never be switched on in production.
export const otpEchoAllowed = () => process.env.OTP_DEV_ECHO === 'true' && !isProd();

export function checkEnv(env = process.env) {
  const errors = [], warnings = [];
  const prod = env.NODE_ENV === 'production';
  for (const k of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
    const v = env[k];
    if (!v) errors.push(`${k} is not set`);
    else if (prod && (v.length < 32 || DEV_SECRETS.has(v) || v.startsWith('long_random'))) errors.push(`${k} must be a random string of 32+ characters in production`);
    else if (DEV_SECRETS.has(v)) warnings.push(`${k} is a development default. Fine locally, never in production`);
  }
  if (prod && !env.CLIENT_URL) errors.push('CLIENT_URL must be set in production');
  if (prod && env.OTP_DEV_ECHO === 'true') warnings.push('OTP_DEV_ECHO is ignored in production. Configure Twilio for real SMS');
  if (prod && !env.CRON_SECRET) warnings.push('CRON_SECRET is not set: the external scheduler endpoint is disabled');
  if (!env.GEMINI_API_KEY) warnings.push('GEMINI_API_KEY is not set: AI features will fall back to rule-based answers');
  return { errors, warnings };
}

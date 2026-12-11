export const normalizePhone = (raw) => {
  const s = String(raw).replace(/[\s()-]/g, '');
  if (/^[6-9]\d{9}$/.test(s)) return '+91' + s; // Indian mobile numbers
  return /^\+[1-9]\d{9,14}$/.test(s) ? s : null;
};

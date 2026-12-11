import crypto from 'crypto';
import { log } from '../lib/logger.js';

const hashOf = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex');

// Web Push (works in Chrome, Edge, Firefox and installed PWAs). Needs VAPID keys: run `npm run vapid`.
export function createPush({ prisma, webpush = null }) {
  let ready = false;
  const configured = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  function init() {
    if (ready || !webpush || !configured()) return ready;
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@finsight.local', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    ready = true;
    return ready;
  }
  return {
    publicKey: () => (configured() ? process.env.VAPID_PUBLIC_KEY : ''),
    async subscribe(userId, sub) {
      const data = { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth };
      await prisma.pushSubscription.upsert({ where: { endpointHash: hashOf(sub.endpoint) }, update: data, create: { ...data, endpointHash: hashOf(sub.endpoint) } });
    },
    async unsubscribe(userId, endpoint) { await prisma.pushSubscription.deleteMany({ where: { userId, endpointHash: hashOf(endpoint) } }); },
    async hasSubscriptions(userId) { return init() && (await prisma.pushSubscription.count({ where: { userId } })) > 0; },
    // Returns how many devices were notified. Dead subscriptions (404/410) are removed.
    async sendToUser(userId, payload) {
      if (!init()) return 0;
      const subs = await prisma.pushSubscription.findMany({ where: { userId } });
      let sent = 0;
      for (const s of subs) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload));
          sent++;
        } catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) await prisma.pushSubscription.deleteMany({ where: { id: s.id } });
          else log.warn('push.failed', { status: e.statusCode, reason: e.message });
        }
      }
      return sent;
    },
  };
}

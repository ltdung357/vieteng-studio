import webpush from 'web-push';

export class PushManager {
  constructor(appDb) {
    this.appDb = appDb;
    this.publicKey = '';
  }

  async init() {
    let pub = process.env.VAPID_PUBLIC_KEY || await this.appDb.getMeta('vapid_public_key');
    let priv = process.env.VAPID_PRIVATE_KEY || await this.appDb.getMeta('vapid_private_key');
    if (!pub || !priv) {
      const keys = webpush.generateVAPIDKeys();
      pub = keys.publicKey;
      priv = keys.privateKey;
      await this.appDb.setMeta('vapid_public_key', pub);
      await this.appDb.setMeta('vapid_private_key', priv);
    }
    this.publicKey = pub;
    const subject = process.env.VAPID_SUBJECT || 'mailto:study@vieteng.studio';
    webpush.setVapidDetails(subject, pub, priv);
  }

  async sendToUser(userId, payload) {
    const subs = await this.appDb.getPushSubscriptions(userId);
    let sent = 0;
    for (const s of subs) {
      const pushSub = {
        endpoint: s.endpoint,
        keys: { p256dh: s.p256dh, auth: s.auth }
      };
      try {
        await webpush.sendNotification(pushSub, JSON.stringify(payload));
        sent += 1;
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          await this.appDb.deletePushSubscription(s.endpoint);
        }
      }
    }
    return sent;
  }

  async runReminderCheck(countDueForUser) {
    let totalSent = 0;
    const users = await this.appDb.getAllUsersWithReminders();
    const now = new Date();
    for (const u of users) {
      const tz = Number(u.tz_offset_minutes ?? -420);
      const local = new Date(now.getTime() - tz * 60 * 1000);
      const dateStr = local.toISOString().slice(0, 10);
      const hhmm = local.toISOString().slice(11, 16);
      if (u.last_pushed_date === dateStr) continue;
      if (hhmm < (u.reminder_time || '20:00')) continue;

      const dueCount = await countDueForUser(u.id);
      const body = dueCount > 0
        ? `Bạn có ${dueCount} từ vựng đến hạn ôn hôm nay (mốc 1–3–7–14–30 ngày). Ôn 5 phút ngay kẻo quên!`
        : `Đến giờ học tiếng Anh rồi ${u.display_name}! Học 10 từ mới hoặc 1 bài ngữ pháp để giữ chuỗi Streak nhé.`;

      const sent = await this.sendToUser(u.id, {
        title: '⏰ VietEng Studio — Nhắc học tiếng Anh',
        body,
        url: dueCount > 0 ? '/#review' : '/#vocab'
      });
      if (sent > 0) {
        await this.appDb.markPushedToday(u.id, dateStr);
        totalSent += sent;
      }
    }
    return totalSent;
  }

  startScheduler(countDueForUser) {
    setInterval(async () => {
      try {
        await this.runReminderCheck(countDueForUser);
      } catch {
        // Keep scheduler resilient
      }
    }, 60 * 1000);
  }
}

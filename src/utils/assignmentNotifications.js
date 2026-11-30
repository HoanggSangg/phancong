const { randomUUID } = require('node:crypto');
const { getWebPushClient } = require('./webPushClient');
const User = require('../models/User');
const PushSubscription = require('../models/PushSubscription');
const AdminNotification = require('../models/AdminNotification');
const { getIO } = require('../socket/socketServer');
const { getWebPushConfig } = require('./webPushConfig');
const { ROLES } = require('./permissions');

const notifyAssignmentSaved = async (req, car) => {
  const changes = req.auditChanges || {};
  const count = ['assignments', 'manualItems', 'deletedManualItems']
    .reduce((sum, key) => sum + (changes[key]?.length || 0), 0);
  if (!count || !car?._id) return;
  const admins = await User.find({ role: ROLES.SUPER_ADMIN, isActive: true }).select('_id').lean();
  if (!admins.length) return;
  const actor = String(req.user?.fullName || req.user?.username || 'Người dùng').slice(0, 120);
  const plate = String(car.plateNumber || '').slice(0, 40);
  const ro = String(car.roNumber || car.roCode || '').slice(0, 80);
  const payload = {
    id: randomUUID(),
    title: 'Đã lưu phân công sửa chữa',
    body: `${actor} đã lưu ${count} hạng mục của xe ${plate}${ro ? ` · ${ro}` : ''}.`,
    carId: String(car._id),
    url: `/cars/manage?openCar=1&carId=${encodeURIComponent(String(car._id))}`,
    createdAt: new Date().toISOString(),
  };
  // Persist separately for each admin before sending the transient push event.
  await AdminNotification.insertMany(admins.map((admin) => ({
    eventId: payload.id, user: admin._id, title: payload.title, body: payload.body,
    car: car._id, url: payload.url,
  })));
  // Query current admin accounts for every event so revoked roles no longer receive it.
  try { getIO().to(admins.map((user) => `user:${user._id}`)).emit('assignments:saved', payload); }
  catch { /* Web Push still works without a connected socket server. */ }
  const subscriptions = await PushSubscription.find({ user: { $in: admins.map((user) => user._id) } }).lean();
  if (!subscriptions.length) return;
  const vapidDetails = await getWebPushConfig();
  const webpush = await getWebPushClient();
  await Promise.allSettled(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: subscription.keys }, JSON.stringify(payload), {
        vapidDetails, TTL: 86400, urgency: 'normal', timeout: 10000,
      });
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await PushSubscription.deleteOne({ _id: subscription._id });
      } else {
        console.warn('Không gửi được Web Push phân công:', error.statusCode || error.code || 'unknown');
      }
    }
  }));
};

module.exports = { notifyAssignmentSaved };

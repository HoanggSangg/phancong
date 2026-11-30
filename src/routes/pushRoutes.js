const express = require('express');
const { authenticate } = require('../middleware/auth');
const PushSubscription = require('../models/PushSubscription');
const AdminNotification = require('../models/AdminNotification');
const { getWebPushConfig } = require('../utils/webPushConfig');
const { isSuperAdmin } = require('../utils/permissions');

const router = express.Router();
router.use(authenticate);
router.use((req, res, next) => isSuperAdmin(req.user)
  ? next() : res.status(403).json({ message: 'Chỉ Super Admin được sử dụng thông báo phân công' }));

router.get('/notifications', async (req, res) => {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = 20;
    const filter = { user: req.user._id };
    const [items, total, unreadCount] = await Promise.all([
      AdminNotification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
        .select('eventId title body car url readAt createdAt').lean(),
      AdminNotification.countDocuments(filter),
      AdminNotification.countDocuments({ ...filter, readAt: null }),
    ]);
    return res.json({ items, total, unreadCount, page, totalPages: Math.max(1, Math.ceil(total / limit)) });
  } catch { return res.status(500).json({ message: 'Không tải được danh sách thông báo' }); }
});

router.patch('/notifications/read-all', async (req, res) => {
  try {
    await AdminNotification.updateMany({ user: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
    return res.json({ message: 'Đã đánh dấu tất cả thông báo là đã đọc' });
  } catch { return res.status(500).json({ message: 'Không cập nhật được trạng thái thông báo' }); }
});

router.patch('/notifications/:eventId/read', async (req, res) => {
  try {
    const filter = { user: req.user._id, eventId: req.params.eventId };
    const notification = await AdminNotification.findOne(filter).select('_id readAt').lean();
    if (!notification) return res.status(404).json({ message: 'Không tìm thấy thông báo' });
    if (!notification.readAt) await AdminNotification.updateOne({ ...filter, readAt: null }, { $set: { readAt: new Date() } });
    return res.json({ message: 'Đã đọc thông báo' });
  } catch { return res.status(500).json({ message: 'Không cập nhật được trạng thái thông báo' }); }
});

const isPushEndpoint = (value) => {
  try {
    const url = new URL(value);
    const domains = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com', 'push.microsoft.com'];
    return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443')
      && domains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch { return false; }
};

router.get('/public-key', async (_req, res) => {
  try { return res.json({ publicKey: (await getWebPushConfig()).publicKey }); }
  catch { return res.status(503).json({ message: 'Không khởi tạo được khóa Web Push. Kiểm tra quyền ghi của backend hoặc cấu hình WEB_PUSH_PUBLIC_KEY/WEB_PUSH_PRIVATE_KEY.' }); }
});

router.post('/subscriptions', async (req, res) => {
  try {
    const { endpoint, keys } = req.body || {};
    if (typeof endpoint !== 'string' || endpoint.length > 4096 || !isPushEndpoint(endpoint)
      || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string'
      || !/^[\w-]+={0,2}$/.test(keys.p256dh) || !/^[\w-]+={0,2}$/.test(keys.auth)
      || Buffer.from(keys.p256dh, 'base64url').length !== 65 || Buffer.from(keys.auth, 'base64url').length !== 16) {
      return res.status(400).json({ message: 'Đăng ký Web Push không hợp lệ' });
    }
    await PushSubscription.findOneAndUpdate({ endpoint }, {
      user: req.user._id, endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth },
    }, { upsert: true, runValidators: true });
    return res.json({ message: 'Đã bật thông báo phân công trên thiết bị này' });
  } catch { return res.status(500).json({ message: 'Không lưu được đăng ký Web Push' }); }
});

router.delete('/subscriptions', async (req, res) => {
  try {
    if (typeof req.body?.endpoint !== 'string') return res.status(400).json({ message: 'Thiếu đăng ký thiết bị' });
    await PushSubscription.deleteOne({ endpoint: req.body.endpoint, user: req.user._id });
    return res.json({ message: 'Đã tắt thông báo trên thiết bị này' });
  } catch { return res.status(500).json({ message: 'Không xóa được đăng ký Web Push' }); }
});

module.exports = router;

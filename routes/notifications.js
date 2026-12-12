const router = require('express').Router();
const auth = require('../middleware/auth');
const Notification = require('../models/Notification');

router.get('/', auth, async (req, res) => {
  const list = await Notification.find({ user: req.userId })
    .sort('-createdAt').limit(50)
    .populate('from', 'name username avatar')
    .populate('post', 'text media');
  const unread = await Notification.countDocuments({ user: req.userId, read: false });
  res.json({ list, unread });
});

router.post('/read-all', auth, async (req, res) => {
  await Notification.updateMany({ user: req.userId }, { $set: { read: true } });
  res.json({ ok: true });
});

module.exports = router;

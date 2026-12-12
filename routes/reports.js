const router = require('express').Router();
const auth = require('../middleware/auth');
const Report = require('../models/Report');
const Post = require('../models/Post');
const Story = require('../models/Story');
const User = require('../models/User');

router.post('/', auth, async (req, res) => {
  try {
    const { targetType, targetId, reason, details } = req.body;
    if (!targetType || !targetId) return res.status(400).json({ error: 'Missing target' });
    if (!['post', 'story', 'user', 'comment'].includes(targetType)) {
      return res.status(400).json({ error: 'Invalid target type' });
    }

    // Check if already reported by this user
    const exists = await Report.findOne({
      reporter: req.userId, targetType, targetId, status: 'pending'
    });
    if (exists) return res.status(400).json({ error: 'Already reported' });

    // Find target user
    let targetUser = null;
    if (targetType === 'post') {
      const p = await Post.findById(targetId);
      if (p) targetUser = p.author;
    } else if (targetType === 'story') {
      const s = await Story.findById(targetId);
      if (s) targetUser = s.author;
    } else if (targetType === 'user') {
      targetUser = targetId;
    }

    const report = await Report.create({
      reporter: req.userId,
      targetType,
      targetId,
      targetUser,
      reason: reason || 'other',
      details: details || ''
    });

    // Notify all admins
    const admins = await User.find({ isAdmin: true }).select('_id');
    admins.forEach(a => {
      req.app.get('io').to('user-' + a._id).emit('new-report', {
        reportId: report._id, targetType, reason
      });
    });

    res.json({ ok: true, message: 'Report submitted. Our team will review it.' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;

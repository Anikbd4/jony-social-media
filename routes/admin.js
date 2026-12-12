const router = require('express').Router();
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const User = require('../models/User');
const Post = require('../models/Post');
const Story = require('../models/Story');
const Message = require('../models/Message');
const Report = require('../models/Report');
const fs = require('fs');
const path = require('path');

router.use(auth);
router.use(admin);


/* ============ FULL POST/STORY VIEWERS ============ */
router.get('/posts/:id/full', async (req, res) => {
  try {
    const post = await Post.findById(req.params.id)
      .populate('author', 'name username avatar banned isAdmin')
      .populate('comments.user', 'name username avatar')
      .populate('reactions.user', 'name username avatar');
    if (!post) return res.status(404).json({ error: 'Post not found' });
    res.json(post);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/stories/:id/full', async (req, res) => {
  try {
    const story = await Story.findById(req.params.id)
      .populate('author', 'name username avatar banned isAdmin')
      .populate('viewers.user', 'name username avatar');
    if (!story) return res.status(404).json({ error: 'Story not found' });
    res.json(story);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ STATS ============ */
router.get('/stats', async (req, res) => {
  try {
    const [users, posts, stories, messages, pending, banned] = await Promise.all([
      User.countDocuments(),
      Post.countDocuments(),
      Story.countDocuments({ expiresAt: { $gt: new Date() } }),
      Message.countDocuments(),
      Report.countDocuments({ status: 'pending' }),
      User.countDocuments({ banned: true })
    ]);
    res.json({ users, posts, stories, messages, pendingReports: pending, bannedUsers: banned });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ POSTS ============ */
router.get('/posts', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const filter = {};
    if (req.query.type) filter.mediaType = req.query.type;
    if (req.query.author) filter.author = req.query.author;
    const posts = await Post.find(filter)
      .sort('-createdAt')
      .limit(limit)
      .populate('author', 'name username avatar banned isAdmin');
    res.json(posts);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/posts/:id', async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    // Delete media files
    (post.media || []).forEach(m => {
      try {
        const p = m.replace('/uploads/', 'uploads/');
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch(e) {}
    });

    const authorId = post.author;
    await post.deleteOne();

    // Notify author
    req.app.get('io').to('user-' + authorId).emit('post-delete', { postId: req.params.id });
    req.app.get('io').to('user-' + authorId).emit('moderation-warning', {
      message: 'একটি পোস্ট অ্যাডমিন কর্তৃক সরানো হয়েছে।'
    });

    res.json({ ok: true, message: 'Post deleted' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ STORIES ============ */
router.get('/stories', async (req, res) => {
  try {
    const stories = await Story.find()
      .sort('-createdAt')
      .limit(100)
      .populate('author', 'name username avatar banned');
    res.json(stories);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/stories/:id', async (req, res) => {
  try {
    const story = await Story.findById(req.params.id);
    if (!story) return res.status(404).json({ error: 'Story not found' });
    try {
      const p = story.media.replace('/uploads/', 'uploads/');
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch(e) {}
    const authorId = story.author;
    await story.deleteOne();
    req.app.get('io').to('user-' + authorId).emit('story-delete', { storyId: req.params.id });
    res.json({ ok: true, message: 'Story deleted' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ USERS ============ */
router.get('/users', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const filter = {};
    if (q) {
      filter.$or = [
        { name: new RegExp(q, 'i') },
        { username: new RegExp(q, 'i') },
        { email: new RegExp(q, 'i') }
      ];
    }
    const users = await User.find(filter)
      .select('-password')
      .sort('-createdAt')
      .limit(100);
    res.json(users);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/users/:id/ban', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.isAdmin) return res.status(403).json({ error: 'Cannot ban an admin' });

    const reason = (req.body.reason || 'Violation of community guidelines').trim();
    user.banned = true;
    user.banReason = reason;
    user.bannedAt = new Date();
    await user.save();

    req.app.get('io').to('user-' + user._id).emit('you-are-banned', { reason });
    res.json({ ok: true, message: 'User banned', user: { _id: user._id, banned: user.banned, banReason: user.banReason } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/users/:id/unban', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    user.banned = false;
    user.banReason = '';
    user.bannedAt = null;
    await user.save();
    res.json({ ok: true, message: 'User unbanned' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/users/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.isAdmin) return res.status(403).json({ error: 'Cannot delete admin' });

    // Delete user's posts
    const posts = await Post.find({ author: user._id });
    for (const p of posts) {
      (p.media || []).forEach(m => {
        try {
          const fp = m.replace('/uploads/', 'uploads/');
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        } catch(e) {}
      });
      await p.deleteOne();
    }

    // Delete user's stories
    const stories = await Story.find({ author: user._id });
    for (const s of stories) {
      try {
        const fp = s.media.replace('/uploads/', 'uploads/');
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
      } catch(e) {}
      await s.deleteOne();
    }

    await user.deleteOne();
    res.json({ ok: true, message: 'User deleted permanently' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ REPORTS ============ */
router.get('/reports', async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    const filter = status === 'all' ? {} : { status };
    const reports = await Report.find(filter)
      .sort('-createdAt')
      .limit(100)
      .populate('reporter', 'name username avatar')
      .populate('targetUser', 'name username avatar');
    res.json(reports);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/reports/:id/dismiss', async (req, res) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ error: 'Report not found' });
    report.status = 'dismissed';
    report.reviewedBy = req.adminUser._id;
    report.reviewedAt = new Date();
    await report.save();
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/reports/:id/action', async (req, res) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ error: 'Report not found' });

    // Delete the content
    if (report.targetType === 'post') {
      const p = await Post.findById(report.targetId);
      if (p) {
        (p.media || []).forEach(m => {
          try {
            const fp = m.replace('/uploads/', 'uploads/');
            if (fs.existsSync(fp)) fs.unlinkSync(fp);
          } catch(e) {}
        });
        req.app.get('io').emit('post-delete', { postId: p._id });
        await p.deleteOne();
      }
    } else if (report.targetType === 'story') {
      const s = await Story.findById(report.targetId);
      if (s) {
        try {
          const fp = s.media.replace('/uploads/', 'uploads/');
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        } catch(e) {}
        req.app.get('io').emit('story-delete', { storyId: s._id });
        await s.deleteOne();
      }
    }

    report.status = 'actioned';
    report.reviewedBy = req.adminUser._id;
    report.reviewedAt = new Date();
    await report.save();
    res.json({ ok: true, message: 'Content deleted and report actioned' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;

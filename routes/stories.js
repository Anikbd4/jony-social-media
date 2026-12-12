const router = require('express').Router();
const auth = require('../middleware/auth');
const Story = require('../models/Story');
const multer = require('multer');
const fs = require('fs');

const storage = multer.diskStorage({
  destination: 'uploads/',
  filename: (req, file, cb) => cb(null, 'story-' + Date.now() + '-' + Math.random().toString(36).slice(2,8) + '.' + (file.originalname.split('.').pop() || 'jpg'))
});
const upload = multer({ storage, limits: { fileSize: 100 * 1024 * 1024 } });

function shapeStory(s, includeViewers) {
  const base = {
    _id: s._id,
    author: s.author,
    media: s.media,
    mediaType: s.mediaType,
    caption: s.caption,
    duration: s.duration,
    expiresAt: s.expiresAt,
    createdAt: s.createdAt,
    viewerCount: (s.viewers || []).length,
    reactionCount: (s.reactions || []).length
  };
  if (includeViewers) {
    base.viewers = (s.viewers || []).map(v => ({
      user: v.user,
      at: v.at
    }));
    base.reactions = s.reactions || [];
  }
  return base;
}

router.get('/', auth, async (req, res) => {
  try {
    const now = new Date();
    const list = await Story.find({ expiresAt: { $gt: now } })
      .sort('-createdAt')
      .populate('author', 'name username avatar');
    res.json(list.map(s => shapeStory(s, false)));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/mine', auth, async (req, res) => {
  try {
    const now = new Date();
    const list = await Story.find({ author: req.userId, expiresAt: { $gt: now } })
      .sort('createdAt')
      .populate('author', 'name username avatar')
      .populate('viewers.user', 'name username avatar');
    res.json(list.map(s => shapeStory(s, true)));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', auth, upload.single('media'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Media required' });
    const hours = Math.min(Math.max(parseFloat(req.body.expiresIn) || 24, 1), 48);
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
    const s = await Story.create({
      author: req.userId,
      media: '/uploads/' + req.file.filename,
      mediaType: req.file.mimetype.startsWith('video') ? 'video' : 'image',
      caption: req.body.caption || '',
      expiresAt,
      duration: req.file.mimetype.startsWith('video') ? 15 : 5
    });
    await s.populate('author', 'name username avatar');
    const shaped = shapeStory(s, true);
    req.app.get('io').emit('new-story', shaped);
    res.json(shaped);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/view', auth, async (req, res) => {
  try {
    const s = await Story.findById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Not found' });
    const already = (s.viewers || []).some(v => v.user && v.user.equals(req.userId));
    if (!already) {
      s.viewers = s.viewers || [];
      s.viewers.push({ user: req.userId, at: new Date() });
      await s.save();
    }
    res.json({ ok: true, viewerCount: s.viewers.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/react', auth, async (req, res) => {
  try {
    const emoji = (req.body.emoji || '❤️').slice(0, 8);
    const s = await Story.findById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Not found' });
    s.reactions = (s.reactions || []).filter(r => !r.user.equals(req.userId));
    s.reactions.push({ user: req.userId, emoji, at: new Date() });
    await s.save();
    req.app.get('io').to('user-' + s.author).emit('story-reaction', {
      storyId: s._id, emoji, from: req.userId
    });
    res.json({ ok: true, reactionCount: s.reactions.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ VIEWERS LIST — PROPERLY POPULATED ============ */
router.get('/:id/viewers', auth, async (req, res) => {
  try {
    const s = await Story.findById(req.params.id)
      .populate({
        path: 'viewers.user',
        select: 'name username avatar'
      });
    if (!s) return res.status(404).json({ error: 'Not found' });

    // Filter out any viewer entries whose user was deleted
    const validViewers = (s.viewers || []).filter(v => v.user && v.user._id);

    const isAuthor = s.author.equals(req.userId);

    // Full list only to author; others get count
    if (isAuthor) {
      res.json({
        count: validViewers.length,
        viewers: validViewers.map(v => ({
          user: {
            _id: v.user._id,
            name: v.user.name || 'User',
            username: v.user.username || '',
            avatar: v.user.avatar || ''
          },
          at: v.at
        }))
      });
    } else {
      res.json({ count: validViewers.length, viewers: [] });
    }
  } catch (e) {
    console.error('Viewers error:', e);
    res.status(500).json({ error: e.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const s = await Story.findById(req.params.id);
    if (!s) return res.status(404).json({ error: 'Not found' });
    if (!s.author.equals(req.userId)) return res.status(403).json({ error: 'Not allowed' });
    try { fs.unlinkSync(s.media.replace('/uploads/', 'uploads/')); } catch(e) {}
    await s.deleteOne();
    req.app.get('io').emit('story-delete', { storyId: req.params.id });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;

const router = require('express').Router();
const auth = require('../middleware/auth');
const Post = require('../models/Post');
const Notification = require('../models/Notification');
const multer = require('multer');
const storage = multer.diskStorage({
  destination: 'uploads/',
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^\w.-]/g, '_'))
});
const upload = multer({ storage, limits: { fileSize: 100 * 1024 * 1024 } });

function countReactions(arr) {
  const c = { like: 0, love: 0, haha: 0, wow: 0, sad: 0, angry: 0 };
  (arr || []).forEach(r => { if (c[r.type] !== undefined) c[r.type]++; });
  return c;
}

// Search posts by text (title)
router.get('/search', auth, async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) return res.json([]);
    // Safe regex — escape special chars
    let safe = '';
    for (let i = 0; i < q.length; i++) {
      const ch = q[i];
      if ('\\^$.*+?()[]{}|/'.indexOf(ch) > -1) safe += '\\';
      safe += ch;
    }
    const rx = new RegExp(safe, 'i');
    const posts = await Post.find({ text: rx })
      .sort('-createdAt')
      .limit(40)
      .populate('author', 'name username avatar')
      .populate('comments.user', 'name username avatar');
    res.json(posts);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/feed', async (req, res) => {
  const posts = await Post.find().sort('-createdAt').limit(60)
    .populate('author', 'name username avatar')
    .populate('comments.user', 'name username avatar');
  res.json(posts);
});

router.get('/saved', auth, async (req, res) => {
  const me = await require('../models/User').findById(req.userId);
  const posts = await Post.find({ _id: { $in: me.saved || [] } })
    .sort('-createdAt')
    .populate('author', 'name username avatar')
    .populate('comments.user', 'name username avatar');
  res.json(posts);
});

router.post('/', auth, upload.array('media', 6), async (req, res) => {
  try {
    const files = req.files || [];
    const media = files.map(f => '/uploads/' + f.filename);
    let mediaType = 'none';
    if (files.some(f => f.mimetype.startsWith('video'))) mediaType = 'video';
    else if (files.length) mediaType = 'image';
    if (!req.body.text && !media.length) return res.status(400).json({ error: 'Empty post' });
    const post = await Post.create({ author: req.userId, text: req.body.text || '', media, mediaType });
    const p = await post.populate('author', 'name username avatar');
    req.app.get('io').emit('new-post', p);
    res.json(p);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/:id', auth, async (req, res) => {
  const post = await Post.findById(req.params.id);
  if (!post || !post.author.equals(req.userId)) return res.status(403).json({ error: 'Not allowed' });
  post.text = req.body.text || post.text;
  await post.save();
  const p = await post.populate('author', 'name username avatar');
  res.json(p);
});

router.post('/:id/react', auth, async (req, res) => {
  try {
    const type = req.body.type || 'like';
    const valid = ['like', 'love', 'haha', 'wow', 'sad', 'angry'];
    if (valid.indexOf(type) === -1) return res.status(400).json({ error: 'Invalid reaction' });

    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Not found' });

    post.reactions = post.reactions || [];
    const idx = post.reactions.findIndex(r => r.user.equals(req.userId));

    if (idx > -1 && post.reactions[idx].type === type) {
      post.reactions.splice(idx, 1);
    } else if (idx > -1) {
      post.reactions[idx].type = type;
      post.reactions[idx].at = new Date();
    } else {
      post.reactions.push({ user: req.userId, type, at: new Date() });
    }

    // Sync with likes array
    const mine = post.reactions.find(r => r.user.equals(req.userId));
    if (mine) {
      if (!post.likes.some(id => id.equals(req.userId))) post.likes.push(req.userId);
    } else {
      post.likes = post.likes.filter(id => !id.equals(req.userId));
    }
    await post.save();

    // Notify author
    if (!post.author.equals(req.userId) && mine) {
      await Notification.create({ user: post.author, from: req.userId, type: 'like', post: post._id });
      req.app.get('io').to('user-' + post.author).emit('new-notification');
    }

    const counts = countReactions(post.reactions);
    req.app.get('io').emit('post-reaction', {
      postId: post._id,
      reactions: post.reactions.map(r => ({ user: r.user, type: r.type })),
      counts
    });
    res.json({ ok: true, mine: mine ? mine.type : null, counts });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/like', auth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Not found' });
    const liked = (post.likes || []).some(id => id.equals(req.userId));
    if (liked) {
      post.likes = post.likes.filter(id => !id.equals(req.userId));
      post.reactions = (post.reactions || []).filter(r => !r.user.equals(req.userId));
    } else {
      post.likes.push(req.userId);
      post.reactions = post.reactions || [];
      if (!post.reactions.some(r => r.user.equals(req.userId))) {
        post.reactions.push({ user: req.userId, type: 'like', at: new Date() });
      }
      if (!post.author.equals(req.userId)) {
        await Notification.create({ user: post.author, from: req.userId, type: 'like', post: post._id });
        req.app.get('io').to('user-' + post.author).emit('new-notification');
      }
    }
    await post.save();
    const counts = countReactions(post.reactions);
    req.app.get('io').emit('post-reaction', { postId: post._id, counts });
    res.json({ liked: !liked, likes: post.likes.length, counts });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/comment', auth, async (req, res) => {
  if (!req.body.text || !req.body.text.trim()) return res.status(400).json({ error: 'Empty' });
  const post = await Post.findById(req.params.id);
  if (!post) return res.status(404).json({ error: 'Not found' });
  post.comments.push({ user: req.userId, text: req.body.text.trim() });
  await post.save();
  await post.populate('comments.user', 'name username avatar');
  const comment = post.comments[post.comments.length - 1];
  if (!post.author.equals(req.userId)) {
    await Notification.create({ user: post.author, from: req.userId, type: 'comment', post: post._id, text: req.body.text.trim() });
    req.app.get('io').to('user-' + post.author).emit('new-notification');
  }
  req.app.get('io').emit('post-comment', { postId: post._id, comment });
  res.json(comment);
});

router.post('/:id/save', auth, async (req, res) => {
  const User = require('../models/User');
  const user = await User.findById(req.userId);
  const saved = (user.saved || []).some(id => id.equals(req.params.id));
  if (saved) user.saved = user.saved.filter(id => !id.equals(req.params.id));
  else { user.saved = user.saved || []; user.saved.push(req.params.id); }
  await user.save();
  res.json({ saved: !saved });
});

router.post('/:id/share', auth, async (req, res) => {
  const post = await Post.findByIdAndUpdate(req.params.id, { $inc: { shares: 1 } }, { new: true });
  if (!post) return res.status(404).json({ error: 'Not found' });
  req.app.get('io').emit('post-share', { postId: post._id, shares: post.shares });
  res.json({ shares: post.shares });
});

router.post('/:id/view', auth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Not found' });
    if (post.mediaType !== 'video') return res.json({ ok: true, views: post.views || 0, unique: (post.viewers || []).length });

    // YouTube-style: every play counts
    post.views = (post.views || 0) + 1;

    // Track unique viewers separately
    const already = (post.viewers || []).some(id => id.equals(req.userId));
    if (!already) {
      post.viewers = post.viewers || [];
      post.viewers.push(req.userId);
    }
    await post.save();

    req.app.get('io').emit('post-view', {
      postId: post._id,
      views: post.views,
      unique: (post.viewers || []).length
    });
    res.json({
      ok: true,
      views: post.views || 0,
      unique: (post.viewers || []).length
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* YOUTUBE STYLE VIEW — every play counts */

router.delete('/:id', auth, async (req, res) => {
  const post = await Post.findById(req.params.id);
  if (!post) return res.status(404).json({ error: 'Not found' });
  if (!post.author.equals(req.userId)) return res.status(403).json({ error: 'Not allowed' });
  await post.deleteOne();
  req.app.get('io').emit('post-delete', { postId: req.params.id });
  res.json({ ok: true });
});

module.exports = router;

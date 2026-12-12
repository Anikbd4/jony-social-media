const router = require('express').Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const Post = require('../models/Post');
const multer = require('multer');
const storage = multer.diskStorage({ destination: 'uploads/', filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^\w.-]/g, '_')) });
const upload = multer({ storage, limits: { fileSize: 100 * 1024 * 1024 } });
router.get('/me', auth, async (req, res) => { const user = await User.findById(req.userId).select('-password'); res.json(user); });
router.get('/all', auth, async (req, res) => { const users = await User.find({ _id: { $ne: req.userId } }).select('name username avatar bio followers').limit(20); res.json(users); });
router.get('/search/:q', auth, async (req, res) => { const rx = new RegExp(req.params.q, 'i'); const users = await User.find({ $or: [{ name: rx }, { username: rx }] }).select('name username avatar').limit(10); res.json(users); });
router.get('/:username', async (req, res) => {
  const user = await User.findOne({ username: req.params.username }).select('-password');
  if (!user) return res.status(404).json({ error: 'User not found' });
  const posts = await Post.find({ author: user._id }).sort('-createdAt').populate('author', 'name username avatar').populate('comments.user', 'name username avatar');
  res.json({ user, posts });
});
router.put('/update', auth, upload.fields([{ name: 'avatar', maxCount: 1 }, { name: 'cover', maxCount: 1 }]), async (req, res) => {
  const update = {};
  if (req.body.name) update.name = req.body.name;
  if (req.body.bio !== undefined) update.bio = req.body.bio;
  if (req.body.location) update.location = req.body.location;
  if (req.files?.avatar) update.avatar = '/uploads/' + req.files.avatar[0].filename;
  if (req.files?.cover) update.cover = '/uploads/' + req.files.cover[0].filename;
  const user = await User.findByIdAndUpdate(req.userId, update, { new: true }).select('-password');
  res.json(user);
});
router.post('/:id/follow', auth, async (req, res) => {
  const target = await User.findById(req.params.id);
  const me = await User.findById(req.userId);
  if (!target || !me) return res.status(404).json({ error: 'Not found' });
  if (target._id.equals(me._id)) return res.status(400).json({ error: "You can't follow yourself" });
  const isFollowing = me.following.some(id => id.equals(target._id));
  if (isFollowing) { me.following = me.following.filter(id => !id.equals(target._id)); target.followers = target.followers.filter(id => !id.equals(me._id)); }
  else { me.following.push(target._id); target.followers.push(me._id); }
  await me.save(); await target.save();
  res.json({ following: !isFollowing, followers: target.followers.length });
});
module.exports = router;

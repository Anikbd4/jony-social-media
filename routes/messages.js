const router = require('express').Router();
const auth = require('../middleware/auth');
const Message = require('../models/Message');
const User = require('../models/User');
const multer = require('multer');

const storage = multer.diskStorage({
  destination: 'uploads/',
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^\w.-]/g, '_'))
});
const upload = multer({ storage, limits: { fileSize: 100 * 1024 * 1024 } });

router.get('/conversations', auth, async (req, res) => {
  try {
    const messages = await Message.find({
      $or: [{ sender: req.userId }, { receiver: req.userId }]
    }).sort('-createdAt').limit(500);

    const map = {};
    for (const m of messages) {
      const other = m.sender.equals(req.userId) ? m.receiver : m.sender;
      const key = other.toString();
      if (!map[key]) map[key] = { userId: other, lastMessage: m, unread: 0 };
      if (!m.read && m.receiver.equals(req.userId)) map[key].unread++;
    }
    const list = await Promise.all(Object.values(map).map(async (c) => {
      const user = await User.findById(c.userId).select('name username avatar');
      return { user, lastMessage: c.lastMessage, unread: c.unread };
    }));
    res.json(list);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:userId', auth, async (req, res) => {
  try {
    const messages = await Message.find({
      $or: [
        { sender: req.userId, receiver: req.params.userId },
        { sender: req.params.userId, receiver: req.userId }
      ]
    }).sort('createdAt').limit(500);
    await Message.updateMany(
      { sender: req.params.userId, receiver: req.userId, read: false },
      { $set: { read: true } }
    );
    res.json(messages);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:userId', auth, upload.single('media'), async (req, res) => {
  try {
    const media = req.file ? '/uploads/' + req.file.filename : '';
    let mediaType = 'none';
    if (req.file) mediaType = req.file.mimetype.startsWith('video') ? 'video' : 'image';
    if (!req.body.text && !media) return res.status(400).json({ error: 'Message is empty' });

    const msg = await Message.create({
      sender: req.userId, receiver: req.params.userId,
      text: req.body.text || '', media, mediaType
    });
    const io = req.app.get('io');
    io.to('user-' + req.params.userId).emit('new-message', msg);
    io.to('user-' + req.userId).emit('new-message', msg);
    res.json(msg);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Log a call
router.post('/:userId/call-log', auth, async (req, res) => {
  try {
    const { callType, callStatus, callDuration } = req.body;
    const msg = await Message.create({
      sender: req.userId, receiver: req.params.userId,
      msgType: 'call', callType: callType || 'audio',
      callStatus: callStatus || 'ended', callDuration: callDuration || 0
    });
    const io = req.app.get('io');
    io.to('user-' + req.params.userId).emit('new-message', msg);
    io.to('user-' + req.userId).emit('new-message', msg);
    res.json(msg);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;

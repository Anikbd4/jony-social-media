const router = require('express').Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const Notification = require('../models/Notification');

/* ============ ALL USERS (with friend status) ============ */
router.get('/all', auth, async (req, res) => {
  try {
    const me = await User.findById(req.userId);
    const users = await User.find({ _id: { $ne: req.userId } })
      .select('name username avatar bio friends friendRequests sentRequests')
      .limit(200);

    const list = users.map(u => {
      let status = 'none'; // none | friends | requested | incoming
      if (me.friends.some(id => id.equals(u._id))) status = 'friends';
      else if (me.sentRequests.some(id => id.equals(u._id))) status = 'requested';
      else if (u.friendRequests.some(r => r.from.equals(me._id))) status = 'incoming';
      return {
        _id: u._id,
        name: u.name,
        username: u.username,
        avatar: u.avatar,
        bio: u.bio,
        friendsCount: (u.friends || []).length,
        status
      };
    });
    res.json(list);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ MY FRIENDS ============ */
router.get('/list', auth, async (req, res) => {
  try {
    const me = await User.findById(req.userId).populate('friends', 'name username avatar bio');
    res.json(me.friends || []);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ INCOMING REQUESTS ============ */
router.get('/requests', auth, async (req, res) => {
  try {
    const me = await User.findById(req.userId)
      .populate('friendRequests.from', 'name username avatar bio');
    const list = (me.friendRequests || []).map(r => ({
      _id: r.from._id,
      name: r.from.name,
      username: r.from.username,
      avatar: r.from.avatar,
      bio: r.from.bio,
      at: r.at
    }));
    res.json(list);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ SENT REQUESTS ============ */
router.get('/sent', auth, async (req, res) => {
  try {
    const me = await User.findById(req.userId)
      .populate('sentRequests', 'name username avatar bio');
    res.json(me.sentRequests || []);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ SEND FRIEND REQUEST ============ */
router.post('/request/:userId', auth, async (req, res) => {
  try {
    const target = await User.findById(req.params.userId);
    const me = await User.findById(req.userId);
    if (!target || !me) return res.status(404).json({ error: 'User not found' });
    if (target._id.equals(me._id)) return res.status(400).json({ error: 'Cannot add yourself' });

    if (me.friends.some(id => id.equals(target._id))) {
      return res.status(400).json({ error: 'Already friends' });
    }
    if (me.sentRequests.some(id => id.equals(target._id))) {
      return res.status(400).json({ error: 'Request already sent' });
    }
    if (target.friendRequests.some(r => r.from.equals(me._id))) {
      return res.status(400).json({ error: 'Request already pending' });
    }

    target.friendRequests.push({ from: me._id, at: new Date() });
    me.sentRequests.push(target._id);
    await target.save();
    await me.save();

    await Notification.create({
      user: target._id,
      from: me._id,
      type: 'follow',
      text: 'sent you a friend request'
    });
    req.app.get('io').to('user-' + target._id).emit('new-notification');
    req.app.get('io').to('user-' + target._id).emit('friend-request', {
      from: { _id: me._id, name: me.name, username: me.username, avatar: me.avatar }
    });

    res.json({ ok: true, message: 'Friend request sent', status: 'requested' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ ACCEPT FRIEND REQUEST ============ */
router.post('/accept/:userId', auth, async (req, res) => {
  try {
    const me = await User.findById(req.userId);
    const target = await User.findById(req.params.userId);
    if (!target || !me) return res.status(404).json({ error: 'User not found' });

    me.friendRequests = me.friendRequests.filter(r => !r.from.equals(target._id));
    target.sentRequests = target.sentRequests.filter(id => !id.equals(me._id));

    if (!me.friends.some(id => id.equals(target._id))) me.friends.push(target._id);
    if (!target.friends.some(id => id.equals(me._id))) target.friends.push(me._id);

    await me.save();
    await target.save();

    await Notification.create({
      user: target._id,
      from: me._id,
      type: 'follow',
      text: 'accepted your friend request'
    });
    req.app.get('io').to('user-' + target._id).emit('new-notification');

    res.json({ ok: true, message: 'Friend request accepted', friendsCount: me.friends.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ REJECT FRIEND REQUEST ============ */
router.post('/reject/:userId', auth, async (req, res) => {
  try {
    const me = await User.findById(req.userId);
    const target = await User.findById(req.params.userId);
    if (!target || !me) return res.status(404).json({ error: 'User not found' });

    me.friendRequests = me.friendRequests.filter(r => !r.from.equals(target._id));
    target.sentRequests = target.sentRequests.filter(id => !id.equals(me._id));
    await me.save();
    await target.save();

    res.json({ ok: true, message: 'Friend request rejected' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ UNFRIEND ============ */
router.post('/unfriend/:userId', auth, async (req, res) => {
  try {
    const me = await User.findById(req.userId);
    const target = await User.findById(req.params.userId);
    if (!target || !me) return res.status(404).json({ error: 'User not found' });

    me.friends = me.friends.filter(id => !id.equals(target._id));
    target.friends = target.friends.filter(id => !id.equals(me._id));
    await me.save();
    await target.save();

    res.json({ ok: true, message: 'Unfriended' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ CANCEL SENT REQUEST ============ */
router.post('/cancel/:userId', auth, async (req, res) => {
  try {
    const me = await User.findById(req.userId);
    const target = await User.findById(req.params.userId);
    if (!target || !me) return res.status(404).json({ error: 'User not found' });

    me.sentRequests = me.sentRequests.filter(id => !id.equals(target._id));
    target.friendRequests = target.friendRequests.filter(r => !r.from.equals(me._id));
    await me.save();
    await target.save();

    res.json({ ok: true, message: 'Request cancelled' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;

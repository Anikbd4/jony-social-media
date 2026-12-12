const User = require('../models/User');
module.exports = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ error: 'User not found' });
    if (!user.isAdmin) return res.status(403).json({ error: 'Admin access required' });
    req.adminUser = user;
    next();
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};

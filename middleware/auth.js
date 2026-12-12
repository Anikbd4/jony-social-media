const jwt = require('jsonwebtoken');
module.exports = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No token, authorization denied' });
  try { const data = jwt.verify(token, process.env.JWT_SECRET); req.userId = data.id; next(); }
  catch (e) { res.status(401).json({ error: 'Invalid token' }); }
};

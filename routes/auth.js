const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const OTP = require('../models/OTP');
const { sendOTPEmail } = require('../utils/mailer');

function genCode() { return String(Math.floor(100000 + Math.random() * 900000)); }
function maskEmail(e) {
  const parts = e.split('@');
  if (parts.length < 2) return e;
  return parts[0].slice(0, 2) + '***@' + parts[1];
}

/* ============ SIGNUP STEP 1 ============ */
router.post('/signup/start', async (req, res) => {
  try {
    const { name, username, email, password } = req.body;
    if (!name || !username || !email || !password)
      return res.status(400).json({ error: 'All fields required' });
    if (password.length < 6)
      return res.status(400).json({ error: 'Password must be 6+ characters' });

    const emailLc = email.toLowerCase().trim();
    const userLc = username.toLowerCase().trim();

    const exists = await User.findOne({ $or: [{ email: emailLc }, { username: userLc }] });
    if (exists) {
      if (exists.email === emailLc) return res.status(400).json({ error: 'Email already registered' });
      return res.status(400).json({ error: 'Username already taken' });
    }

    const hash = await bcrypt.hash(password, 10);
    const code = genCode();

    await OTP.deleteMany({ email: emailLc, purpose: 'signup' });
    await OTP.create({
      email: emailLc, code, purpose: 'signup',
      userData: { name: name.trim(), username: userLc, email: emailLc, password: hash },
      expiresAt: new Date(Date.now() + 10 * 60 * 1000)
    });

    const result = await sendOTPEmail(emailLc, code, 'signup');
    res.json({
      ok: true, email: emailLc,
      message: 'Code sent to ' + maskEmail(emailLc),
      dev: result.dev || false
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ SIGNUP STEP 2 ============ */
router.post('/signup/verify', async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ error: 'Email and code required' });
    const emailLc = email.toLowerCase().trim();

    const otp = await OTP.findOne({ email: emailLc, purpose: 'signup' }).sort('-createdAt');
    if (!otp) return res.status(400).json({ error: 'No pending verification. Sign up again.' });
    if (otp.expiresAt < new Date()) {
      await otp.deleteOne();
      return res.status(400).json({ error: 'Code expired. Request new one.' });
    }
    if (otp.attempts >= 5) {
      await otp.deleteOne();
      return res.status(400).json({ error: 'Too many attempts. Sign up again.' });
    }
    if (otp.code !== String(code).trim()) {
      otp.attempts += 1;
      await otp.save();
      return res.status(400).json({ error: 'Invalid code. ' + (5 - otp.attempts) + ' left.' });
    }

    const d = otp.userData;
    const user = await User.create({
      name: d.name, username: d.username, email: d.email, password: d.password
    });
    await otp.deleteOne();

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '30d' });
    res.json({
      token,
      user: { _id: user._id, name: user.name, username: user.username, avatar: user.avatar, isAdmin: user.isAdmin }
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ SIGNUP RESEND ============ */
router.post('/signup/resend', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const emailLc = email.toLowerCase().trim();
    const old = await OTP.findOne({ email: emailLc, purpose: 'signup' }).sort('-createdAt');
    if (!old) return res.status(400).json({ error: 'No pending signup' });

    const code = genCode();
    old.code = code; old.attempts = 0;
    old.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await old.save();
    const result = await sendOTPEmail(emailLc, code, 'signup');
    res.json({ ok: true, dev: result.dev || false });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ LOGIN STEP 1 ============ */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    const id = email.toLowerCase().trim();
    const user = await User.findOne({ $or: [{ email: id }, { username: id }] });
    if (!user) return res.status(400).json({ error: 'User not found' });
    if (user.banned) return res.status(403).json({ error: 'Account banned: ' + (user.banReason || 'Violation') });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json({ error: 'Wrong password' });

    const code = genCode();
    await OTP.deleteMany({ email: user.email, purpose: 'login' });
    await OTP.create({
      email: user.email, code, purpose: 'login', userId: user._id,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000)
    });

    const result = await sendOTPEmail(user.email, code, 'login');
    res.json({
      ok: true, needsOTP: true, email: user.email,
      message: 'Code sent to ' + maskEmail(user.email),
      dev: result.dev || false
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ LOGIN STEP 2 ============ */
router.post('/login/verify', async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ error: 'Email and code required' });
    const emailLc = email.toLowerCase().trim();

    const otp = await OTP.findOne({ email: emailLc, purpose: 'login' }).sort('-createdAt');
    if (!otp) return res.status(400).json({ error: 'No pending login. Sign in again.' });
    if (otp.expiresAt < new Date()) {
      await otp.deleteOne();
      return res.status(400).json({ error: 'Code expired. Sign in again.' });
    }
    if (otp.attempts >= 5) {
      await otp.deleteOne();
      return res.status(400).json({ error: 'Too many attempts. Sign in again.' });
    }
    if (otp.code !== String(code).trim()) {
      otp.attempts += 1;
      await otp.save();
      return res.status(400).json({ error: 'Invalid code. ' + (5 - otp.attempts) + ' left.' });
    }

    const user = await User.findById(otp.userId);
    if (!user) return res.status(400).json({ error: 'User not found' });
    if (user.banned) return res.status(403).json({ error: 'Account banned' });

    await otp.deleteOne();
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '30d' });
    res.json({
      token,
      user: { _id: user._id, name: user.name, username: user.username, avatar: user.avatar, isAdmin: user.isAdmin }
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* ============ LOGIN RESEND ============ */
router.post('/login/resend', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const emailLc = email.toLowerCase().trim();
    const old = await OTP.findOne({ email: emailLc, purpose: 'login' }).sort('-createdAt');
    if (!old) return res.status(400).json({ error: 'No pending login. Sign in again.' });
    const user = await User.findById(old.userId);
    if (!user) return res.status(400).json({ error: 'User not found' });

    const code = genCode();
    old.code = code; old.attempts = 0;
    old.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await old.save();
    const result = await sendOTPEmail(emailLc, code, 'login');
    res.json({ ok: true, dev: result.dev || false });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;

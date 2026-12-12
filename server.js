'use strict';
require('dotenv').config();
const http = require('http');
const express = require('express'), cors = require('cors'), multer = require('multer'), compression = require('compression');
const bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken'), path = require('path');
const fs = require('fs'), crypto = require('crypto'), nodemailer = require('nodemailer');
const setupSocket = require('./socket');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');

const DATA_DIR = process.env.DATA_DIR || __dirname;
try { if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
try { if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true }); } catch (e) {}

const DB_FILE = path.join(DATA_DIR, 'db.json');
class DB {
constructor(f) { this.file = f; this.data = {}; this._lastMtime = 0; this._writeTimer = null; this._dirty = false; this.read();
const flush = () => { try { this._flush(); } catch (e) {} };
process.on('SIGINT', () => { flush(); process.exit(0); });
process.on('SIGTERM', () => { flush(); process.exit(0); });
process.on('exit', flush);
}
read() {
try {
if (!fs.existsSync(this.file)) return;
const mtime = fs.statSync(this.file).mtimeMs;
if (mtime === this._lastMtime) return;
this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
this._lastMtime = mtime;
} catch (e) { this.data = this.data || {}; }
const d = { users: [], posts: [], messages: [], stories: [], notifications: [], pendingUsers: [], twoFactor: [], resetCodes: [] };
for (const k of Object.keys(d)) if (!Array.isArray(this.data[k])) this.data[k] = d[k];
}
write() { this._dirty = true; if (this._writeTimer) return; this._writeTimer = setTimeout(() => { this._writeTimer = null; this._flush(); }, 80); }
_flush() { if (!this._dirty) return; this._dirty = false; try { fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2)); this._lastMtime = fs.statSync(this.file).mtimeMs; } catch (e) { console.error('DB write', e.message); } }
}
const db = new DB(DB_FILE); db.write();

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be set to a random value of at least 32 characters.');
const JWT_2FA_SECRET = process.env.JWT_2FA_SECRET;
if (!JWT_2FA_SECRET || JWT_2FA_SECRET.length < 32) throw new Error('JWT_2FA_SECRET must be set to a random value of at least 32 characters.');
const CODE_TTL = 10 * 60 * 1000, MAX_ATTEMPTS = 5;
const MAX_UPLOAD = 100 * 1024 * 1024;
const MAIL_USER = process.env.MAIL_USER;
const MAIL_PASS = process.env.MAIL_PASS;
const VALID_REACTIONS = ['like', 'love', 'care', 'haha', 'wow', 'sad', 'angry'];

const mailer = MAIL_USER && MAIL_PASS ? nodemailer.createTransport({ service: 'gmail', auth: { user: MAIL_USER, pass: MAIL_PASS } }) : null;
if (mailer) mailer.verify().then(() => console.log('✉️ Mailer ready')).catch(e => console.error('✉️ Mailer:', e.message));
else console.warn('Email is not configured: set MAIL_USER and MAIL_PASS.');

const genCode = () => String(crypto.randomInt(100000, 999999));
function emailHTML(code, purpose) {
const title = purpose === 'signup' ? 'Verify your Qevon account' : 'Your Qevon login code';
return `<!DOCTYPE html><html><body style="font-family:Arial;background:#f5f5f5;padding:40px 20px;margin:0">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden">
<div style="background:linear-gradient(135deg,#facc15,#eab308);padding:32px;text-align:center;color:#0a0a0a"><div style="font-size:32px;font-weight:900;letter-spacing:2px">QEVON</div></div>
<div style="padding:32px"><h2 style="color:#0a0a0a">${title}</h2>
<div style="background:#fef9c3;border:2px dashed #facc15;border-radius:12px;padding:20px;text-align:center">
<div style="font-size:11px;color:#a16207;font-weight:700">YOUR CODE</div>
<div style="font-size:38px;font-weight:900;letter-spacing:8px;color:#a16207;font-family:monospace">${code}</div></div>
<p style="color:#737373;font-size:12px">Expires in 10 minutes.</p></div></div></body></html>`;
}
async function sendCode(to, code, purpose) {
if (!mailer) throw new Error('Email service is not configured');
await mailer.sendMail({ from: `"Qevon" <${MAIL_USER}>`, to, subject: purpose === 'signup' ? 'Qevon — Verify' : 'Qevon — Login code', html: emailHTML(code, purpose) });
}

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(compression({ threshold: 1024, level: 6 }));
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use((req, res, next) => {
if (/\.(html?|js|css)$/i.test(req.path) || req.path === '/' || req.path === '/home') {
res.set('Cache-Control', 'no-store,no-cache,must-revalidate'); res.set('Pragma', 'no-cache'); res.set('Expires', '0');
}
next();
});
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOADS_DIR));

const storage = multer.diskStorage({
destination: (r, f, cb) => cb(null, UPLOADS_DIR),
filename: (r, f, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(f.originalname))
});
const upload = multer({ storage, limits: { fileSize: MAX_UPLOAD } });

const auth = (req, res, next) => {
try {
const t = (req.header('Authorization') || '').replace('Bearer ', '').trim();
if (!t) return res.status(401).json({ error: 'Please login' });
const d = jwt.verify(t, JWT_SECRET); req.userId = d.userId; db.read();
const u = db.data.users.find(x => x.id === req.userId);
if (!u) return res.status(401).json({ error: 'Session invalid' });
next();
} catch (e) { res.status(401).json({ error: 'Session expired' }); }
};

function notify(userId, type, from, postId) {
db.data.notifications.push({ id: Date.now().toString() + Math.random().toString(36).substr(2, 5), userId, type, fromUserId: from, postId: postId || null, read: false, createdAt: new Date().toISOString() });
}
function isUserOnline(u) { return u && u.lastSeen ? (Date.now() - new Date(u.lastSeen).getTime()) / 1000 < 120 : false; }
function sanitize(u) {
if (!u) return null;
return { id: u.id, name: u.name, username: u.username || '', avatar: u.avatar, coverImage: u.coverImage || '', bio: u.bio, occupation: u.occupation || '', education: u.education || '', location: u.location || '', hometown: u.hometown || '', relationship: u.relationship || '', hobbies: u.hobbies || '', website: u.website || '', online: isUserOnline(u), lastSeen: u.lastSeen || null };
}
function genUsername(n, us) {
let b = String(n || 'user').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').substring(0, 20);
if (!b) b = 'user'; let u = b, i = 1; while (us.find(x => x.username === u)) { u = b + i; i++; } return u;
}
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function refreshPostAvatars(posts) {
const umap = {}; db.data.users.forEach(u => { umap[u.id] = { avatar: u.avatar || '', name: u.name || '' }; });
return posts.map(p => { const f = umap[p.userId]; return f ? Object.assign({}, p, { userAvatar: f.avatar, userName: f.name || p.userName }) : p; });
}

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 50, standardHeaders: true, legacyHeaders: false });
const strictLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });

// ═══════════ AUTH ROUTES ═══════════
app.post('/api/register', strictLimiter, async (req, res) => {
try {
const name = String(req.body.name || '').trim(); const email = String(req.body.email || '').trim().toLowerCase(); const pass = String(req.body.password || '');
if (!name || !email || !pass) return res.status(400).json({ error: 'All fields required' });
if (!validEmail(email)) return res.status(400).json({ error: 'Invalid email' });
if (pass.length < 6) return res.status(400).json({ error: 'Password 6+ chars' });
db.read();
if (db.data.users.find(u => u.email === email)) return res.status(400).json({ error: 'Email registered' });
const code = genCode(), hashed = await bcrypt.hash(pass, 10);
db.data.pendingUsers = db.data.pendingUsers.filter(p => p.email !== email);
db.data.pendingUsers.push({ id: Date.now().toString(), name, email, password: hashed, code, expiresAt: Date.now() + CODE_TTL, attempts: 0 });
db.write();
try { await sendCode(email, code, 'signup'); } catch (err) { return res.status(500).json({ error: 'Email failed' }); }
res.json({ pending: true, email });
} catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/register/verify', authLimiter, async (req, res) => {
try {
const email = String(req.body.email || '').trim().toLowerCase(); const code = String(req.body.code || '').trim(); db.read();
const p = db.data.pendingUsers.find(x => x.email === email);
if (!p || Date.now() > p.expiresAt || p.code !== code) return res.status(400).json({ error: 'Invalid/expired code' });
const user = { id: Date.now().toString(), name: p.name, username: genUsername(p.name, db.data.users), email: p.email, password: p.password, avatar: '', coverImage: '', bio: 'New on Qevon!', occupation: '', education: '', location: '', hometown: '', relationship: '', hobbies: '', website: '', friends: [], friendRequests: [], sentRequests: [], savedPosts: [], online: true, lastSeen: new Date().toISOString(), createdAt: new Date().toISOString() };
db.data.users.push(user); db.data.pendingUsers = db.data.pendingUsers.filter(x => x.email !== email); db.write();
const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '30d' });
res.json({ token, user: sanitize(user) });
} catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/login', authLimiter, async (req, res) => {
try {
const email = String(req.body.email || '').trim().toLowerCase(); const pass = String(req.body.password || ''); db.read();
const user = db.data.users.find(u => u.email === email);
if (!user || !await bcrypt.compare(pass, user.password)) return res.status(400).json({ error: 'Invalid credentials' });
const code = genCode(); const tempToken = jwt.sign({ userId: user.id, purpose: '2fa' }, JWT_2FA_SECRET, { expiresIn: '10m' });
db.data.twoFactor = db.data.twoFactor.filter(t => t.userId !== user.id); db.data.twoFactor.push({ userId: user.id, code, expiresAt: Date.now() + CODE_TTL, attempts: 0 }); db.write();
try { await sendCode(user.email, code, 'login'); } catch (err) { return res.status(500).json({ error: 'Email failed' }); }
res.json({ twoFactor: true, email: user.email, tempToken });
} catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/login/verify', authLimiter, async (req, res) => {
try {
const tempToken = String(req.body.tempToken || ''); const code = String(req.body.code || '').trim(); let payload;
try { payload = jwt.verify(tempToken, JWT_2FA_SECRET); } catch { return res.status(400).json({ error: 'Session expired' }); }
db.read(); const rec = db.data.twoFactor.find(t => t.userId === payload.userId);
if (!rec || Date.now() > rec.expiresAt || rec.code !== code) return res.status(400).json({ error: 'Invalid code' });
const user = db.data.users.find(u => u.id === payload.userId); user.online = true; user.lastSeen = new Date().toISOString();
db.data.twoFactor = db.data.twoFactor.filter(t => t.userId !== user.id); db.write();
const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '30d' });
res.json({ token, user: sanitize(user) });
} catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/logout', auth, (req, res) => {
try { const u = db.data.users.find(x => x.id === req.userId); if (u) { u.online = false; u.lastSeen = new Date().toISOString(); db.write(); } res.json({ success: true }); } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ═══════════ ME ROUTES ═══════════
app.post('/api/me/heartbeat', auth, (req, res) => {
try { db.read(); const u = db.data.users.find(x => x.id === req.userId); if (u) { u.lastSeen = new Date().toISOString(); u.online = true; db.write(); } res.json({ ok: true }); } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.get('/api/me', auth, (req, res) => {
try { const u = db.data.users.find(x => x.id === req.userId); if (!u) return res.status(401).json({ error: 'Invalid' });
const postCount = db.data.posts.filter(p => p.userId === u.id).length;
res.json({ ...sanitize(u), email: u.email, friends: u.friends || [], friendRequests: u.friendRequests || [], sentRequests: u.sentRequests || [], savedPosts: u.savedPosts || [], postCount, createdAt: u.createdAt });
} catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.put('/api/me', auth, upload.single('avatar'), (req, res) => {
try { const u = db.data.users.find(x => x.id === req.userId); if (!u) return res.status(401).json({ error: 'Invalid' });
if (req.body.name && req.body.name.trim()) u.name = req.body.name.trim();
['bio', 'occupation', 'education', 'location', 'hometown', 'relationship', 'hobbies', 'website'].forEach(k => { if (req.body[k] !== undefined) u[k] = req.body[k]; });
if (req.file) { u.avatar = '/uploads/' + req.file.filename; db.data.posts.forEach(p => { if (p.userId === u.id) { p.userAvatar = u.avatar; p.userName = u.name; } }); }
db.write();
res.json({ ...sanitize(u), email: u.email, friends: u.friends || [], friendRequests: u.friendRequests || [], sentRequests: u.sentRequests || [], savedPosts: u.savedPosts || [] });
} catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.put('/api/me/cover', auth, upload.single('cover'), (req, res) => {
try { if (!req.file) return res.status(400).json({ error: 'No image' }); const u = db.data.users.find(x => x.id === req.userId); u.coverImage = '/uploads/' + req.file.filename; db.write(); res.json({ coverImage: u.coverImage }); } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ═══════════ POSTS ROUTES ═══════════
app.get('/api/posts', auth, (req, res) => {
try { db.read(); let posts = db.data.posts.slice(); const me = db.data.users.find(u => u.id === req.userId); const __umap = {};
db.data.users.forEach(u => { __umap[u.id] = { avatar: u.avatar || '', name: u.name || '' }; });
posts = posts.map(p => { var f = __umap[p.userId]; return f ? Object.assign({}, p, { userAvatar: f.avatar, userName: f.name || p.userName }) : p; });
const filter = req.query.filter; const myFriends = me ? (me.friends || []) : [];
if (filter === 'mine' && me) { posts = posts.filter(p => p.userId === me.id); }
else if (filter === 'friends' && me) { posts = posts.filter(p => myFriends.includes(p.userId)); }
else { posts = posts.filter(p => { if (p.privacy === 'friends') { return me && (p.userId === me.id || myFriends.includes(p.userId)); } return true; }); }
posts.sort((a, b) => { if (a.pinned && !b.pinned) return -1; if (!a.pinned && b.pinned) return 1; return new Date(b.createdAt) - new Date(a.createdAt); });
res.json(posts);
} catch (e) { res.status(500).json({ error: 'Failed' }); }
});

app.get('/api/posts/:id', auth, (req, res) => {
try { db.read(); const p = db.data.posts.find(x => x.id === req.params.id); if (!p) return res.status(404).json({ error: 'Not found' });
const owner = db.data.users.find(u => u.id === p.userId);
res.json(owner ? Object.assign({}, p, { userAvatar: owner.avatar || '', userName: owner.name || p.userName }) : p);
} catch (e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/posts', auth, upload.single('media'), (req, res) => {
try { db.read(); const u = db.data.users.find(x => x.id === req.userId);
const post = { id: Date.now().toString(), userId: req.userId, userName: u.name || '', userAvatar: u.avatar || '', text: req.body.text || '', privacy: (req.body.privacy === 'friends' ? 'friends' : 'public'), bgColor: (req.body.bgColor || '').substring(0, 120), media: req.file ? '/uploads/' + req.file.filename : '', mediaType: req.file ? (req.file.mimetype.startsWith('video') ? 'video' : 'image') : '', reactions: {}, comments: [], shares: 0, pinned: false, createdAt: new Date().toISOString() };
db.data.posts.unshift(post); db.write(); res.json(post);
} catch (e) { res.status(500).json({ error: 'Failed' }); }
});

app.post('/api/posts/:id/react', auth, (req, res) => {
try { db.read(); const p = db.data.posts.find(x => x.id === req.params.id); if (!p) return res.status(404).json({ error: 'Not found' });
p.reactions = p.reactions || {}; const type = String(req.body.type || '');
if (!VALID_REACTIONS.includes(type)) return res.status(400).json({ error: 'Invalid' });
if (p.reactions[req.userId] === type) delete p.reactions[req.userId];
else { p.reactions[req.userId] = type; if (p.userId !== req.userId) notify(p.userId, 'reaction', req.userId, p.id); }
db.write(); const counts = {}; Object.values(p.reactions).forEach(t => counts[t] = (counts[t] || 0) + 1);
res.json({ reactions: p.reactions, counts, myReaction: p.reactions[req.userId] || null });
} catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.post('/api/posts/:id/comment', auth, (req, res) => {
try { db.read(); const p = db.data.posts.find(x => x.id === req.params.id); if (!p) return res.status(404).json({ error: 'Not found' });
if (!req.body.text || !req.body.text.trim()) return res.status(400).json({ error: 'Empty' });
const u = db.data.users.find(x => x.id === req.userId);
const c = { id: Date.now().toString(), userId: req.userId, userName: u.name, userAvatar: u.avatar, text: req.body.text.trim(), createdAt: new Date().toISOString() };
p.comments = p.comments || []; p.comments.push(c); if (p.userId !== req.userId) notify(p.userId, 'comment', req.userId, p.id); db.write(); res.json(c);
} catch (e) { res.status(500).json({ error: 'Error' }); }
});

// ═══════════ OTHER ESSENTIAL ROUTES (Search, Friends, Stories, Messages) ═══════════
app.get('/api/search', auth, (req, res) => {
try { db.read(); const q = String(req.query.q || '').trim().toLowerCase(); if(!q) return res.json({users:[],posts:[]});
const users = db.data.users.filter(u => u.name.toLowerCase().includes(q) || (u.username||'').includes(q)).map(sanitize);
const posts = db.data.posts.filter(p => (p.text||'').toLowerCase().includes(q));
res.json({ users, posts });
} catch(e){ res.status(500).json({error:'Error'}); }
});

app.get('/api/friends/data', auth, (req, res) => {
try { db.read(); const me = db.data.users.find(u => u.id === req.userId); const all = db.data.users;
res.json({ myFriends: all.filter(u => me.friends.includes(u.id)).map(sanitize), requests: all.filter(u => me.friendRequests.includes(u.id)).map(sanitize), sentRequests: all.filter(u => me.sentRequests.includes(u.id)).map(sanitize), suggestions: all.filter(u => u.id !== me.id && !me.friends.includes(u.id) && !me.friendRequests.includes(u.id) && !me.sentRequests.includes(u.id)).map(sanitize) });
} catch(e){ res.status(500).json({error:'Error'}); }
});

app.post('/api/friends/request/:id', auth, (req, res) => {
try { db.read(); const t = db.data.users.find(u => u.id === req.params.id); const me = db.data.users.find(u => u.id === req.userId);
if (!t || t.id === me.id) return res.status(400).json({ error: 'Invalid' });
t.friendRequests = t.friendRequests || []; me.sentRequests = me.sentRequests || [];
t.friendRequests.push(me.id); me.sentRequests.push(t.id); notify(t.id, 'friend_request', me.id); db.write(); res.json({ success: true });
} catch(e){ res.status(500).json({error:'Error'}); }
});

app.post('/api/friends/accept/:id', auth, (req, res) => {
try { db.read(); const me = db.data.users.find(u => u.id === req.userId); const r = db.data.users.find(u => u.id === req.params.id);
me.friendRequests = me.friendRequests.filter(id => id !== r.id); me.friends.push(r.id); r.friends.push(me.id); db.write(); res.json({ success: true });
} catch(e){ res.status(500).json({error:'Error'}); }
});

app.post('/api/stories', auth, upload.single('media'), (req, res) => {
try { db.read(); if (!req.file) return res.status(400).json({ error: 'No media' });
const u = db.data.users.find(x => x.id === req.userId);
const story = { id: Date.now().toString(), userId: req.userId, userName: u.name, userAvatar: u.avatar, media: '/uploads/' + req.file.filename, mediaType: req.file.mimetype.startsWith('video') ? 'video' : 'image', reactions: {}, views: {}, createdAt: new Date().toISOString() };
db.data.stories.push(story); db.write(); res.json(story);
} catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.get('/api/stories', (req, res) => {
try { db.read(); const cut = Date.now() - 86400000; const active = db.data.stories.filter(s => new Date(s.createdAt).getTime() > cut);
const umap = {}; db.data.users.forEach(u => { umap[u.id] = { avatar: u.avatar || '', name: u.name || '' }; });
res.json(active.map(s => { const f = umap[s.userId]; return f ? Object.assign({}, s, { userAvatar: f.avatar, userName: f.name || s.userName }) : s; }));
} catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.get('/api/messages/:friendId', auth, (req, res) => {
try { db.read(); res.json(db.data.messages.filter(m => (m.senderId === req.userId && m.receiverId === req.params.friendId) || (m.senderId === req.params.friendId && m.receiverId === req.userId))); } catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.post('/api/messages/:friendId', auth, upload.single('media'), (req, res) => {
try { db.read(); const text = (req.body.text || '').trim(); if (!text && !req.file) return res.status(400).json({ error: 'Empty' });
const m = { id: Date.now().toString(), senderId: req.userId, receiverId: req.params.friendId, text, media: req.file ? '/uploads/' + req.file.filename : '', mediaType: req.file ? (req.file.mimetype.startsWith('audio') ? 'audio' : (req.file.mimetype.startsWith('video') ? 'video' : 'image')) : '', read: false, createdAt: new Date().toISOString() };
db.data.messages.push(m); db.write(); res.json(m);
} catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.get('/api/conversations/list', auth, (req, res) => {
try { db.read(); const conv = {}; db.data.messages.forEach(m => { if (m.senderId === req.userId || m.receiverId === req.userId) { const oid = m.senderId === req.userId ? m.receiverId : m.senderId; if (!conv[oid] || new Date(m.createdAt) > new Date(conv[oid].last.createdAt)) conv[oid] = { last: m, unread: 0 }; } });
db.data.messages.forEach(m => { if (m.receiverId === req.userId && !m.read && conv[m.senderId]) conv[m.senderId].unread++; });
const list = Object.entries(conv).map(([uid, d]) => { const u = db.data.users.find(x => x.id === uid); return { user: u ? sanitize(u) : null, lastMessage: d.last, unreadCount: d.unread }; }).filter(c => c.user).sort((a, b) => new Date(b.lastMessage.createdAt) - new Date(a.lastMessage.createdAt));
res.json(list);
} catch (e) { res.status(500).json({ error: 'Error' }); }
});

app.get('/api/health', (req, res) => { res.json({ ok: true, version: '20.0' }); });
app.get('/home', (req, res) => { res.sendFile(path.join(__dirname, 'public', 'index.html')); });

const httpServer = http.createServer(app);
setupSocket(httpServer, { db, jwt, JWT_SECRET, sanitize });
httpServer.listen(PORT, '0.0.0.0', () => {
console.log('\n🚀 Qevon → http://localhost:' + PORT);
});

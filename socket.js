'use strict';
const { Server } = require('socket.io');
module.exports = function setupSocket(httpServer, opts) {
const { db, jwt, JWT_SECRET } = opts;
const io = new Server(httpServer, { cors: { origin: '*', methods: ['GET', 'POST'] }, maxHttpBufferSize: 5e7 });
const onlineUsers = new Map();

io.use((socket, next) => {
try {
const token = (socket.handshake.auth && socket.handshake.auth.token) || (socket.handshake.query && socket.handshake.query.token);
if (!token) return next(new Error('No token'));
const d = jwt.verify(token, JWT_SECRET); socket.userId = d.userId; next();
} catch (e) { next(new Error('Auth failed')); }
});

io.on('connection', (socket) => {
const uid = socket.userId;
if (!onlineUsers.has(uid)) onlineUsers.set(uid, new Set());
onlineUsers.get(uid).add(socket.id);
socket.join('user:' + uid);

try { db.read(); const u = db.data.users.find(x => x.id === uid); if (u) { u.online = true; u.lastSeen = new Date().toISOString(); db.write(); } } catch (e) {}

socket.on('disconnect', () => {
const set = onlineUsers.get(uid);
if (set) {
set.delete(socket.id);
if (set.size === 0) {
onlineUsers.delete(uid);
try { db.read(); const u = db.data.users.find(x => x.id === uid); if (u) { u.online = false; u.lastSeen = new Date().toISOString(); db.write(); } } catch (e) {}
}
}
});

socket.on('chat:send', (data, ack) => {
try {
db.read(); const { receiverId, text, media, mediaType } = data || {};
if (!receiverId || (!text && !media)) return ack && ack({ ok: false, error: 'Empty' });
const m = { id: Date.now().toString() + Math.random().toString(36).substr(2, 5), senderId: uid, receiverId, text: String(text || '').slice(0, 20000), media: media || '', mediaType: mediaType || '', read: false, createdAt: new Date().toISOString() };
db.data.messages.push(m); db.write();
io.to('user:' + receiverId).emit('chat:new', m);
if (ack) ack({ ok: true, message: m });
} catch (e) { if (ack) ack({ ok: false, error: e.message }); }
});

socket.on('chat:read', (data) => {
try {
const { friendId } = data || {}; if (!friendId) return;
db.read(); let changed = false;
db.data.messages.forEach(m => { if (m.senderId === friendId && m.receiverId === uid && !m.read) { m.read = true; changed = true; } });
if (changed) { db.write(); io.to('user:' + friendId).emit('chat:read', { byUserId: uid }); }
} catch (e) {}
});
});
return io;
};

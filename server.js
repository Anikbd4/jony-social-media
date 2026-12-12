require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 1e8 });

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '60mb' }));
app.use(express.urlencoded({ extended: true, limit: '60mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname, 'public')));
app.set('io', io);

app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/posts', require('./routes/posts'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/stories', require('./routes/stories'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/friends', require('./routes/friends'));

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'Anik' }));

const onlineUsers = new Map();
io.on('connection', (socket) => {
  socket.on('authenticate', (userId) => {
    if (!userId) return;
    socket.userId = userId;
    socket.join('user-' + userId);
    onlineUsers.set(userId, socket.id);
    io.emit('online-users', Array.from(onlineUsers.keys()));
  });

  socket.on('disconnect', () => {
    if (socket.userId) {
      onlineUsers.delete(socket.userId);
      io.emit('online-users', Array.from(onlineUsers.keys()));
    }
  });

  // Chat
  socket.on('typing', ({ to, from }) => io.to('user-' + to).emit('user-typing', { from }));
  socket.on('stop-typing', ({ to }) => io.to('user-' + to).emit('user-stopped-typing'));

  // WebRTC
  socket.on('call-user', (d) => io.to('user-' + d.to).emit('incoming-call', d));
  socket.on('call-answer', (d) => io.to('user-' + d.to).emit('call-answered', d));
  socket.on('ice-candidate', (d) => io.to('user-' + d.to).emit('ice-candidate', d));
  socket.on('call-reject', (d) => io.to('user-' + d.to).emit('call-rejected', d));
  socket.on('call-end', (d) => io.to('user-' + d.to).emit('call-ended', d));
});


// ============ STORY CLEANUP ============
setInterval(async () => {
  try {
    const Story = require('./models/Story');
    const result = await Story.deleteMany({ expiresAt: { $lte: new Date() } });
    if (result.deletedCount > 0) console.log('🧹 Cleaned ' + result.deletedCount + ' expired stories');
  } catch (e) { console.error('Cleanup error:', e.message); }
}, 10 * 60 * 1000);

const PORT = process.env.PORT || 3000;
if (!process.env.MONGO_URI) {
  console.error('Startup failed: MONGO_URI environment variable is required.');
  process.exit(1);
}
mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB Connected');
    server.listen(PORT, '0.0.0.0', () => console.log('Anik running -> http://localhost:' + PORT));
  })
  .catch(err => console.error('DB Error:', err.message));

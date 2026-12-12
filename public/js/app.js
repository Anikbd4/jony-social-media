/* =====================================================
   ANIK — App Logic v3 (GitHub Theme, Full Rewrite)
   ===================================================== */
'use strict';

const API = '/api';
let token = localStorage.getItem('anik_token') || '';
let me = null;
let socket = null;
let pickedFiles = [];
let currentChatUser = null;
let chatAttachFile = null;
let chatBadgeCount = 0;
let onlineUsers = new Set();
let stories = [];
let currentStoryIdx = 0;
let renderedMsgIds = new Set();
let renderedPostIds = new Set();

/* WebRTC */
let pc = null, localStream = null;
let callState = 'idle', callPeerId = null, callPeerName = '', callPeerAvatar = '';
let callType = 'audio', callStartTime = 0, isCaller = false;
let pendingIce = [], callTimer = null;
const ICE = { iceServers: [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
]};

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

function esc(s='') {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function ago(d) {
  const s = Math.floor((Date.now() - new Date(d)) / 1000);
  if (s < 60) return s + 's';
  const m = Math.floor(s/60); if (m < 60) return m + 'm';
  const h = Math.floor(m/60); if (h < 24) return h + 'h';
  const dd = Math.floor(h/24); if (dd < 7) return dd + 'd';
  return new Date(d).toLocaleDateString('en-GB', {day:'numeric',month:'short'});
}
function clk(d) { return new Date(d).toLocaleTimeString('en-GB', {hour:'2-digit',minute:'2-digit'}); }
function fmtDur(sec) { const m = Math.floor(sec/60), s = sec%60; return m + ':' + String(s).padStart(2,'0'); }
function av(u, size=40) {
  if (u && u.avatar) return `<img src="${u.avatar}" class="avatar" style="width:${size}px;height:${size}px"/>`;
  const ini = (u && u.name ? u.name : '?').trim().split(/\s+/).map(w => w[0]).slice(0,2).join('').toUpperCase();
  return `<div class="avatar-fb" style="width:${size}px;height:${size}px;font-size:${Math.round(size*0.4)}px">${ini}</div>`;
}
function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.classList.add('hidden'), 2500);
}
async function api(path, opts={}) {
  const headers = opts.headers || {};
  if (token) headers['Authorization'] = 'Bearer ' + token;
  if (opts.body && !(opts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(API + path, {...opts, headers});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Error');
  return data;
}

window.logout = function() {
  if (confirm('Log out of Anik?')) {
    localStorage.removeItem('anik_token');
    if (socket) socket.disconnect();
    location.reload();
  }
};

/* ---------- AUTH ---------- */
function bindAuth() {
  const tl = $('#tabLogin');
  const tr = $('#tabRegister');
  if (tl) tl.onclick = () => {
    tl.classList.add('active'); tr.classList.remove('active');
    $('#loginForm').classList.remove('hidden');
    $('#registerForm').classList.add('hidden');
    $('#authMsg').textContent = '';
  };
  if (tr) tr.onclick = () => {
    tr.classList.add('active'); tl.classList.remove('active');
    $('#registerForm').classList.remove('hidden');
    $('#loginForm').classList.add('hidden');
    $('#authMsg').textContent = '';
  };
  const lf = $('#loginForm');
  if (lf) lf.onsubmit = async (e) => {
    e.preventDefault();
    $('#authMsg').textContent = 'Signing in...';
    try {
      const d = await api('/auth/login', {method:'POST', body: {
        email: $('#loginId').value, password: $('#loginPass').value
      }});
      token = d.token; localStorage.setItem('anik_token', token); me = d.user; startApp();
    } catch (err) { $('#authMsg').textContent = err.message; }
  };
  const rf = $('#registerForm');
  if (rf) rf.onsubmit = async (e) => {
    e.preventDefault();
    $('#authMsg').textContent = 'Creating...';
    try {
      const d = await api('/auth/register', {method:'POST', body: {
        name: $('#regName').value, username: $('#regUser').value,
        email: $('#regEmail').value, password: $('#regPass').value
      }});
      token = d.token; localStorage.setItem('anik_token', token); me = d.user;
      toast('Welcome to Anik!'); startApp();
    } catch (err) { $('#authMsg').textContent = err.message; }
  };
}

async function boot() {
  bindAuth();
  if (!token) return showAuth();
  try { me = await api('/users/me'); startApp(); }
  catch { token=''; localStorage.removeItem('anik_token'); showAuth(); }
}
function showAuth() {
  const a = $('#authScreen'), b = $('#app');
  if (a) a.classList.remove('hidden');
  if (b) b.classList.add('hidden');
}
function startApp() {
  const a = $('#authScreen'), b = $('#app');
  if (a) a.classList.add('hidden');
  if (b) b.classList.remove('hidden');
  renderMeChip(); initSocket(); loadNotifs();
  window.addEventListener('hashchange', route);
  route();
}

/* ---------- THEME ---------- */
const savedTheme = localStorage.getItem('anik_theme');
if (savedTheme === 'light') document.body.classList.add('light-force');
function updateThemeIcon() {
  const btn = $('#themeBtn'); if (!btn) return;
  const i = btn.querySelector('i'); if (!i) return;
  const isDark = !document.body.classList.contains('light-force');
  i.className = isDark ? 'fa-solid fa-sun' : 'fa-regular fa-moon';
}
updateThemeIcon();
const themeBtnEl = $('#themeBtn');
if (themeBtnEl) themeBtnEl.onclick = () => {
  document.body.classList.toggle('light-force');
  localStorage.setItem('anik_theme', document.body.classList.contains('light-force') ? 'light' : 'dark');
  updateThemeIcon();
};

/* ---------- ME / MENU ---------- */
function renderMeChip() {
  const chip = $('#meChip'); if (!chip) return;
  chip.innerHTML = av(me, 34);
  chip.onclick = (e) => {
    e.stopPropagation();
    const um = $('#userMenu');
    if (um) um.classList.toggle('hidden');
    const np = $('#notifPanel'); if (np) np.classList.add('hidden');
  };
  const mn = $('#menuName'); if (mn) mn.textContent = me.name;
  const mh = $('#menuHandle'); if (mh) mh.textContent = '@' + me.username;
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('#meChip')) {
    const um = $('#userMenu'); if (um) um.classList.add('hidden');
  }
  if (!e.target.closest('#notifBtn') && !e.target.closest('#notifPanel')) {
    const np = $('#notifPanel'); if (np) np.classList.add('hidden');
  }
  if (!e.target.closest('.nav-search')) {
    const sr = $('#searchResults'); if (sr) sr.classList.add('hidden');
  }
});

/* ---------- SOCKET ---------- */
function initSocket() {
  if (typeof io === 'undefined') return;
  socket = io();
  socket.emit('authenticate', me._id);
  socket.on('online-users', ids => { onlineUsers = new Set(ids); });

  socket.on('new-message', msg => {
    const otherId = msg.sender === me._id ? msg.receiver : msg.sender;
    if (currentView === 'chat' && currentChatUser && currentChatUser._id === otherId) {
      appendMsg(msg);
    } else if (msg.receiver === me._id) {
      bumpChat(1);
    }
  });
  socket.on('new-post', p => {
    if (currentView === 'home' && p.author._id !== me._id) {
      const l = $('#feedList');
      if (l && !l.querySelector('.empty-state') && !renderedPostIds.has(p._id)) {
        renderedPostIds.add(p._id);
        l.insertAdjacentHTML('afterbegin', renderPost(p));
        bindPosts();
      }
    }
  });
  socket.on('new-story', () => { if (currentView === 'home') loadStories(); });
  socket.on('post-like', ({postId, likes}) => {
    const el = document.querySelector(`[data-stat="likes"][data-id="${postId}"]`);
    if (el) el.textContent = likes;
  });
  socket.on('post-share', ({postId, shares}) => {
    const el = document.querySelector(`[data-stat="shares"][data-id="${postId}"]`);
    if (el) el.textContent = shares;
  });
  socket.on('post-delete', ({postId}) => {
    document.querySelector(`[data-post="${postId}"]`)?.remove();
    renderedPostIds.delete(postId);
  });
  socket.on('post-comment', ({postId, comment}) => {
    const box = document.querySelector(`[data-comments="${postId}"]`);
    if (box) {
      box.insertAdjacentHTML('beforeend', renderComment(comment));
      const cnt = document.querySelector(`[data-stat="comments"][data-id="${postId}"]`);
      if (cnt) cnt.textContent = (+cnt.textContent) + 1;
    }
  });
  socket.on('new-notification', () => { loadNotifs(); toast('New notification'); });
  socket.on('user-typing', ({from}) => {
    if (currentChatUser && currentChatUser._id === from) {
      const body = $('#chatBody'); if (!body) return;
      body.querySelector('.msg-typing-wrap')?.remove();
      body.insertAdjacentHTML('beforeend', `<div class="msg them msg-typing-wrap"><div class="msg-typing"><span></span><span></span><span></span></div></div>`);
      body.scrollTop = body.scrollHeight;
    }
  });
  socket.on('user-stopped-typing', () => { document.querySelector('.msg-typing-wrap')?.remove(); });

  /* WebRTC */
  socket.on('incoming-call', d => {
    if (callState !== 'idle') { socket.emit('call-reject', {to:d.from}); return; }
    callPeerId = d.from; callPeerName = d.fromName; callPeerAvatar = d.fromAvatar;
    callType = d.type; isCaller = false;
    showIncoming(d.from, d.fromName, d.fromAvatar, d.type, d.offer);
  });
  socket.on('call-answered', async ({answer}) => {
    if (!pc) return;
    await pc.setRemoteDescription(new RTCSessionDescription(answer));
    for (const c of pendingIce) try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch(e){}
    pendingIce = [];
    callState = 'active'; callStartTime = Date.now();
    $('#callStatus').textContent = 'Connected';
    startTimer();
  });
  socket.on('ice-candidate', async ({candidate}) => {
    if (!pc) { pendingIce.push(candidate); return; }
    try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch(e) { pendingIce.push(candidate); }
  });
  socket.on('call-rejected', () => { toast('Call declined'); cleanup(); });
  socket.on('call-ended', () => {
    if (callState === 'active' && isCaller) logCall('ended', Math.floor((Date.now()-callStartTime)/1000));
    toast('Call ended'); cleanup();
  });
}
function bumpChat(d) {
  chatBadgeCount += d;
  const b = $('#chatBadge'); if (!b) return;
  if (chatBadgeCount > 0) { b.textContent = chatBadgeCount; b.classList.remove('hidden'); }
  else b.classList.add('hidden');
}

/* ---------- ROUTER ---------- */
let currentView = 'home';
function route() {
  const h = location.hash || '#/';
  $$('.bn').forEach(n => n.classList.remove('active'));
  const bb = $('#backBtn'); if (bb) bb.classList.add('hidden');
  const nt = $('#navTitle'); if (nt) nt.textContent = 'Anik';
  currentChatUser = null;
  const ma = $('#mainArea'); if (ma) ma.classList.remove('no-bottom');

  if (h.startsWith('#/chat/')) {
    currentView = 'chat';
    $('[data-nav="chat"]')?.classList.add('active');
    openChat(h.replace('#/chat/', ''));
  } else if (h === '#/chat') {
    currentView = 'chat';
    $('[data-nav="chat"]')?.classList.add('active');
    renderChatList();
  } else if (h === '#/create') {
    currentView = 'create';
    $('[data-nav="create"]')?.classList.add('active');
    renderHome(true);
  } else if (h === '#/friends') {
    currentView = 'friends';
    $('[data-nav="friends"]')?.classList.add('active');
    renderFriends();
  } else if (h === '#/saved') {
    currentView = 'saved';
    renderSaved();
  } else if (h === '#/settings') {
    currentView = 'settings';
    renderSettings();
  } else if (h.startsWith('#/u/')) {
    currentView = 'profile';
    renderProfile(h.replace('#/u/', ''), false);
  } else if (h === '#/profile') {
    currentView = 'profile';
    $('[data-nav="profile"]')?.classList.add('active');
    renderProfile(me.username, true);
  } else if (h === '#/explore') {
    currentView = 'explore';
    $('[data-nav="explore"]')?.classList.add('active');
    renderExplore();
  } else {
    currentView = 'home';
    $('[data-nav="home"]')?.classList.add('active');
    renderHome();
  }
}

/* ---------- HOME FEED ---------- */
async function renderHome(focusComposer=false) {
  renderedPostIds.clear();
  const ma = $('#mainArea'); if (!ma) return;
  ma.innerHTML = `
    <div class="feed-wrap">
      <div class="stories-bar" id="storiesBar"></div>
      ${composerHtml()}
      <div class="feed-list" id="feedList">${skeletonPosts(2)}</div>
    </div>`;
  bindComposer();
  loadStories();
  if (focusComposer) setTimeout(() => $('#postText')?.focus(), 120);
  try {
    const posts = await api('/posts/feed');
    const l = $('#feedList');
    if (!posts.length) {
      l.innerHTML = `<div class="empty-state"><i class="fa-regular fa-images"></i><h3>No posts yet</h3><p>Be the first to share something.</p></div>`;
      return;
    }
    l.innerHTML = posts.map(p => { renderedPostIds.add(p._id); return renderPost(p); }).join('');
    bindPosts();
  } catch (e) {
    $('#feedList').innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

function skeletonPosts(n) {
  return Array(n).fill(0).map(() => `
    <div class="skeleton-post">
      <div class="sk-head"><div class="sk-circle"></div><div style="flex:1"><div class="sk-line w40"></div><div class="sk-line w25 small"></div></div></div>
      <div class="sk-line w90"></div>
      <div class="sk-line w60"></div>
      <div class="sk-img"></div>
    </div>`).join('');
}

async function loadStories() {
  try {
    stories = await api('/stories');
    const bar = $('#storiesBar'); if (!bar) return;
    let html = `<div class="story-item" id="addStory">
      <div class="story-ring add-new">${av(me, 60)}</div>
      <div class="story-name">You</div>
    </div>`;
    const seen = {};
    stories.forEach((s, i) => {
      if (s.author._id === me._id) return;
      if (seen[s.author._id]) return;
      seen[s.author._id] = true;
      html += `<div class="story-item" data-story-idx="${i}">
        <div class="story-ring">${av(s.author, 60)}</div>
        <div class="story-name">${esc(s.author.name.split(' ')[0])}</div>
      </div>`;
    });
    bar.innerHTML = html;
    $('#addStory').onclick = openAddStory;
    bar.querySelectorAll('[data-story-idx]').forEach(el => {
      el.onclick = () => openStoryViewer(+el.dataset.storyIdx);
    });
  } catch(e) {}
}

function composerHtml() {
  return `<div class="composer">
    <div class="composer-top">
      ${av(me, 42)}
      <textarea id="postText" placeholder="Share your thoughts..." rows="1"></textarea>
    </div>
    <div id="previewGrid" class="preview-grid"></div>
    <div class="composer-actions">
      <div class="media-btns">
        <button class="media-btn" id="pickImage"><i class="fa-regular fa-image"></i> Photo</button>
        <button class="media-btn" id="pickVideo"><i class="fa-solid fa-video"></i> Video</button>
      </div>
      <button class="post-btn" id="publishBtn" disabled>Post</button>
    </div>
    <input type="file" id="fileImage" accept="image/*" multiple hidden/>
    <input type="file" id="fileVideo" accept="video/*" multiple hidden/>
  </div>`;
}

function bindComposer() {
  pickedFiles = [];
  const grid = $('#previewGrid');
  const ta = $('#postText');
  const btn = $('#publishBtn');
  if (!ta || !btn) return;
  const checkBtn = () => { btn.disabled = !(ta.value.trim().length > 0 || pickedFiles.length > 0); };
  ta.oninput = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
    checkBtn();
  };
  const rp = () => {
    if (!grid) return;
    grid.innerHTML = pickedFiles.map((f, i) => {
      const u = URL.createObjectURL(f);
      const v = f.type.startsWith('video');
      return `<div class="preview-item">${v ? `<video src="${u}" muted></video>` : `<img src="${u}"/>`}<button class="rm" data-i="${i}"><i class="fa-solid fa-xmark"></i></button></div>`;
    }).join('');
    grid.querySelectorAll('.rm').forEach(b => b.onclick = () => { pickedFiles.splice(+b.dataset.i, 1); rp(); checkBtn(); });
    checkBtn();
  };
  const pi = $('#pickImage'); if (pi) pi.onclick = () => $('#fileImage').click();
  const pv = $('#pickVideo'); if (pv) pv.onclick = () => $('#fileVideo').click();
  const fi = $('#fileImage'); if (fi) fi.onchange = e => { pickedFiles.push(...Array.from(e.target.files)); rp(); e.target.value=''; };
  const fv = $('#fileVideo'); if (fv) fv.onchange = e => { pickedFiles.push(...Array.from(e.target.files)); rp(); e.target.value=''; };
  btn.onclick = async () => {
    const text = ta.value.trim();
    if (!text && !pickedFiles.length) return;
    const fd = new FormData(); fd.append('text', text);
    pickedFiles.forEach(f => fd.append('media', f));
    btn.disabled = true; btn.textContent = 'Posting...';
    try {
      const post = await api('/posts', {method:'POST', body: fd});
      const l = $('#feedList');
      l.querySelector('.empty-state')?.remove();
      if (!renderedPostIds.has(post._id)) {
        renderedPostIds.add(post._id);
        l.insertAdjacentHTML('afterbegin', renderPost(post));
        bindPosts();
      }
      ta.value = ''; ta.style.height = 'auto';
      pickedFiles = []; if (grid) grid.innerHTML = '';
      checkBtn();
      toast('Posted!');
      if (location.hash === '#/create') location.hash = '#/';
    } catch (e) { toast(e.message); }
    btn.textContent = 'Post';
  };
}


function renderComment(c) {
  const u = c.user || {};
  return `<div class="comment">${av(u, 32)}<div class="bubble"><div class="cname">${esc(u.name || 'User')}</div><div class="ctext">${esc(c.text)}</div><div class="ctime">${ago(c.createdAt)}</div></div></div>`;
}

function bindPosts() {
  $$('.like-btn').forEach(b => b.onclick = async () => {
    try {
      const r = await api(`/posts/${b.dataset.id}/like`, {method:'POST'});
      b.classList.toggle('liked', r.liked);
      b.querySelector('.ico').className = 'ico ' + (r.liked ? 'fa-solid' : 'fa-regular') + ' fa-heart';
      const el = document.querySelector(`[data-stat="likes"][data-id="${b.dataset.id}"]`);
      if (el) el.textContent = r.likes;
    } catch (e) { toast(e.message); }
  });
  $$('.comment-toggle').forEach(b => b.onclick = () => {
    const w = document.querySelector(`[data-cw="${b.dataset.id}"]`);
    if (!w) return;
    w.classList.toggle('hidden');
    if (!w.classList.contains('hidden')) w.querySelector('input')?.focus();
  });
  $$('[data-cs]').forEach(b => b.onclick = () => sendComment(b.dataset.cs));
  $$('[data-cin]').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') sendComment(i.dataset.cin); });
  $$('.save-btn').forEach(b => b.onclick = async () => {
    try {
      const r = await api(`/posts/${b.dataset.id}/save`, {method:'POST'});
      b.querySelector('.ico').className = 'ico ' + (r.saved ? 'fa-solid' : 'fa-regular') + ' fa-bookmark';
      toast(r.saved ? 'Saved' : 'Removed');
    } catch (e) { toast(e.message); }
  });
  $$('.share-btn').forEach(b => b.onclick = async () => {
    try {
      const url = `${location.origin}/#/u/${b.dataset.user}`;
      if (navigator.share) await navigator.share({title:'Anik', url}).catch(()=>{});
      else { await navigator.clipboard.writeText(url); toast('Link copied'); }
      const r = await api(`/posts/${b.dataset.id}/share`, {method:'POST'});
      const el = document.querySelector(`[data-stat="shares"][data-id="${b.dataset.id}"]`);
      if (el) el.textContent = r.shares;
    } catch (e) {}
  });
  $$('.del-btn').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this post?')) return;
    try {
      await api(`/posts/${b.dataset.id}`, {method:'DELETE'});
      document.querySelector(`[data-post="${b.dataset.id}"]`)?.remove();
      renderedPostIds.delete(b.dataset.id);
      toast('Deleted');
    } catch (e) { toast(e.message); }
  });
}

async function sendComment(pid) {
  const i = document.querySelector(`[data-cin="${pid}"]`);
  const t = i.value.trim(); if (!t) return; i.value = '';
  try {
    const c = await api(`/posts/${pid}/comment`, {method:'POST', body: {text: t}});
    const box = document.querySelector(`[data-comments="${pid}"]`);
    if (box && !box.querySelector(`[data-cid="${c._id}"]`)) {
      box.insertAdjacentHTML('beforeend', renderComment(c));
      const cnt = document.querySelector(`[data-stat="comments"][data-id="${pid}"]`);
      if (cnt) cnt.textContent = (+cnt.textContent) + 1;
    }
  } catch (e) { toast(e.message); }
}

/* ---------- STORY ---------- */
/* ============ MULTI-STORY VIEWER v2 ============ */
let storyGroupIdx = 0;
let storyPlaying = true;
let storyTimer = null;
let storyProgressStart = 0;
let storyHoldTimer = null;

function openStoryViewer(startIdx) {
  currentStoryIdx = startIdx;
  const startStory = stories[startIdx];
  if (!startStory) return;
  storyGroupIdx = stories.findIndex(s => s.author._id === startStory.author._id);
  if (storyGroupIdx < 0) storyGroupIdx = startIdx;
  $('#storyViewer').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  showStory();
}

function getGroupStories() {
  const cur = stories[currentStoryIdx];
  if (!cur) return [];
  return stories.filter(s => s.author._id === cur.author._id);
}
function closeStory() {
  clearTimeout(window._storyTm);
  clearInterval(storyTimer);
  clearTimeout(storyHoldTimer);
  $('#storyViewer').classList.add('hidden');
  document.body.style.overflow = '';
  const fill = $('#storyProgressFill');
  if (fill) fill.style.width = '0%';
  loadStories();
}

function nextStory() {
  clearTimeout(window._storyTm);
  clearInterval(storyTimer);
  const cur = stories[currentStoryIdx];
  const group = getGroupStories();
  const groupPos = group.findIndex(x => x._id === cur._id);

  if (groupPos < group.length - 1) {
    const nextId = group[groupPos + 1]._id;
    currentStoryIdx = stories.findIndex(s => s._id === nextId);
    showStory();
  } else {
    const nextAuthorStory = stories.find(s =>
      s.author._id !== cur.author._id && stories.indexOf(s) > currentStoryIdx
    );
    if (nextAuthorStory) {
      currentStoryIdx = stories.indexOf(nextAuthorStory);
      showStory();
    } else {
      closeStory();
    }
  }
}

function prevStory() {
  clearTimeout(window._storyTm);
  const cur = stories[currentStoryIdx];
  const group = getGroupStories();
  const groupPos = group.findIndex(x => x._id === cur._id);
  if (groupPos > 0) {
    const prevId = group[groupPos - 1]._id;
    currentStoryIdx = stories.findIndex(s => s._id === prevId);
    showStory();
  } else {
    showStory();
  }
}

/* ---------- NOTIFS ---------- */
async function loadNotifs() {
  try {
    const {list, unread} = await api('/notifications');
    const b = $('#notifBadge');
    if (b) {
      if (unread > 0) { b.textContent = unread > 9 ? '9+' : unread; b.classList.remove('hidden'); }
      else b.classList.add('hidden');
    }
    const box = $('#notifList'); if (!box) return;
    if (!list.length) {
      box.innerHTML = `<div class="notif-empty"><i class="fa-regular fa-bell"></i><p>No notifications yet</p></div>`;
      return;
    }
    box.innerHTML = list.map(n => {
      let text = '';
      if (n.type === 'like') text = 'liked your post';
      else if (n.type === 'comment') text = 'commented on your post';
      else if (n.type === 'follow') text = 'started following you';
      else if (n.type === 'message') text = 'sent you a message';
      else if (n.type === 'call') text = 'called you';
      return `<div class="notif-item ${n.read ? '' : 'unread'}" data-user="${esc(n.from.username)}">
        ${av(n.from, 40)}
        <div style="flex:1;min-width:0;">
          <div class="notif-text"><b>${esc(n.from.name)}</b> ${text}</div>
          <div class="notif-time">${ago(n.createdAt)}</div>
        </div>
      </div>`;
    }).join('');
    box.querySelectorAll('.notif-item').forEach(el => el.onclick = () => {
      location.hash = '#/u/' + el.dataset.user;
      $('#notifPanel').classList.add('hidden');
    });
  } catch(e) {}
}
const notifBtnEl = $('#notifBtn');
if (notifBtnEl) notifBtnEl.onclick = e => {
  e.stopPropagation();
  const p = $('#notifPanel');
  p.classList.toggle('hidden');
  $('#userMenu').classList.add('hidden');
  if (!p.classList.contains('hidden')) {
    loadNotifs();
    api('/notifications/read-all', {method:'POST'}).catch(()=>{});
  }
};
const closeNotifEl = $('#closeNotif');
if (closeNotifEl) closeNotifEl.onclick = () => $('#notifPanel').classList.add('hidden');

/* ---------- CHAT ---------- */
async function renderChatList() {
  const ma = $('#mainArea'); if (!ma) return;
  ma.innerHTML = `
    <div class="chat-wrap">
      <div class="chat-list-view">
        <div class="chat-list-head">
          <h2>Messages</h2>
          <p>Your conversations</p>
        </div>
        <div class="conv-list" id="convList">${skeletonConvs(4)}</div>
      </div>
    </div>`;
  await refreshConvs();
}
function skeletonConvs(n) {
  return Array(n).fill(0).map(() => `
    <div class="conv-item">
      <div class="sk-circle"></div>
      <div style="flex:1"><div class="sk-line w40"></div><div class="sk-line w60 small"></div></div>
    </div>`).join('');
}

async function refreshConvs() {
  try {
    const list = await api('/messages/conversations');
    const box = $('#convList'); if (!box) return;
    if (!list.length) {
      box.innerHTML = `<div class="conv-empty"><i class="fa-regular fa-comments"></i><p>No conversations yet</p><span>Tap a friend to start chatting</span></div>`;
      return;
    }
    box.innerHTML = list.map(c => {
      let last = '';
      if (c.lastMessage.msgType === 'call') {
        last = `<i class="fa-solid ${c.lastMessage.callType === 'video' ? 'fa-video' : 'fa-phone'}"></i> ${c.lastMessage.callStatus} call`;
      } else if (c.lastMessage.mediaType === 'image') last = '<i class="fa-regular fa-image"></i> Photo';
      else if (c.lastMessage.mediaType === 'video') last = '<i class="fa-solid fa-video"></i> Video';
      else last = esc(c.lastMessage.text || '');
      const online = onlineUsers.has(c.user._id);
      return `<div class="conv-item" data-u="${esc(c.user.username)}" data-id="${c.user._id}">
        <div class="conv-av-wrap">${av(c.user, 50)}${online ? '<span class="online-dot"></span>' : ''}</div>
        <div class="conv-info">
          <div class="conv-name">${esc(c.user.name)}</div>
          <div class="conv-last">${last}</div>
        </div>
        <div class="conv-meta">
          <div class="conv-time">${ago(c.lastMessage.createdAt)}</div>
          ${c.unread > 0 ? `<span class="unread-badge">${c.unread}</span>` : ''}
        </div>
      </div>`;
    }).join('');
    box.querySelectorAll('.conv-item').forEach(el => el.onclick = () => openConversation(el.dataset.u));
  } catch (e) { toast(e.message); }
}

async function openChat(username) {
  await renderChatList();
  await openConversation(username);
}

async function openConversation(username) {
  try {
    const user = (await api('/users/' + username)).user;
    currentChatUser = user;
    chatBadgeCount = 0; bumpChat(0);
    renderedMsgIds.clear();
    const msgs = await api('/messages/' + user._id);
    msgs.forEach(m => renderedMsgIds.add(m._id));
    const online = onlineUsers.has(user._id);

    const ma = $('#mainArea');
    ma.innerHTML = `
      <div class="chat-room">
        <div class="chat-room-head">
          <button class="back" id="backFromChat"><i class="fa-solid fa-chevron-left"></i></button>
          <a href="#/u/${esc(user.username)}">${av(user, 38)}</a>
          <div class="who">
            <div class="name">${esc(user.name)}</div>
            <div class="status"><span class="dot ${online ? '' : 'off'}"></span>${online ? 'Online' : 'Offline'}</div>
          </div>
          <div class="call-btns">
            <button class="call-btn" id="audioCall"><i class="fa-solid fa-phone"></i></button>
            <button class="call-btn" id="videoCall"><i class="fa-solid fa-video"></i></button>
          </div>
        </div>
        <div class="chat-body" id="chatBody">
          ${msgs.length ? msgs.map((m, i) => renderMsg(m, user, i > 0 && (msgs[i-1].sender !== m.sender))).join('') : `<div class="chat-empty"><i class="fa-regular fa-comment-dots"></i><h4>Say hi to ${esc(user.name.split(' ')[0])}</h4><p>Send your first message</p></div>`}
        </div>
        <div id="chatAttachPreview"></div>
        <div class="chat-input-bar">
          <button class="chat-icon-btn" id="chatAttach"><i class="fa-solid fa-paperclip"></i></button>
          <textarea id="chatInput" placeholder="Message..." rows="1"></textarea>
          <button class="chat-send-btn" id="chatSend"><i class="fa-solid fa-arrow-up"></i></button>
        </div>
        <input type="file" id="chatFile" accept="image/*,video/*" hidden/>
      </div>`;

    $('#backFromChat').onclick = () => { location.hash = '#/chat'; };
    $('#audioCall').onclick = () => startCall(user, 'audio');
    $('#videoCall').onclick = () => startCall(user, 'video');
    $('#chatAttach').onclick = () => $('#chatFile').click();
    $('#chatFile').onchange = e => {
      chatAttachFile = e.target.files[0]; e.target.value = '';
      if (chatAttachFile) {
        $('#chatAttachPreview').innerHTML = `<div class="chat-attach-preview"><i class="fa-solid fa-paperclip"></i> ${esc(chatAttachFile.name)} <button id="rmAtt" class="rm-att"><i class="fa-solid fa-xmark"></i></button></div>`;
        $('#rmAtt').onclick = () => { chatAttachFile = null; $('#chatAttachPreview').innerHTML = ''; };
      }
    };
    const inp = $('#chatInput');
    inp.oninput = () => {
      inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 110) + 'px';
      if (socket && currentChatUser) socket.emit('typing', {to: user._id, from: me._id});
      clearTimeout(window._typ);
      window._typ = setTimeout(() => { if (socket) socket.emit('stop-typing', {to: user._id}); }, 1200);
    };
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(); } };
    inp.onblur = () => { if (socket) socket.emit('stop-typing', {to: user._id}); };
    $('#chatSend').onclick = sendMsg;
    setTimeout(() => { const b = $('#chatBody'); if (b) b.scrollTop = b.scrollHeight; inp.focus(); }, 60);
    await refreshConvs();
  } catch (e) { toast(e.message); }
}

function renderMsg(m, user, isFirst) {
  const isMe = m.sender === me._id;
  if (m.msgType === 'call') {
    return `<div class="msg ${isMe ? 'me' : 'them'} ${isFirst ? 'first' : ''}" data-mid="${m._id}">
      <div class="msg-bubble call-log">
        <i class="fa-solid ${m.callType === 'video' ? 'fa-video' : 'fa-phone'}"></i>
        <span>${m.callStatus === 'missed' ? 'Missed' : m.callStatus === 'rejected' ? 'Declined' : 'Ended'} ${m.callType} call${m.callDuration ? ' · ' + fmtDur(m.callDuration) : ''}</span>
      </div>
    </div>`;
  }
  let mediaHtml = '';
  if (m.media) {
    mediaHtml = m.mediaType === 'video'
      ? `<video src="${m.media}" controls playsinline class="msg-media"></video>`
      : `<img src="${m.media}" class="msg-media" loading="lazy"/>`;
  }
  return `<div class="msg ${isMe ? 'me' : 'them'} ${isFirst ? 'first' : ''}" data-mid="${m._id}">
    <div class="msg-bubble">${mediaHtml}${m.text ? esc(m.text) : ''}${!mediaHtml ? `<span class="msg-time">${clk(m.createdAt)}</span>` : ''}</div>
  </div>`;
}

function appendMsg(m) {
  const body = $('#chatBody'); if (!body || !currentChatUser) return;
  if (m.sender !== currentChatUser._id && m.receiver !== currentChatUser._id) return;
  if (renderedMsgIds.has(m._id)) return;
  if (body.querySelector(`[data-mid="${m._id}"]`)) return;
  renderedMsgIds.add(m._id);
  body.querySelector('.chat-empty')?.remove();
  body.querySelector('.msg-typing-wrap')?.remove();
  const isMe = m.sender === me._id;
  body.insertAdjacentHTML('beforeend', renderMsg(m, isMe ? me : currentChatUser, false));
  body.scrollTop = body.scrollHeight;
}

async function sendMsg() {
  if (!currentChatUser) return;
  const inp = $('#chatInput');
  const text = (inp?.value || '').trim();
  const file = chatAttachFile;
  if (!text && !file) return;
  const fd = new FormData(); fd.append('text', text);
  if (file) fd.append('media', file);
  inp.value = ''; inp.style.height = 'auto';
  chatAttachFile = null; $('#chatAttachPreview').innerHTML = '';
  try {
    const m = await api('/messages/' + currentChatUser._id, {method:'POST', body: fd});
    appendMsg(m);
  } catch (e) { toast(e.message); }
}

/* ---------- CALLS ---------- */
async function startCall(user, type) {
  if (callState !== 'idle') return toast('Already in call');
  callPeerId = user._id; callPeerName = user.name; callPeerAvatar = user.avatar;
  callType = type; isCaller = true; callState = 'calling';
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === 'video' ? {facingMode: 'user'} : false
    });
  } catch (e) { toast('Permission denied'); callState = 'idle'; return; }
  pc = new RTCPeerConnection(ICE);
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  pc.ontrack = e => { $('#remoteVideo').srcObject = e.streams[0]; };
  pc.onicecandidate = e => { if (e.candidate) socket.emit('ice-candidate', {to: callPeerId, candidate: e.candidate}); };
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit('call-user', {to: callPeerId, from: me._id, fromName: me.name, fromAvatar: me.avatar, type, offer});
  showCallUI();
  $('#callStatus').textContent = 'Calling...';
}

async function acceptCall(offer) {
  callState = 'active'; callStartTime = Date.now();
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true, video: callType === 'video' ? {facingMode: 'user'} : false
    });
  } catch (e) { toast('Permission denied'); endCall(); return; }
  pc = new RTCPeerConnection(ICE);
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  pc.ontrack = e => { $('#remoteVideo').srcObject = e.streams[0]; };
  pc.onicecandidate = e => { if (e.candidate) socket.emit('ice-candidate', {to: callPeerId, candidate: e.candidate}); };
  await pc.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit('call-answer', {to: callPeerId, answer});
  $('#incomingCall').classList.add('hidden');
  showCallUI();
  $('#callStatus').textContent = 'Connected';
  startTimer();
}

function startTimer() {
  clearInterval(callTimer);
  callTimer = setInterval(() => {
    if (callState !== 'active') return;
    const sec = Math.floor((Date.now() - callStartTime) / 1000);
    $('#callStatus').textContent = fmtDur(sec);
  }, 1000);
}

function showCallUI() {
  $('#callOverlay').classList.remove('hidden');
  $('#callName').textContent = callPeerName;
  const inner = callPeerAvatar
    ? `<img src="${callPeerAvatar}"/>`
    : callPeerName.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  $('#callAvatar').innerHTML = inner;
  if (callType === 'video') {
    $('#localVideo').classList.remove('hidden');
    $('#localVideo').srcObject = localStream;
    $('#audioView').classList.add('hidden');
  } else {
    $('#localVideo').classList.add('hidden');
    $('#audioView').classList.remove('hidden');
  }
}

function showIncoming(from, name, avatar, type, offer) {
  const inner = avatar
    ? `<img src="${avatar}"/>`
    : name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  $('#incomingAvatar').innerHTML = inner;
  $('#incomingName').textContent = name;
  $('#incomingType').textContent = type === 'video' ? 'Incoming video call' : 'Incoming audio call';
  $('#incomingCall').classList.remove('hidden');
  $('#acceptCall').onclick = () => acceptCall(offer);
  $('#rejectCall').onclick = () => {
    socket.emit('call-reject', {to: from});
    $('#incomingCall').classList.add('hidden');
    logCallTo(from, 'rejected', 0);
    cleanup();
  };
}

function endCall() {
  if (callState === 'active') {
    const d = Math.floor((Date.now() - callStartTime) / 1000);
    logCall('ended', d);
  }
  if (callPeerId) socket.emit('call-end', {to: callPeerId});
  cleanup();
}
async function logCall(status, dur) {
  if (!callPeerId) return;
  try { await api(`/messages/${callPeerId}/call-log`, {method:'POST', body: {callType, callStatus: status, callDuration: dur}}); } catch(e){}
}
async function logCallTo(uid, status, dur) {
  try { await api(`/messages/${uid}/call-log`, {method:'POST', body: {callType, callStatus: status, callDuration: dur}}); } catch(e){}
}
function cleanup() {
  clearInterval(callTimer);
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  if (pc) { pc.close(); pc = null; }
  pendingIce = []; callState = 'idle'; callPeerId = null; isCaller = false;
  $('#callOverlay').classList.add('hidden');
  $('#incomingCall').classList.add('hidden');
  $('#remoteVideo').srcObject = null;
  $('#localVideo').srcObject = null;
}

const endCallBtnEl = $('#endCallBtn');
if (endCallBtnEl) endCallBtnEl.onclick = endCall;
const toggleMicEl = $('#toggleMic');
if (toggleMicEl) toggleMicEl.onclick = () => {
  if (!localStream) return;
  const t = localStream.getAudioTracks()[0]; if (!t) return;
  t.enabled = !t.enabled;
  toggleMicEl.classList.toggle('active', !t.enabled);
  toggleMicEl.querySelector('i').className = t.enabled ? 'fa-solid fa-microphone' : 'fa-solid fa-microphone-slash';
};
const toggleCamEl = $('#toggleCam');
if (toggleCamEl) toggleCamEl.onclick = () => {
  if (!localStream) return;
  const t = localStream.getVideoTracks()[0]; if (!t) return;
  t.enabled = !t.enabled;
  toggleCamEl.classList.toggle('active', !t.enabled);
  toggleCamEl.querySelector('i').className = t.enabled ? 'fa-solid fa-video' : 'fa-solid fa-video-slash';
};
const switchCamEl = $('#switchCam');
if (switchCamEl) switchCamEl.onclick = async () => {
  if (!localStream || callType !== 'video') return;
  const tr = localStream.getVideoTracks()[0]; if (!tr) return;
  const cur = tr.getSettings().facingMode || 'user';
  const next = cur === 'user' ? 'environment' : 'user';
  try {
    const ns = await navigator.mediaDevices.getUserMedia({video: {facingMode: next}});
    const nt = ns.getVideoTracks()[0];
    const s = pc.getSenders().find(x => x.track && x.track.kind === 'video');
    if (s) await s.replaceTrack(nt);
    tr.stop(); localStream.removeTrack(tr); localStream.addTrack(nt);
    $('#localVideo').srcObject = localStream;
  } catch(e) { toast('Cannot switch'); }
};

/* ---------- PROFILE ---------- */


/* ============ EDITABLE PROFILE ============ */
function setupEditableProfile() {
  // --- Avatar Click ---
  const avWrap = document.querySelector('.profile-av');
  if (avWrap && !avWrap.querySelector('.cam-badge')) {
    avWrap.classList.add('editable');
    const badge = document.createElement('div');
    badge.className = 'cam-badge';
    badge.innerHTML = '<i class="fa-solid fa-camera"></i>';
    avWrap.appendChild(badge);
    avWrap.onclick = () => pickAndUpload('avatar');
  }

  // --- Cover/Banner Click ---
  const cover = document.querySelector('.profile-head .cover');
  if (cover && !cover.querySelector('.cam-badge')) {
    cover.classList.add('editable');
    const badge = document.createElement('div');
    badge.className = 'cam-badge';
    badge.innerHTML = '<i class="fa-solid fa-image"></i> Change Banner';
    cover.appendChild(badge);
    cover.onclick = () => pickAndUpload('cover');
  }
}

function pickAndUpload(type) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      toast('Image must be under 10MB');
      return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'upload-overlay';
    overlay.innerHTML = '<div class="upload-card">' +
      '<div class="upload-spinner"></div>' +
      '<div class="upload-text">Uploading ' + (type === 'avatar' ? 'photo' : 'banner') + '...</div>' +
      '</div>';
    document.body.appendChild(overlay);

    const fd = new FormData();
    fd.append(type, f);

    try {
      const updated = await api('/users/update', {method:'PUT', body: fd});
      me = updated;
      renderMeChip();
      overlay.remove();
      toast(type === 'avatar' ? 'Profile photo updated' : 'Banner updated');
      // Re-render profile to show new image
      renderProfile(me.username, true);
    } catch (err) {
      overlay.remove();
      toast('Upload failed: ' + err.message);
    }
  };
  input.click();
}


async function renderProfile(username, isMe) {
  const ma = $('#mainArea');
  ma.innerHTML = `<div class="loader"><div class="spin"></div></div>`;
  try {
    const {user, posts} = await api(`/users/${username}`);
    const following = (me.following || []).some(id => (id._id || id) === user._id);
    const online = onlineUsers.has(user._id);
    ma.innerHTML = `
      <div class="profile-wrap">
        <div class="profile-head">
          <div class="cover" ${user.cover ? `style="background-image:url('${user.cover}')"` : ''}></div>
          <div class="profile-body">
            <div class="profile-av">${av(user, 110)}</div>
            <div class="profile-name">${esc(user.name)}</div>
            <div class="profile-handle">@${esc(user.username)}${online ? ' · Online' : ''}</div>
            <div class="profile-bio">${esc(user.bio || '')}</div>
            <div class="profile-meta">
              <span><i class="fa-solid fa-location-dot"></i>${esc(user.location || 'Bangladesh')}</span>
              <span><i class="fa-regular fa-calendar"></i>Joined ${new Date(user.createdAt).toLocaleDateString('en-GB', {month:'short',year:'numeric'})}</span>
            </div>
            <div class="profile-stats">
              <div class="stat"><b>${posts.length}</b><span>Posts</span></div>
              <div class="stat"><b id="fc">${(user.followers || []).length}</b><span>Followers</span></div>
              <div class="stat"><b>${(user.following || []).length}</b><span>Following</span></div>
            </div>
            <div class="profile-actions">
              ${isMe
                ? `<button class="btn-ghost" id="editProfile"><i class="fa-solid fa-pen"></i> Edit Profile</button>
                   <a href="#/saved" class="btn-ghost"><i class="fa-regular fa-bookmark"></i> Saved</a>`
                : `<button class="btn-primary-sm" id="msgBtn"><i class="fa-regular fa-comment"></i> Message</button>
                   <button class="btn-ghost" id="followBtn">${following ? '<i class="fa-solid fa-check"></i> Following' : '<i class="fa-solid fa-user-plus"></i> Follow'}</button>
                   <button class="btn-ghost" id="audioBtn"><i class="fa-solid fa-phone"></i></button>
                   <button class="btn-ghost" id="videoBtn"><i class="fa-solid fa-video"></i></button>`}
            </div>
          </div>
        </div>
        <div class="feed-list" id="feedList" style="padding:12px 0 0;">
          ${posts.length ? posts.map(renderPost).join('') : '<div class="empty">No posts yet.</div>'}
        </div>
      </div>`;
    bindPosts();
    if (isMe) {
      $('#editProfile').onclick = openEditProfile;
      setTimeout(setupEditableProfile, 50);
    } else {
      $('#msgBtn').onclick = () => location.hash = '#/chat/' + user.username;
      $('#audioBtn').onclick = () => startCall(user, 'audio');
      $('#videoBtn').onclick = () => startCall(user, 'video');
      $('#followBtn').onclick = async () => {
        try {
          const r = await api(`/users/${user._id}/follow`, {method:'POST'});
          $('#followBtn').innerHTML = r.following ? '<i class="fa-solid fa-check"></i> Following' : '<i class="fa-solid fa-user-plus"></i> Follow';
          $('#fc').textContent = r.followers;
        } catch (e) { toast(e.message); }
      };
    }
  } catch (e) {
    ma.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

function openEditProfile() {
  const box = document.createElement('div');
  box.className = 'composer';
  box.style.cssText = 'margin:14px 16px;';
  box.innerHTML = `<h3 style="margin-bottom:14px;font-size:16px;font-weight:600;">Edit Profile</h3>
    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;gap:10px;align-items:center;">
        <div style="position:relative;">
          <div id="edAvatarPreview">${av(me, 64)}</div>
          <label style="position:absolute;bottom:-2px;right:-2px;width:26px;height:26px;border-radius:50%;background:var(--blue-bg);color:#fff;display:grid;place-items:center;font-size:11px;border:2px solid var(--surface);cursor:pointer;">
            <i class="fa-solid fa-camera"></i>
            <input type="file" id="edAvatar" accept="image/*" hidden/>
          </label>
        </div>
        <div style="flex:1;">
          <div style="font-size:12.5px;color:var(--text-3);margin-bottom:4px;">Profile Photo</div>
          <label style="display:inline-block;background:var(--surface-2);padding:7px 12px;border-radius:8px;font-size:12.5px;font-weight:500;border:1px solid var(--border);cursor:pointer;">
            <i class="fa-regular fa-image"></i> Choose Photo
            <input type="file" id="edAvatar2" accept="image/*" hidden/>
          </label>
        </div>
      </div>
      <div style="position:relative;">
        <div id="edCoverPreview" style="height:100px;border-radius:10px;background:var(--grad);background-size:cover;background-position:center;${me.cover ? 'background-image:url(' + me.cover + ')' : ''}"></div>
        <label style="position:absolute;bottom:8px;right:8px;background:rgba(1,4,9,.75);color:#fff;padding:7px 11px;border-radius:20px;font-size:12px;font-weight:500;cursor:pointer;backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.15);">
          <i class="fa-solid fa-image"></i> Change Banner
          <input type="file" id="edCover" accept="image/*" hidden/>
        </label>
      </div>
      <label class="field"><i class="fa-solid fa-user"></i><input id="edName" value="${esc(me.name)}" placeholder="Full name"/></label>
      <label class="field"><i class="fa-solid fa-location-dot"></i><input id="edLoc" value="${esc(me.location || '')}" placeholder="Location"/></label>
      <label class="field"><i class="fa-solid fa-quote-left"></i><input id="edBio" value="${esc(me.bio || '')}" placeholder="Bio"/></label>
      <button class="btn-primary" id="saveProfile"><i class="fa-solid fa-floppy-disk"></i> Save Changes</button>
      <button class="btn-ghost" id="cancelEdit" style="justify-content:center;">Cancel</button>
    </div>`;
  $('#mainArea').prepend(box);
  box.scrollIntoView({behavior:'smooth'});

  const showPreview = (file, target) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (target === 'avatar') {
      $('#edAvatarPreview').innerHTML = '<img src="' + url + '" class="avatar" style="width:64px;height:64px;"/>';
    } else {
      $('#edCoverPreview').style.background = 'url(' + url + ') center/cover';
    }
  };
  $('#edAvatar').onchange = e => showPreview(e.target.files[0], 'avatar');
  $('#edAvatar2').onchange = e => showPreview(e.target.files[0], 'avatar');
  $('#edCover').onchange = e => showPreview(e.target.files[0], 'cover');

  $('#cancelEdit').onclick = () => box.remove();
  $('#saveProfile').onclick = async () => {
    const fd = new FormData();
    fd.append('name', $('#edName').value);
    fd.append('bio', $('#edBio').value);
    fd.append('location', $('#edLoc').value);
    const av1 = $('#edAvatar').files[0] || $('#edAvatar2').files[0];
    const cv = $('#edCover').files[0];
    if (av1) fd.append('avatar', av1);
    if (cv) fd.append('cover', cv);
    try {
      me = await api('/users/update', {method:'PUT', body: fd});
      renderMeChip(); toast('Profile updated'); renderProfile(me.username, true);
    } catch (e) { toast(e.message); }
  };
}

/* ---------- SAVED ---------- */
async function renderSaved() {
  const ma = $('#mainArea');
  ma.innerHTML = `<div class="page-head"><h1>Saved</h1><p>Posts you've bookmarked</p></div><div class="loader"><div class="spin"></div></div>`;
  try {
    const posts = await api('/posts/saved');
    ma.innerHTML = `<div class="page-head"><h1>Saved</h1><p>${posts.length} ${posts.length === 1 ? 'post' : 'posts'}</p></div>
      <div class="feed-list" style="padding:0 0 20px;">
        ${posts.length ? posts.map(renderPost).join('') : '<div class="empty-state"><i class="fa-regular fa-bookmark"></i><h3>Nothing saved</h3><p>Posts you save will appear here.</p></div>'}
      </div>`;
    bindPosts();
  } catch (e) { ma.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

/* ---------- FRIENDS ---------- */
async function renderFriends() {
  const ma = $('#mainArea');
  ma.innerHTML = `<div class="page-head"><h1>Discover People</h1><p>Connect with others on Anik</p></div><div class="loader"><div class="spin"></div></div>`;
  try {
    const users = await api('/users/all');
    if (!users.length) { ma.innerHTML = `<div class="page-head"><h1>Discover</h1></div><div class="empty">No users yet.</div>`; return; }
    ma.innerHTML = `<div class="page-head"><h1>Discover People</h1><p>Connect with others</p></div>
      <div class="user-grid">
        ${users.map(u => `<div class="user-card" data-u="${esc(u.username)}">
          <div class="uc-av">${av(u, 60)}</div>
          <div class="uc-name">${esc(u.name)}</div>
          <div class="uc-handle">@${esc(u.username)}</div>
          <button class="uc-btn" data-msg="${esc(u.username)}">Message</button>
        </div>`).join('')}
      </div>`;
    $$('.user-card').forEach(c => c.onclick = e => {
      if (e.target.dataset.msg) { location.hash = '#/chat/' + e.target.dataset.msg; return; }
      location.hash = '#/u/' + c.dataset.u;
    });
  } catch (e) { ma.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

/* ---------- EXPLORE ---------- */
async function renderExplore() {
  const ma = $('#mainArea');
  ma.innerHTML = `<div class="page-head"><h1>Explore</h1><p>Discover posts</p></div>${skeletonPosts(2)}`;
  try {
    const posts = await api('/posts/feed');
    ma.innerHTML = `<div class="page-head"><h1>Explore</h1><p>Discover posts</p></div>
      <div class="feed-list" style="padding:0 0 20px;">
        ${posts.length ? posts.map(renderPost).join('') : '<div class="empty">Nothing here yet.</div>'}
      </div>`;
    bindPosts();
  } catch (e) { ma.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

/* ---------- SETTINGS ---------- */
function renderSettings() {
  $('#mainArea').innerHTML = `
    <div class="page-head"><h1>Settings</h1></div>
    <div style="max-width:640px;margin:0 auto;padding:0 16px 30px;">
      <div class="settings-group">
        <div class="settings-row" onclick="location.hash='#/profile'">
          <div class="sr-ico blue"><i class="fa-solid fa-user"></i></div>
          <span>Edit Profile</span><i class="fa-solid fa-chevron-right chev"></i>
        </div>
        <div class="settings-row" onclick="location.hash='#/saved'">
          <div class="sr-ico orange"><i class="fa-regular fa-bookmark"></i></div>
          <span>Saved Posts</span><i class="fa-solid fa-chevron-right chev"></i>
        </div>
        <div class="settings-row" onclick="document.getElementById('themeBtn').click()">
          <div class="sr-ico purple"><i class="fa-solid fa-circle-half-stroke"></i></div>
          <span>Toggle Theme</span><i class="fa-solid fa-chevron-right chev"></i>
        </div>
      </div>
      <div class="settings-group">
        <div class="settings-row danger" onclick="logout()">
          <div class="sr-ico red"><i class="fa-solid fa-right-from-bracket"></i></div>
          <span>Log Out</span>
        </div>
      </div>
      <div class="app-credit">
        <div class="credit-logo">A</div>
        <p class="credit-title">Anik</p>
        <p class="credit-sub">v1.0 · GitHub Theme</p>
        <p class="credit-made">Made with <i class="fa-solid fa-heart"></i> by <b>Mahedi Hasan Anik</b></p>
      </div>
    </div>`;
}

/* ---------- SEARCH ---------- */
let searchTimer;
const gs = $('#globalSearch');
if (gs) gs.oninput = function(e) {
  clearTimeout(searchTimer);
  var q = e.target.value.trim();
  if (!q) return $('#searchResults').classList.add('hidden');
  searchTimer = setTimeout(async function() {
    try {
      var box = $('#searchResults');
      var results = await Promise.all([
        api('/users/search/' + encodeURIComponent(q)).catch(function(){ return []; }),
        api('/posts/search?q=' + encodeURIComponent(q)).catch(function(){ return []; })
      ]);
      var users = results[0] || [];
      var posts = results[1] || [];

      if (!users.length && !posts.length) {
        box.innerHTML = '<div class="search-empty">No results for "<b>' + esc(q) + '</b>"</div>';
        box.classList.remove('hidden');
        return;
      }

      var html = '';

      // POSTS SECTION
      if (posts.length) {
        html += '<div class="search-section-title"><i class="fa-solid fa-newspaper"></i> Posts · ' + posts.length + '</div>';
        html += posts.slice(0, 6).map(function(p) {
          var authorName = (p.author && p.author.name) ? p.author.name : 'User';
          var authorUsername = (p.author && p.author.username) ? p.author.username : '';
          var txt = (p.text || '').trim();
          var preview = txt ? (txt.length > 60 ? txt.slice(0, 60) + '…' : txt) : (p.mediaType === 'video' ? 'Video post' : 'Photo post');
          var thumb = '';
          if (p.media && p.media[0]) {
            thumb = p.mediaType === 'video'
              ? '<div class="search-post-thumb"><video src="' + p.media[0] + '" muted preload="metadata"></video><span class="search-play"><i class="fa-solid fa-play"></i></span></div>'
              : '<div class="search-post-thumb"><img src="' + p.media[0] + '" loading="lazy"/></div>';
          } else {
            thumb = '<div class="search-post-thumb no-img"><i class="fa-regular fa-file-lines"></i></div>';
          }
          return '<div class="search-item search-post-item" data-post-id="' + p._id + '">' +
            thumb +
            '<div class="search-post-meta">' +
              '<div class="spm-author">' + esc(authorName) + '</div>' +
              '<div class="spm-preview">' + esc(preview) + '</div>' +
              '<div class="spm-stats">' + ago(p.createdAt) + ' · ' + (p.likes || []).length + ' likes' + (p.views ? ' · ' + p.views + ' views' : '') + '</div>' +
            '</div>' +
          '</div>';
        }).join('');
      }

      // USERS SECTION
      if (users.length) {
        html += '<div class="search-section-title"><i class="fa-solid fa-users"></i> People · ' + users.length + '</div>';
        html += users.slice(0, 5).map(function(u) {
          return '<div class="search-item" data-u="' + esc(u.username) + '">' +
            av(u, 40) +
            '<div class="search-user-meta">' +
              '<div class="sum-name">' + esc(u.name) + '</div>' +
              '<div class="sum-handle">@' + esc(u.username) + '</div>' +
            '</div>' +
          '</div>';
        }).join('');
      }

      box.innerHTML = html;
      box.classList.remove('hidden');

      // Bind user clicks
      box.querySelectorAll('.search-item[data-u]').forEach(function(el) {
        el.onclick = function() {
          location.hash = '#/u/' + el.dataset.u;
          box.classList.add('hidden');
          gs.value = '';
        };
      });

      // Bind post clicks — scroll to post in home feed
      box.querySelectorAll('.search-post-item').forEach(function(el) {
        el.onclick = function() {
          var postId = el.dataset.postId;
          box.classList.add('hidden');
          gs.value = '';

          // Check if post is already in DOM
          var existing = document.querySelector('[data-post="' + postId + '"]');
          if (existing) {
            existing.scrollIntoView({ behavior: 'smooth', block: 'center' });
            existing.style.transition = 'box-shadow .4s';
            existing.style.boxShadow = '0 0 0 3px var(--blue)';
            setTimeout(function(){ existing.style.boxShadow = ''; }, 1800);
            return;
          }

          // Navigate home and wait for render
          toast('Loading post...');
          if (location.hash !== '#/' && location.hash !== '') location.hash = '#/';
          setTimeout(function() {
            var again = document.querySelector('[data-post="' + postId + '"]');
            if (again) {
              again.scrollIntoView({ behavior: 'smooth', block: 'center' });
              again.style.boxShadow = '0 0 0 3px var(--blue)';
              setTimeout(function(){ again.style.boxShadow = ''; }, 1800);
            } else {
              toast('Post not found in current feed');
            }
          }, 1200);
        };
      });
    } catch (e) { console.error('Search failed:', e); }
  }, 260);
};

/* ---------- NAV CREATE ---------- */
const navCreateBtnEl = $('#navCreateBtn');
if (navCreateBtnEl) navCreateBtnEl.onclick = () => { location.hash = '#/create'; };

/* ---------- GO ---------- */

/* ============ DOUBLE-TAP TO LIKE ============ */
document.addEventListener('dblclick', async (e) => {
  const mediaWrap = e.target.closest('.post-media-wrap, .post-media');
  if (!mediaWrap) return;
  const post = mediaWrap.closest('.post');
  if (!post) return;
  const postId = post.dataset.post;
  const likeBtn = post.querySelector('.like-btn');
  if (!likeBtn) return;
  const heart = document.createElement('div');
  heart.className = 'dbl-heart';
  heart.innerHTML = '❤️';
  mediaWrap.appendChild(heart);
  setTimeout(() => heart.remove(), 900);
  if (!likeBtn.classList.contains('liked')) {
    try {
      const r = await api('/posts/' + postId + '/like', {method:'POST'});
      likeBtn.classList.add('liked');
      likeBtn.querySelector('.ico').className = 'ico fa-solid fa-heart';
      const el = document.querySelector('[data-stat="likes"][data-id="' + postId + '"]');
      if (el) el.textContent = r.likes;
    } catch(err){}
  }
});

/* ============ POST MENU ============ */
document.addEventListener('click', function(e) {
  var menuBtn = e.target.closest('.more-btn');
  if (!menuBtn) {
    document.querySelectorAll('.post-menu').forEach(function(m){ m.remove(); });
    return;
  }
  e.stopPropagation();
  var postId = menuBtn.dataset.id;
  var post = menuBtn.closest('.post');
  var isOwner = menuBtn.classList.contains('del-btn');
  document.querySelectorAll('.post-menu').forEach(function(m){ m.remove(); });
  var menu = document.createElement('div');
  menu.className = 'post-menu';
  var rect = menuBtn.getBoundingClientRect();
  menu.style.top = (rect.bottom + 6) + 'px';
  menu.style.right = (window.innerWidth - rect.right) + 'px';
  menu.style.position = 'fixed';
  var html = '<button class="copy-link" data-id="' + postId + '"><i class="fa-solid fa-link"></i> Copy Link</button>';
  if (isOwner) {
    html += '<button class="edit-post" data-id="' + postId + '"><i class="fa-solid fa-pen"></i> Edit Post</button>';
    html += '<button class="danger delete-post" data-id="' + postId + '"><i class="fa-regular fa-trash-can"></i> Delete</button>';
  }
  menu.innerHTML = html;
  document.body.appendChild(menu);

  menu.querySelector('.copy-link').onclick = function() {
    navigator.clipboard.writeText(location.origin + '/#/post/' + postId).then(function(){ toast('Link copied'); });
    menu.remove();
  };
  var editBtn = menu.querySelector('.edit-post');
  if (editBtn) editBtn.onclick = function() {
    menu.remove();
    var txt = post.querySelector('.post-text') ? post.querySelector('.post-text').textContent : '';
    openEditPost(postId, txt);
  };
  var delBtn = menu.querySelector('.delete-post');
  if (delBtn) delBtn.onclick = async function() {
    menu.remove();
    if (!confirm('Delete this post?')) return;
    try {
      await api('/posts/' + postId, {method:'DELETE'});
      post.remove();
      renderedPostIds.delete(postId);
      toast('Deleted');
    } catch (err) { toast(err.message); }
  };
});

function openEditPost(postId, currentText) {
  var modal = document.createElement('div');
  modal.className = 'edit-modal';
  modal.innerHTML = '<div class="edit-modal-card">' +
    '<h3>Edit Post</h3>' +
    '<textarea id="editPostText">' + esc(currentText) + '</textarea>' +
    '<div class="edit-modal-actions">' +
    '<button class="btn-ghost" id="cancelEditPost">Cancel</button>' +
    '<button class="btn-primary-sm" id="saveEditPost">Save</button>' +
    '</div></div>';
  document.body.appendChild(modal);
  modal.querySelector('#cancelEditPost').onclick = function(){ modal.remove(); };
  modal.querySelector('#saveEditPost').onclick = async function() {
    var text = modal.querySelector('#editPostText').value.trim();
    if (!text) return toast('Empty');
    try {
      await api('/posts/' + postId, {method:'PUT', body:{text: text}});
      var post = document.querySelector('[data-post="' + postId + '"]');
      if (post && post.querySelector('.post-text')) post.querySelector('.post-text').textContent = text;
      toast('Updated');
      modal.remove();
    } catch (err) { toast(err.message); }
  };
  modal.onclick = function(e){ if (e.target === modal) modal.remove(); };
}


/* ============ STORY TAP ZONES ============ */
function bindStoryGestures() {
  const sv = document.getElementById('storyViewer');
  if (!sv) return;
  const media = document.getElementById('storyMedia');
  if (!media || media.dataset.bound) return;
  media.dataset.bound = '1';

  let touchStartX = 0;
  const onStart = (e) => {
    const t = e.touches ? e.touches[0] : e;
    touchStartX = t.clientX;
    clearTimeout(storyHoldTimer);
    storyHoldTimer = setTimeout(() => {
      const fill = document.getElementById('storyProgressFill');
      if (fill) {
        const computed = getComputedStyle(fill).width;
        fill.style.transition = 'none';
        fill.style.width = computed;
      }
      clearTimeout(window._storyTm);
    }, 250);
  };
  const onEnd = (e) => {
    clearTimeout(storyHoldTimer);
    const t = e.changedTouches ? e.changedTouches[0] : e;
    const dx = t.clientX - touchStartX;
    const w = window.innerWidth;
    if (Math.abs(dx) < 10) {
      if (t.clientX < w * 0.35) prevStory();
      else if (t.clientX > w * 0.65) nextStory();
      else showStory();
    } else {
      if (dx < -50) nextStory();
      else if (dx > 50) prevStory();
    }
  };
  media.addEventListener('touchstart', onStart, { passive: true });
  media.addEventListener('touchend', onEnd, { passive: true });
  media.addEventListener('mousedown', onStart);
  media.addEventListener('mouseup', onEnd);
}
setInterval(bindStoryGestures, 400);

const _prevBtn = document.getElementById('prevStory');
if (_prevBtn) _prevBtn.onclick = prevStory;
const _nextBtn = document.getElementById('nextStory');
if (_nextBtn) _nextBtn.onclick = nextStory;


/* ============ STORY FIX v3 FINAL ============ */
/* These function declarations override the old ones above (JavaScript hoisting) */




/* ============ END STORY FIX v3 ============ */


/* ============ STORY FIX v4 ROBUST ============ */
/* These override previous versions - using persistent file input from HTML */


function showStoryUploadModal(file) {
  console.log('=== [Story v4] showStoryUploadModal ===');
  var isVideo = file.type.indexOf('video/') === 0;
  var previewUrl;
  try {
    previewUrl = URL.createObjectURL(file);
  } catch (err) {
    toast('❌ Cannot preview file');
    return;
  }

  var modal = document.createElement('div');
  modal.className = 'edit-modal';
  modal.innerHTML = '<div class="edit-modal-card" style="max-width:440px;">' +
    '<h3 style="display:flex;align-items:center;gap:8px;">' +
      '<i class="fa-solid fa-circle-plus" style="color:var(--purple);"></i>' +
      'New Story' +
    '</h3>' +
    '<div class="story-preview">' +
      (isVideo
        ? '<video src="' + previewUrl + '" controls playsinline></video>'
        : '<img src="' + previewUrl + '"/>') +
    '</div>' +
    '<div style="margin-top:10px;font-size:12px;color:var(--text-4);display:flex;gap:12px;align-items:center;justify-content:center;">' +
      '<span><i class="fa-regular fa-file"></i> ' + esc(file.name || 'file') + '</span>' +
      '<span><i class="fa-solid fa-weight-hanging"></i> ' + (file.size/1024/1024).toFixed(2) + 'MB</span>' +
    '</div>' +
    '<label class="field" style="margin-top:12px;">' +
      '<i class="fa-solid fa-quote-left"></i>' +
      '<input id="storyCaption" placeholder="Add a caption (optional)..." maxlength="120"/>' +
    '</label>' +
    '<div style="margin-top:14px;">' +
      '<div style="font-size:12.5px;color:var(--text-3);margin-bottom:8px;font-weight:600;">' +
        '<i class="fa-solid fa-clock"></i> Story expires in:' +
      '</div>' +
      '<div class="duration-chips">' +
        '<button class="dur-chip" data-h="1">1h</button>' +
        '<button class="dur-chip" data-h="6">6h</button>' +
        '<button class="dur-chip" data-h="12">12h</button>' +
        '<button class="dur-chip active" data-h="24">24h</button>' +
      '</div>' +
    '</div>' +
    '<div class="edit-modal-actions" style="margin-top:18px;">' +
      '<button class="btn-ghost" id="cancelStory">Cancel</button>' +
      '<button class="btn-primary-sm" id="shareStory" style="padding:10px 22px;">' +
        '<i class="fa-solid fa-paper-plane"></i> Share Story' +
      '</button>' +
    '</div>' +
    '<p id="storyErr" style="margin-top:10px;font-size:12px;color:var(--red);min-height:14px;text-align:center;font-weight:500;"></p>' +
  '</div>';
  document.body.appendChild(modal);

  var selectedHours = 24;
  modal.querySelectorAll('.dur-chip').forEach(function(chip) {
    chip.onclick = function() {
      modal.querySelectorAll('.dur-chip').forEach(function(c) { c.classList.remove('active'); });
      chip.classList.add('active');
      selectedHours = parseFloat(chip.dataset.h);
    };
  });

  modal.querySelector('#cancelStory').onclick = function() {
    modal.remove();
    try { URL.revokeObjectURL(previewUrl); } catch(e) {}
  };

  modal.querySelector('#shareStory').onclick = async function() {
    var caption = modal.querySelector('#storyCaption').value;
    var btn = modal.querySelector('#shareStory');
    var err = modal.querySelector('#storyErr');

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading...';
    err.textContent = '';

    var fd = new FormData();
    fd.append('media', file, file.name || 'story.jpg');
    fd.append('caption', caption);
    fd.append('expiresIn', String(selectedHours));

    console.log('[Story v4] POST /api/stories, size=' + (file.size/1024).toFixed(1) + 'KB, hours=' + selectedHours);

    try {
      var result = await api('/stories', { method: 'POST', body: fd });
      console.log('[Story v4] SUCCESS:', result);
      modal.remove();
      try { URL.revokeObjectURL(previewUrl); } catch(e) {}
      toast('✅ Story shared!');
      loadStories();
      setTimeout(loadStories, 800);
    } catch (e) {
      console.error('[Story v4] Upload FAILED:', e);
      err.textContent = '❌ ' + (e.message || 'Upload failed') + ' — check console';
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Try Again';
      toast('❌ ' + (e.message || 'Upload failed'));
    }
  };

  modal.onclick = function(e) {
    if (e.target === modal) { modal.remove(); try { URL.revokeObjectURL(previewUrl); } catch(e){} }
  };
}

/* ============ LIVE VIDEO VIEW COUNT ============ */
function attachLiveViewCounter(videoEl, storyId, currentCount) {
  if (!videoEl) return;
  var counted = false;
  var counter = videoEl.parentNode.querySelector('.live-view-count');
  if (!counter) {
    counter = document.createElement('div');
    counter.className = 'live-view-count';
    counter.innerHTML = '<i class="fa-solid fa-eye"></i> <span class="lvc-num">' + (currentCount || 0) + '</span>';
    videoEl.parentNode.appendChild(counter);
  }

  var bump = function() {
    if (counted) return;
    counted = true;
    console.log('[Story v4] Video started - counted as view');
  };

  videoEl.addEventListener('playing', bump);
  videoEl.addEventListener('play', bump);
  videoEl.addEventListener('timeupdate', function() {
    if (videoEl.currentTime > 0.5) bump();
  });
}

/* ============ OVERRIDE showStory (with live view counter) ============ */
var _originalShowStory = window.showStory;
/* ============ END STORY FIX v4 ============ */


/* ============ STORY FIX v5 LABEL (Mobile-Proof) ============ */
/* Uses <label> approach — NO JavaScript click needed */

function openAddStory() {
  console.log('=== [Story v5] openAddStory called (label-triggered) ===');
  // This function is now handled by label-for attribute
  // But keep it as fallback for programmatic calls
  var inp = document.getElementById('storyFileInput');
  if (!inp) { toast('❌ File input missing'); return; }
  try { inp.click(); } catch(e) { toast('❌ ' + e.message); }
}

// Initialize the story upload system ONCE at boot
function initStoryUploadSystem() {
  console.log('=== [Story v5] Initializing upload system ===');
  var inp = document.getElementById('storyFileInput');
  if (!inp) {
    console.error('[Story v5] storyFileInput NOT FOUND');
    return;
  }

  // Remove all existing listeners by cloning
  var fresh = inp.cloneNode(true);
  inp.parentNode.replaceChild(fresh, inp);
  inp = fresh;

  inp.addEventListener('change', function(e) {
    console.log('=== [Story v5] File selected via label ===');
    var f = e.target.files && e.target.files[0];
    if (!f) { console.log('[Story v5] No file'); return; }

    console.log('[Story v5] File:', f.name, '|', f.type, '|', (f.size/1024).toFixed(1) + 'KB');

    if (f.size > 100 * 1024 * 1024) {
      toast('❌ Too large: ' + (f.size/1024/1024).toFixed(1) + 'MB (max 100MB)');
      inp.value = '';
      return;
    }
    if (f.type.indexOf('image/') !== 0 && f.type.indexOf('video/') !== 0) {
      toast('❌ Only images/videos');
      inp.value = '';
      return;
    }

    var selectedFile = f;
    inp.value = ''; // allow re-selecting same file
    // Small delay to ensure input is fully reset
    setTimeout(function() { showStoryUploadModalV5(selectedFile); }, 50);
  });

  console.log('=== [Story v5] Upload system ready ===');
}

function showStoryUploadModalV5(file) {
  console.log('=== [Story v5] Opening upload modal ===');
  var isVideo = file.type.indexOf('video/') === 0;
  var previewUrl = URL.createObjectURL(file);

  var modal = document.createElement('div');
  modal.className = 'edit-modal';
  modal.innerHTML = '<div class="edit-modal-card" style="max-width:440px;">' +
    '<h3 style="display:flex;align-items:center;gap:8px;">' +
      '<i class="fa-solid fa-circle-plus" style="color:var(--purple);"></i>New Story' +
    '</h3>' +
    '<div class="story-preview">' +
      (isVideo
        ? '<video src="' + previewUrl + '" controls playsinline></video>'
        : '<img src="' + previewUrl + '"/>') +
    '</div>' +
    '<div style="margin-top:10px;font-size:12px;color:var(--text-4);display:flex;gap:12px;justify-content:center;">' +
      '<span><i class="fa-regular fa-file"></i> ' + esc(file.name || 'file') + '</span>' +
      '<span><i class="fa-solid fa-weight-hanging"></i> ' + (file.size/1024/1024).toFixed(2) + 'MB</span>' +
    '</div>' +
    '<label class="field" style="margin-top:12px;">' +
      '<i class="fa-solid fa-quote-left"></i>' +
      '<input id="storyCaption" placeholder="Add a caption (optional)..." maxlength="120"/>' +
    '</label>' +
    '<div style="margin-top:14px;">' +
      '<div style="font-size:12.5px;color:var(--text-3);margin-bottom:8px;font-weight:600;">' +
        '<i class="fa-solid fa-clock"></i> Story expires in:' +
      '</div>' +
      '<div class="duration-chips">' +
        '<button class="dur-chip" data-h="1">1h</button>' +
        '<button class="dur-chip" data-h="6">6h</button>' +
        '<button class="dur-chip" data-h="12">12h</button>' +
        '<button class="dur-chip active" data-h="24">24h</button>' +
      '</div>' +
    '</div>' +
    '<div class="edit-modal-actions" style="margin-top:18px;">' +
      '<button class="btn-ghost" id="cancelStory">Cancel</button>' +
      '<button class="btn-primary-sm" id="shareStory" style="padding:10px 22px;">' +
        '<i class="fa-solid fa-paper-plane"></i> Share Story' +
      '</button>' +
    '</div>' +
    '<p id="storyErr" style="margin-top:10px;font-size:12px;color:var(--red);min-height:14px;text-align:center;font-weight:500;"></p>' +
  '</div>';
  document.body.appendChild(modal);

  var selectedHours = 24;
  modal.querySelectorAll('.dur-chip').forEach(function(chip) {
    chip.onclick = function() {
      modal.querySelectorAll('.dur-chip').forEach(function(c) { c.classList.remove('active'); });
      chip.classList.add('active');
      selectedHours = parseFloat(chip.dataset.h);
    };
  });

  modal.querySelector('#cancelStory').onclick = function() {
    modal.remove();
    try { URL.revokeObjectURL(previewUrl); } catch(e) {}
  };

  modal.querySelector('#shareStory').onclick = async function() {
    var caption = modal.querySelector('#storyCaption').value;
    var btn = modal.querySelector('#shareStory');
    var err = modal.querySelector('#storyErr');

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading...';
    err.textContent = '';
    err.style.color = 'var(--red)';

    var fd = new FormData();
    fd.append('media', file, file.name || 'story.jpg');
    fd.append('caption', caption);
    fd.append('expiresIn', String(selectedHours));

    console.log('[Story v5] POST /api/stories — size=' + (file.size/1024).toFixed(1) + 'KB, hours=' + selectedHours);

    try {
      var result = await api('/stories', { method: 'POST', body: fd });
      console.log('[Story v5] ✅ SUCCESS:', result._id);
      modal.remove();
      try { URL.revokeObjectURL(previewUrl); } catch(e) {}
      toast('✅ Story shared!');
      loadStories();
      setTimeout(loadStories, 700);
    } catch (e) {
      console.error('[Story v5] ❌ FAILED:', e);
      err.textContent = '❌ ' + (e.message || 'Upload failed');
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Try Again';
      toast('❌ ' + (e.message || 'Upload failed'));
    }
  };

  modal.onclick = function(e) {
    if (e.target === modal) { modal.remove(); try { URL.revokeObjectURL(previewUrl); } catch(e){} }
  };
}

/* ============ OVERRIDE loadStories to use LABEL ============ */
function loadStories() {
  // Call the original data-fetching logic, but override the "Your Story" button
  // with a <label> wrapper
  api('/stories/mine').then(function(mine) {
    return api('/stories').then(function(all) {
      stories = [];
      mine.forEach(function(s) { stories.push(s); });
      var seen = {};
      all.forEach(function(s) {
        if (s.author._id === me._id) return;
        if (seen[s.author._id]) return;
        seen[s.author._id] = true;
        stories.push(s);
      });

      var bar = document.getElementById('storiesBar');
      if (!bar) return;

      var myStories = stories.filter(function(s) { return s.author._id === me._id; });
      var html = '';

      if (myStories.length > 0) {
        html += '<div class="story-item" data-own="1">' +
          '<div class="story-ring own">' +
            '<div class="story-ring-inner">' + av(me, 58) + '</div>' +
            '<label for="storyFileInput" class="story-plus" style="cursor:pointer;display:grid;">' +
              '<i class="fa-solid fa-plus"></i>' +
            '</label>' +
          '</div>' +
          '<div class="story-name">Your Story</div>' +
        '</div>';
      } else {
        html += '<label for="storyFileInput" class="story-item" style="cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px;width:68px;flex:none;">' +
          '<div class="story-ring add-new">' + av(me, 60) + '</div>' +
          '<div class="story-name">Your Story</div>' +
        '</label>';
      }

      seen = {};
      stories.forEach(function(s, i) {
        if (s.author._id === me._id) return;
        if (seen[s.author._id]) return;
        seen[s.author._id] = true;
        var userStories = stories.filter(function(x) { return x.author._id === s.author._id; });
        html += '<div class="story-item" data-author="' + s.author._id + '" data-idx="' + i + '">' +
          '<div class="story-ring ' + (userStories.length > 1 ? 'segments' : '') + '">' +
            av(s.author, 60) +
          '</div>' +
          '<div class="story-name">' + esc(s.author.name.split(' ')[0]) + '</div>' +
        '</div>';
      });

      bar.innerHTML = html;

      // Own stories click → open viewer
      var ownBtn = bar.querySelector('[data-own]');
      if (ownBtn) ownBtn.onclick = function(e) {
        if (e.target.closest('label')) return; // let label handle
        var ownIdx = stories.findIndex(function(s) { return s.author._id === me._id; });
        if (ownIdx >= 0) openStoryViewer(ownIdx);
      };

      // Others' stories
      bar.querySelectorAll('[data-author]').forEach(function(el) {
        el.onclick = function() {
          var authorId = el.dataset.author;
          var idx = stories.findIndex(function(s) { return s.author._id === authorId; });
          if (idx >= 0) openStoryViewer(idx);
        };
      });

      console.log('[Story v5] Stories loaded:', stories.length, '(mine:', myStories.length + ')');
    });
  }).catch(function(e) {
    console.error('[Story v5] loadStories failed:', e);
  });
}

/* ============ INIT ON BOOT ============ */
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initStoryUploadSystem);
} else {
  initStoryUploadSystem();
}
/* ============ END STORY FIX v5 ============ */


/* ============ POST VIDEO VIEW TRACKING ============ */
/* Tracks views when video plays - one view per user per post */

// Set of post IDs viewed in this session (to avoid duplicate calls)
var _viewedPosts = {};

function setupVideoViewTracking() {
  var videos = document.querySelectorAll('.post-media-wrap video, .post-media video');
  videos.forEach(function(video) {
    if (video.dataset.viewBound === '1') return;
    video.dataset.viewBound = '1';

    var post = video.closest('.post');
    if (!post) return;
    var postId = post.dataset.post;
    if (!postId) return;

    // Skip if author is me (own posts don't count)
    var authorLink = post.querySelector('.post-head a');
    // Get author id from DOM - use post's data
    var authorIdAttr = post.getAttribute('data-author-id');
    if (authorIdAttr && authorIdAttr === me._id) return;

    var counted = false;
    var bumpView = function() {
      if (counted) return;
      if (_viewedPosts[postId]) { counted = true; return; }
      counted = true;
      _viewedPosts[postId] = true;

      api('/posts/' + postId + '/view', { method: 'POST' }).then(function(r) {
        if (r.views !== undefined) {
          var el = document.querySelector('[data-stat="views"][data-id="' + postId + '"]');
          if (el) el.textContent = r.views;
        }
      }).catch(function() {});
    };

    // Count when video actually starts playing
    video.addEventListener('play', bumpView);
    video.addEventListener('playing', bumpView);
    video.addEventListener('timeupdate', function() {
      if (video.currentTime > 0.5) bumpView();
    });
  });
}

/* ---- Hook into bindPosts to re-scan videos ---- */
var _originalBindPosts = window.bindPosts;
if (typeof bindPosts === 'function') {
  var _prevBind = bindPosts;
  window.bindPosts = function() {
    _prevBind.apply(this, arguments);
    setTimeout(setupVideoViewTracking, 100);
  };
  // Also override the local bindPosts reference if accessible
  try { bindPosts = window.bindPosts; } catch(e) {}
}

/* ---- Socket: real-time view count updates ---- */
if (typeof socket !== 'undefined' && socket) {
  socket.on('post-view', function(data) {
    var el = document.querySelector('[data-stat="views"][data-id="' + data.postId + '"]');
    if (el) el.textContent = data.views;
  });
} else {
  // Retry after socket connects
  var _socketCheck = setInterval(function() {
    if (socket && socket.on) {
      clearInterval(_socketCheck);
      socket.on('post-view', function(data) {
        var el = document.querySelector('[data-stat="views"][data-id="' + data.postId + '"]');
        if (el) el.textContent = data.views;
      });
    }
  }, 500);
}

/* ---- Scan after every render ---- */
setInterval(setupVideoViewTracking, 800);

/* ============ END POST VIDEO VIEW TRACKING ============ */


/* ============ FACEBOOK REACTIONS v1 ============ */
var REACTION_META = {
  like:  { emoji: '👍', label: 'Like',  color: '#0071e3' },
  love:  { emoji: '❤️', label: 'Love',  color: '#f83d5d' },
  haha:  { emoji: '😆', label: 'Haha',  color: '#f7b125' },
  wow:   { emoji: '😮', label: 'Wow',   color: '#f7b125' },
  sad:   { emoji: '😢', label: 'Sad',   color: '#f7b125' },
  angry: { emoji: '😡', label: 'Angry', color: '#e9710f' }
};

function reactionHtml(counts) {
  counts = counts || {};
  var total = 0;
  var keys = Object.keys(counts).filter(function(k){ return counts[k] > 0; });
  keys.forEach(function(k){ total += counts[k]; });
  if (total === 0) return '';

  var html = '<span class="reaction-list">';
  var shown = 0;
  ['like','love','haha','wow','sad','angry'].forEach(function(k) {
    if (shown >= 3) return;
    if (counts[k] > 0) {
      html += '<span class="reaction-emoji" style="background:' + REACTION_META[k].color + '">' + REACTION_META[k].emoji + '</span>';
      shown++;
    }
  });
  html += '</span>';
  return html;
}

function countsFromReactions(reactions) {
  var c = { like:0, love:0, haha:0, wow:0, sad:0, angry:0 };
  (reactions || []).forEach(function(r) {
    if (c[r.type] !== undefined) c[r.type]++;
  });
  return c;
}

function myReaction(reactions) {
  if (!reactions) return null;
  var r = reactions.find(function(x) {
    var uid = (x.user && x.user._id) ? x.user._id : x.user;
    return uid === me._id || (uid && uid.toString && uid.toString() === me._id);
  });
  return r ? r.type : null;
}

/* ============ OVERRIDE renderPost with reactions ============ */
function renderPost(p) {
  var a = p.author || {};
  var owner = a._id === me._id;
  var reactions = p.reactions || [];
  var counts = countsFromReactions(reactions);
  var mine = myReaction(reactions);
  var totalReactions = 0;
  Object.keys(counts).forEach(function(k){ totalReactions += counts[k]; });
  // Fallback to likes if no reactions exist yet
  var displayCount = totalReactions || (p.likes || []).length;
  if (displayCount && totalReactions === 0) {
    counts = { like: displayCount, love:0, haha:0, wow:0, sad:0, angry:0 };
  }

  var mediaArr = p.media || [];
  var multi = mediaArr.length > 1 ? 'multi' : '';
  var mediaHtml = mediaArr.length ? '<div class="post-media ' + multi + '">' +
    mediaArr.map(function(m) {
      return (p.mediaType === 'video' || /\.(mp4|webm|mov|mkv)$/i.test(m))
        ? '<video src="' + m + '" controls playsinline></video>'
        : '<img src="' + m + '" loading="lazy"/>';
    }).join('') + '</div>' : '';

  var commentsHtml = (p.comments || []).map(renderComment).join('');

  var myReactionEmoji = mine ? REACTION_META[mine].emoji : '👍';
  var myReactionColor = mine ? REACTION_META[mine].color : 'var(--text-3)';
  var likeLabel = mine ? REACTION_META[mine].label : 'Like';

  return '<article class="post" data-post="' + p._id + '" data-author-id="' + a._id + '">' +
    '<div class="post-head">' +
      '<a href="#/u/' + esc(a.username || '') + '">' + av(a, 44) + '</a>' +
      '<div class="who">' +
        '<div class="name"><a href="#/u/' + esc(a.username || '') + '">' + esc(a.name || 'User') + '</a> <i class="fa-solid fa-circle-check verified"></i></div>' +
        '<div class="handle">@' + esc(a.username || '') + ' · ' + ago(p.createdAt) + '</div>' +
      '</div>' +
      (owner ? '<button class="more-btn del-btn" data-id="' + p._id + '" title="Options"><i class="fa-solid fa-ellipsis"></i></button>' : '<button class="more-btn" data-id="' + p._id + '" title="Options"><i class="fa-solid fa-ellipsis"></i></button>') +
    '</div>' +
    (p.text ? '<div class="post-text">' + esc(p.text) + '</div>' : '') +
    mediaHtml +
    '<div class="post-stats">' +
      (displayCount > 0 ? '<span class="post-stat-reactions" data-react-wrap="' + p._id + '">' + reactionHtml(counts) + ' <b data-stat="reactions" data-id="' + p._id + '">' + displayCount + '</b></span>' : '<span class="post-stat-reactions" data-react-wrap="' + p._id + '"></span>') +
      '<span><b data-stat="comments" data-id="' + p._id + '">' + (p.comments || []).length + '</b> comments</span>' +
      '<span><b data-stat="shares" data-id="' + p._id + '">' + (p.shares || 0) + '</b> shares</span>' +
      (p.mediaType === 'video' ? '<span class="post-views-stat" title="Total views / unique viewers"><i class="fa-solid fa-eye"></i> <b data-stat="views" data-id="' + p._id + '">' + (p.views || 0) + '</b> views' + ((p.viewers && p.viewers.length) ? '<span class="unique-part"> · <b data-stat="unique" data-id="' + p._id + '">' + p.viewers.length + '</b> unique</span>' : '') + '</span>' : '') +
    '</div>' +
    '<div class="post-actions">' +
      '<div class="react-btn-wrap">' +
        '<button class="act react-trigger" data-id="' + p._id + '" style="color:' + myReactionColor + '">' +
          '<span class="ico react-emoji-current">' + myReactionEmoji + '</span> ' + likeLabel +
        '</button>' +
        '<div class="reaction-picker" data-picker="' + p._id + '">' +
          ['like','love','haha','wow','sad','angry'].map(function(k) {
            var m = REACTION_META[k];
            return '<button class="reaction-opt" data-react="' + k + '" data-id="' + p._id + '" title="' + m.label + '" style="--rc:' + m.color + '">' + m.emoji + '</button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<button class="act comment-toggle" data-id="' + p._id + '"><i class="ico fa-regular fa-comment"></i> Comment</button>' +
      '<button class="act save-btn" data-id="' + p._id + '"><i class="ico fa-regular fa-bookmark"></i> Save</button>' +
      '<button class="act share-btn" data-id="' + p._id + '" data-user="' + esc(a.username || '') + '"><i class="ico fa-solid fa-arrow-up-from-bracket"></i> Share</button>' +
    '</div>' +
    '<div class="comments hidden" data-cw="' + p._id + '">' +
      '<div data-comments="' + p._id + '">' + commentsHtml + '</div>' +
      '<div class="comment-form">' +
        av(me, 32) +
        '<input placeholder="Add a comment..." data-cin="' + p._id + '"/>' +
        '<button data-cs="' + p._id + '"><i class="fa-solid fa-arrow-up"></i></button>' +
      '</div>' +
    '</div>' +
  '</article>';
}

/* ============ Reaction interactions ============ */
function bindReactions() {
  document.querySelectorAll('.react-trigger').forEach(function(btn) {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';

    var postId = btn.dataset.id;
    var wrap = btn.closest('.react-btn-wrap');
    if (!wrap) return;
    var picker = wrap.querySelector('.reaction-picker');

    // Long-press (mobile) / hover (desktop) → show picker
    var holdTimer = null;
    var isOpen = false;

    var showPicker = function() {
      picker.classList.add('open');
      isOpen = true;
    };
    var hidePicker = function() {
      picker.classList.remove('open');
      isOpen = false;
    };

    // Desktop: hover
    wrap.addEventListener('mouseenter', showPicker);
    wrap.addEventListener('mouseleave', function() {
      setTimeout(function() {
        if (!wrap.matches(':hover')) hidePicker();
      }, 250);
    });

    // Mobile: long-press
    wrap.addEventListener('touchstart', function(e) {
      holdTimer = setTimeout(showPicker, 400);
    }, { passive: true });
    wrap.addEventListener('touchend', function() {
      clearTimeout(holdTimer);
    });
    wrap.addEventListener('touchmove', function() {
      clearTimeout(holdTimer);
    }, { passive: true });

    // Tap on button → quick like/unlike (if picker not open)
    btn.addEventListener('click', function(e) {
      if (isOpen) return;
      e.preventDefault();
      var current = btn.querySelector('.react-emoji-current').textContent;
      var reaction = current !== '👍' ? current : null;
      // If currently has reaction, remove it. Else → like
      var type = btn.style.color && btn.style.color.indexOf('var(--text-3)') === -1 ? null : 'like';
      // Simpler: check if there is an existing reaction
      var post = btn.closest('.post');
      var hasReaction = post.querySelector('.post-stat-reactions .reaction-list');
      var sendType = hasReaction ? 'like' : 'like';
      // Actually: call like endpoint - toggle
      api('/posts/' + postId + '/like', { method: 'POST' }).then(function(r) {
        if (r.liked) {
          return api('/posts/' + postId + '/react', { method: 'POST', body: { type: 'like' } });
        } else {
          return api('/posts/' + postId + '/react', { method: 'POST', body: { type: 'like' } });
        }
      }).then(function() {
        loadFeedRefresh();
      }).catch(function(){});
    });
  });

  // Reaction option buttons
  document.querySelectorAll('.reaction-opt').forEach(function(btn) {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', async function(e) {
      e.stopPropagation();
      var postId = btn.dataset.id;
      var type = btn.dataset.react;
      try {
        var r = await api('/posts/' + postId + '/react', { method: 'POST', body: { type: type } });
        updatePostReactions(postId, r.mine, r.counts);
        // Close picker
        btn.closest('.reaction-picker').classList.remove('open');
      } catch (e) { toast(e.message); }
    });
  });

  // Click outside → close all pickers
  if (!window._reactOutsideBound) {
    window._reactOutsideBound = true;
    document.addEventListener('click', function(e) {
      if (!e.target.closest('.react-btn-wrap')) {
        document.querySelectorAll('.reaction-picker.open').forEach(function(p) {
          p.classList.remove('open');
        });
      }
    });
  }
}

function updatePostReactions(postId, mine, counts) {
  var post = document.querySelector('[data-post="' + postId + '"]');
  if (!post) return;
  var trigger = post.querySelector('.react-trigger');
  if (trigger) {
    var meta = mine ? REACTION_META[mine] : null;
    trigger.querySelector('.react-emoji-current').textContent = meta ? meta.emoji : '👍';
    trigger.style.color = meta ? meta.color : 'var(--text-3)';
    // Update label text
    var label = trigger.childNodes[trigger.childNodes.length - 1];
    trigger.innerHTML = '<span class="ico react-emoji-current">' + (meta ? meta.emoji : '👍') + '</span> ' + (meta ? meta.label : 'Like');
  }
  // Update reactions strip
  var strip = post.querySelector('[data-react-wrap="' + postId + '"]');
  var countEl = post.querySelector('[data-stat="reactions"][data-id="' + postId + '"]');
  var total = 0;
  Object.keys(counts || {}).forEach(function(k) { total += counts[k]; });
  if (strip) {
    if (total > 0) {
      strip.innerHTML = reactionHtml(counts) + ' <b data-stat="reactions" data-id="' + postId + '">' + total + '</b>';
    } else {
      strip.innerHTML = '';
    }
  }
}

function loadFeedRefresh() {
  if (currentView === 'home' || currentView === 'explore') {
    // Only refresh reactions, don't re-render whole feed
    // Fetch only the affected post? For simplicity, skip full reload.
  }
}

/* ============ Hook into bindPosts to also bind reactions ============ */
var _previousBindPosts = window.bindPosts;
if (typeof bindPosts === 'function') {
  var _origBP = bindPosts;
  window.bindPosts = function() {
    _origBP.apply(this, arguments);
    setTimeout(function() {
      bindReactions();
    }, 80);
  };
  try { bindPosts = window.bindPosts; } catch(e) {}
}
setInterval(bindReactions, 700);

/* ============ SOCKET: real-time reaction update ============ */
(function setupSocketReact() {
  var check = setInterval(function() {
    if (socket && socket.on) {
      clearInterval(check);
      socket.on('post-reaction', function(data) {
        var post = document.querySelector('[data-post="' + data.postId + '"]');
        if (!post) return;
        var strip = post.querySelector('[data-react-wrap="' + data.postId + '"]');
        var total = 0;
        Object.keys(data.counts || {}).forEach(function(k){ total += data.counts[k]; });
        if (strip) {
          if (total > 0) {
            strip.innerHTML = reactionHtml(data.counts) + ' <b data-stat="reactions" data-id="' + data.postId + '">' + total + '</b>';
          } else {
            strip.innerHTML = '';
          }
        }
      });
    }
  }, 400);
})();

/* ============ POST/VIDEO SEARCH BY TEXT ============ */
async function searchPosts(q) {
  try {
    var posts = await api('/posts/search?q=' + encodeURIComponent(q));
    return posts;
  } catch (e) { return []; }
}

// Extend global search with tabs
function setupSearchTabs() {
  var box = document.getElementById('searchResults');
  if (!box || box.dataset.tabsSetup === '1') return;
  box.dataset.tabsSetup = '1';
}

/* ============ STORY FACEBOOK-LIKE IMPROVEMENTS ============ */
function improveStoryResponsive() {
  var sv = document.getElementById('storyViewer');
  if (!sv || sv.dataset.improved === '1') return;
  sv.dataset.improved = '1';

  // Add swipe-friendly class
  sv.classList.add('story-facebook-style');

  // Prevent body scroll
  if (!sv.classList.contains('hidden')) {
    document.body.style.overflow = 'hidden';
  }
}
setInterval(improveStoryResponsive, 800);

/* ============ END FACEBOOK REACTIONS v1 ============ */


/* ============ STORY FULLSCREEN v6 ============ */
/* Overrides showStory to render full-screen with proper scaling */

function showStory() {
  var s = stories[currentStoryIdx];
  if (!s) return closeStory();
  var group = getGroupStories();
  var groupPos = group.findIndex(function(x){ return x._id === s._id; });
  var isMine = s.author._id === me._id;

  // Update viewer meta
  $('#storyAvatar').innerHTML = av(s.author, 36);
  $('#storyName').textContent = s.author.name + (isMine ? ' (You)' : '');
  $('#storyTime').textContent = ago(s.createdAt);

  // Caption — overlay at bottom
  var capEl = document.getElementById('storyCaption');
  if (capEl) {
    capEl.textContent = s.caption || '';
    capEl.style.display = s.caption ? 'block' : 'none';
  }

  // Segment bars (multi-story)
  var segHtml = '';
  if (group.length > 1) {
    segHtml = '<div class="story-segments">';
    group.forEach(function(g, i) {
      var cls = i < groupPos ? 'done' : i === groupPos ? 'active' : 'idle';
      segHtml += '<div class="seg-bar ' + cls + '"><div class="seg-fill"></div></div>';
    });
    segHtml += '</div>';
  }
  var head = document.querySelector('#storyViewer .story-head');
  var segs = head.querySelector('.story-segments');
  if (segs) segs.remove();
  if (group.length > 1) head.insertAdjacentHTML('afterbegin', segHtml);

  // Media — full screen
  var media = $('#storyMedia');
  var isVideo = s.mediaType === 'video';
  media.innerHTML = isVideo
    ? '<video src="' + s.media + '" autoplay playsinline muted playsinline></video>'
    : '<img src="' + s.media + '"/>';

  // Mark as viewed
  if (!isMine) {
    api('/stories/' + s._id + '/view', { method: 'POST' }).then(function(r) {
      s.viewerCount = r.viewerCount;
      var el = document.querySelector('#storyViewer .story-view-count .vc-num');
      if (el) el.textContent = r.viewerCount;
      var lbl = document.querySelector('#storyViewer .story-view-count .vc-label');
      if (lbl) lbl.textContent = r.viewerCount === 1 ? 'view' : 'views';
    }).catch(function(){});
  }

  // Delete button (own story)
  var oldDel = document.querySelector('#storyViewer .story-del');
  if (oldDel) oldDel.remove();
  if (isMine) {
    var del = document.createElement('button');
    del.className = 'story-del';
    del.innerHTML = '<i class="fa-regular fa-trash-can"></i>';
    del.onclick = async function() {
      if (!confirm('Delete this story?')) return;
      try {
        await api('/stories/' + s._id, { method: 'DELETE' });
        toast('Story deleted');
        closeStory();
      } catch (e) { toast(e.message); }
    };
    document.getElementById('storyViewer').appendChild(del);
  }

  // Reactions (not for own)
  var oldRb = document.querySelector('#storyViewer .story-reactions');
  if (oldRb) oldRb.remove();
  if (!isMine) {
    var rb = document.createElement('div');
    rb.className = 'story-reactions';
    ['❤️','😂','😮','😍','👏','🔥'].forEach(function(e) {
      var b = document.createElement('button');
      b.textContent = e;
      b.onclick = function() {
        api('/stories/' + s._id + '/react', { method: 'POST', body: { emoji: e } })
          .then(function(){ toast(e + ' sent'); }).catch(function(){});
      };
      rb.appendChild(b);
    });
    document.getElementById('storyViewer').appendChild(rb);
  }

  // View count button (bottom-right, always visible)
  var oldVc = document.querySelector('#storyViewer .story-view-count');
  if (oldVc) oldVc.remove();
  var vc = document.createElement('button');
  vc.className = 'story-view-count';
  var vnum = s.viewerCount || 0;
  vc.innerHTML = '<i class="fa-solid fa-eye"></i> <span class="vc-num">' + vnum + '</span> <span class="vc-label">' + (vnum === 1 ? 'view' : 'views') + '</span>';
  vc.onclick = function(e) {
    e.stopPropagation();
    showViewersList(s._id);
  };
  document.getElementById('storyViewer').appendChild(vc);

  // Progress bar
  clearTimeout(window._storyTm);
  clearInterval(storyTimer);
  var fill = $('#storyProgressFill');
  var duration = isVideo ? 15000 : 5000;
  if (fill) {
    fill.style.transition = 'none';
    fill.style.width = '0%';
    setTimeout(function() {
      fill.style.transition = 'width ' + duration + 'ms linear';
      fill.style.width = '100%';
    }, 50);
  }
  window._storyTm = setTimeout(nextStory, duration);
  storyPlaying = true;
}

function showViewersList(storyId) {
  var modal = document.createElement('div');
  modal.className = 'edit-modal viewer-modal';
  modal.innerHTML = '<div class="viewer-modal-card">' +
    '<div class="viewer-modal-head">' +
      '<h3><i class="fa-solid fa-eye"></i> Viewers</h3>' +
      '<button id="closeViewers"><i class="fa-solid fa-xmark"></i></button>' +
    '</div>' +
    '<div class="viewer-modal-body" id="viewersList"><div class="loader"><div class="spin"></div></div></div>' +
  '</div>';
  document.body.appendChild(modal);

  modal.querySelector('#closeViewers').onclick = function(){ modal.remove(); };
  modal.onclick = function(e){ if (e.target === modal) modal.remove(); };

  api('/stories/' + storyId + '/viewers').then(function(data) {
    var list = modal.querySelector('#viewersList');
    var viewers = data.viewers || [];
    var count = data.count || 0;

    if (viewers.length === 0) {
      list.innerHTML = '<div class="viewer-empty"><i class="fa-regular fa-eye"></i><p>No views yet</p></div>';
      return;
    }

    list.innerHTML = viewers.map(function(v) {
      var u = v.user || {};
      return '<div class="viewer-row" data-username="' + esc(u.username || '') + '">' +
        av(u, 44) +
        '<div class="viewer-info">' +
          '<div class="viewer-name">' + esc(u.name || 'User') + '</div>' +
          '<div class="viewer-handle">@' + esc(u.username || '') + '</div>' +
        '</div>' +
        '<div class="viewer-time">' + ago(v.at) + '</div>' +
      '</div>';
    }).join('');

    // Click viewer → go to profile
    list.querySelectorAll('.viewer-row').forEach(function(row) {
      row.onclick = function() {
        var un = row.dataset.username;
        if (un) {
          modal.remove();
          closeStory();
          location.hash = '#/u/' + un;
        }
      };
    });

    // Update heading
    var head = modal.querySelector('.viewer-modal-head h3');
    if (head) head.innerHTML = '<i class="fa-solid fa-eye"></i> ' + count + ' ' + (count === 1 ? 'view' : 'views');
  }).catch(function(e) {
    modal.querySelector('#viewersList').innerHTML = '<div class="viewer-empty"><p>Could not load viewers</p></div>';
  });
}

/* ============ STORY FACEBOOK-LIKE FULLSCREEN ============ */
function enforceFullscreenStory() {
  var sv = document.getElementById('storyViewer');
  if (!sv || sv.classList.contains('hidden')) return;
  sv.classList.add('story-v6');
  var vh = window.innerHeight;
  var vw = window.innerWidth;
  sv.style.height = vh + 'px';
  sv.style.width = vw + 'px';
  var media = document.getElementById('storyMedia');
  if (media) {
    media.style.height = vh + 'px';
    media.style.width = vw + 'px';
  }
}
setInterval(enforceFullscreenStory, 300);

/* ============ END STORY FULLSCREEN v6 ============ */


/* ============ COMMENT SEND SAFETY v2 ============ */
/* Global fallback: any [data-cs] click anywhere sends the comment */
document.addEventListener('click', function(e) {
  var btn = e.target.closest('[data-cs]');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  var postId = btn.dataset.cs;
  if (postId) {
    console.log('[Comment] Sending via global handler:', postId);
    if (typeof sendComment === 'function') {
      sendComment(postId);
    }
  }
}, true);

/* Keyboard: ensure Enter sends comment even if bound differently */
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Enter') return;
  var input = e.target.closest('[data-cin]');
  if (!input) return;
  if (e.shiftKey) return; // allow shift+enter for newline if needed
  e.preventDefault();
  var postId = input.dataset.cin;
  if (postId && typeof sendComment === 'function') {
    sendComment(postId);
  }
}, true);

/* Ensure send button has a fresh binding after every render */
setInterval(function() {
  document.querySelectorAll('.comment-form button[data-cs]').forEach(function(b) {
    if (b.dataset.boundSafe === '1') return;
    b.dataset.boundSafe = '1';
    b.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      var postId = b.dataset.cs;
      if (postId && typeof sendComment === 'function') {
        sendComment(postId);
      }
    }, true);
  });
}, 700);

/* ============ END COMMENT SEND SAFETY ============ */


/* ============ COMMENT DEDUP v3 ============ */
(function(){
  if (typeof sendComment !== 'function') {
    console.log('[Comment Dedup] sendComment not found, skipping');
    return;
  }
  var _locks = {};
  var _orig = sendComment;
  sendComment = async function(pid) {
    if (!pid) return;
    var now = Date.now();
    if (_locks[pid] && (now - _locks[pid]) < 800) {
      console.log('[Comment Dedup] Blocked duplicate for', pid);
      return;
    }
    _locks[pid] = now;

    // Clear input immediately so user can't double-tap
    var input = document.querySelector('[data-cin="' + pid + '"]');
    if (input) input.value = '';

    try {
      return await _orig.call(this, pid);
    } catch (e) {
      console.error('[Comment Dedup] Send failed:', e);
    }
  };
  console.log('[Comment Dedup] Lock installed');
})();

/* ============ REMOVE DUPLICATE HANDLERS ============ */
(function(){
  // Remove global click safety handler (it's what caused duplicates)
  // We do this by removing the event listener that was attached with capture=true
  // Unfortunately we can't remove it directly, so we install a blocker flag
  window._commentDedupActive = true;
})();

/* ============ END COMMENT DEDUP v3 ============ */


/* ============ SENDCOMMENT v3 FINAL ============ */
/* This overrides all previous sendComment versions (hoisting) */
var _sendLocks = {};

async function sendComment(pid) {
  if (!pid) return;
  var now = Date.now();
  if (_sendLocks[pid] && (now - _sendLocks[pid]) < 700) {
    return; // block duplicate
  }
  _sendLocks[pid] = now;

  var input = document.querySelector('[data-cin="' + pid + '"]');
  if (!input) {
    console.warn('[Comment] Input not found for', pid);
    return;
  }
  var text = (input.value || '').trim();
  if (!text) {
    // no toast — silent (empty comment should just skip)
    return;
  }

  // Clear input & adjust height
  input.value = '';

  try {
    var c = await api('/posts/' + pid + '/comment', { method: 'POST', body: { text: text } });
    var box = document.querySelector('[data-comments="' + pid + '"]');
    if (box && !box.querySelector('[data-cid="' + c._id + '"]')) {
      box.insertAdjacentHTML('beforeend', renderComment(c));
      var cnt = document.querySelector('[data-stat="comments"][data-id="' + pid + '"]');
      if (cnt) cnt.textContent = (+cnt.textContent) + 1;
    }
    console.log('[Comment] Sent:', c._id);
  } catch (e) {
    toast(e.message || 'Comment failed');
    console.error('[Comment] Failed:', e);
    // Restore text so user doesn't lose it
    input.value = text;
  }
}

/* Remove any global handlers that could double-fire */
window._commentDedupActive = false;
console.log('[Comment] v3 installed');
/* ============ END SENDCOMMENT v3 FINAL ============ */


/* ============ FINAL SENDCOMMENT OVERRIDE v1 ============ */
/* This runs LAST after every other patch.
   It completely replaces sendComment so old wrappers cannot interfere. */
(function() {
  window.__commentLocks = {};

  var impl = async function(pid) {
    if (!pid) return;
    var now = Date.now();
    if (window.__commentLocks[pid] && (now - window.__commentLocks[pid]) < 700) {
      return;
    }
    window.__commentLocks[pid] = now;

    var input = document.querySelector('[data-cin="' + pid + '"]');
    if (!input) return;

    var text = (input.value || '').trim();
    if (!text) return;

    // Clear only AFTER reading
    input.value = '';

    try {
      var c = await api('/posts/' + pid + '/comment', { method: 'POST', body: { text: text } });
      var box = document.querySelector('[data-comments="' + pid + '"]');
      if (box && !box.querySelector('[data-cid="' + c._id + '"]')) {
        box.insertAdjacentHTML('beforeend', renderComment(c));
        var cnt = document.querySelector('[data-stat="comments"][data-id="' + pid + '"]');
        if (cnt) cnt.textContent = (+cnt.textContent) + 1;
      }
    } catch (e) {
      toast(e.message || 'Comment failed');
      input.value = text;
    }
  };

  // Reassign the global + local binding
  window.sendComment = impl;
  try { sendComment = impl; } catch (e) {}
})();

/* Re-bind all comment buttons to use the new sendComment */
(function() {
  setInterval(function() {
    document.querySelectorAll('.comment-form button[data-cs]').forEach(function(b) {
      if (b.dataset.csBound === 'v1final') return;
      b.dataset.csBound = 'v1final';
      b.onclick = function(e) {
        e.preventDefault();
        e.stopPropagation();
        var pid = b.dataset.cs;
        if (pid) window.sendComment(pid);
      };
    });
  }, 500);
})();

/* Re-bind Enter key inside comment inputs */
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Enter') return;
  var input = e.target.closest('[data-cin]');
  if (!input) return;
  if (e.shiftKey) return;
  e.preventDefault();
  e.stopPropagation();
  var pid = input.dataset.cin;
  if (pid) window.sendComment(pid);
}, true);
/* ============ END FINAL SENDCOMMENT OVERRIDE v1 ============ */


/* ============ COMMENT DEDUP FINAL v4 ============ */
/* THE ROOT FIX:
   1. renderComment now includes data-cid attribute
   2. sendComment checks [data-cid] before appending
   3. Socket handler is rebound with the same dedup check
   4. Global click + Enter handlers ensure single-fire
*/

// 1. Render comment WITH data-cid
function renderComment(c) {
  var u = (c && c.user) ? c.user : {};
  var cid = (c && c._id) ? String(c._id) : ('t' + Date.now() + Math.random());
  return '<div class="comment" data-cid="' + cid + '">' +
    av(u, 32) +
    '<div class="bubble">' +
      '<div class="cname">' + esc(u.name || 'User') + '</div>' +
      '<div class="ctext">' + esc(c.text || '') + '</div>' +
      '<div class="ctime">' + ago(c.createdAt || Date.now()) + '</div>' +
    '</div>' +
  '</div>';
}

// 2. sendComment with dedup check
var __commentLocks = {};
async function sendComment(pid) {
  if (!pid) return;
  var now = Date.now();
  if (__commentLocks[pid] && (now - __commentLocks[pid]) < 700) {
    console.log('[Comment] Lock blocked');
    return;
  }
  __commentLocks[pid] = now;

  var input = document.querySelector('[data-cin="' + pid + '"]');
  if (!input) return;
  var text = (input.value || '').trim();
  if (!text) return;
  input.value = '';

  try {
    var c = await api('/posts/' + pid + '/comment', { method: 'POST', body: { text: text } });
    if (!c || !c._id) return;
    var box = document.querySelector('[data-comments="' + pid + '"]');
    if (!box) return;
    if (box.querySelector('[data-cid="' + c._id + '"]')) {
      console.log('[Comment] Already in DOM, skipped');
      return;
    }
    box.insertAdjacentHTML('beforeend', renderComment(c));
    var cnt = document.querySelector('[data-stat="comments"][data-id="' + pid + '"]');
    if (cnt) cnt.textContent = (+cnt.textContent) + 1;
    console.log('[Comment] Rendered via API:', c._id);
  } catch (e) {
    toast(e.message || 'Comment failed');
    input.value = text;
  }
}

// 3. Rebind socket handler with dedup
(function patchSocketComment() {
  var check = setInterval(function() {
    if (typeof socket !== 'undefined' && socket && typeof socket.off === 'function') {
      clearInterval(check);
      socket.off('post-comment');
      socket.on('post-comment', function(data) {
        if (!data || !data.postId || !data.comment) return;
        var c = data.comment;
        var box = document.querySelector('[data-comments="' + data.postId + '"]');
        if (!box) return;
        if (c._id && box.querySelector('[data-cid="' + c._id + '"]')) {
          console.log('[Comment] Socket dup skipped:', c._id);
          return;
        }
        box.insertAdjacentHTML('beforeend', renderComment(c));
        var cnt = document.querySelector('[data-stat="comments"][data-id="' + data.postId + '"]');
        if (cnt) cnt.textContent = (+cnt.textContent) + 1;
        console.log('[Comment] Rendered via socket:', c._id);
      });
      console.log('[Comment] Socket handler rebound with dedup');
    }
  }, 300);
})();

// 4. Global click + Enter handlers (single-fire)
document.addEventListener('click', function(e) {
  var btn = e.target.closest('[data-cs]');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  var pid = btn.dataset.cs;
  if (pid) sendComment(pid);
}, true);

document.addEventListener('keydown', function(e) {
  if (e.key !== 'Enter') return;
  var input = e.target.closest('[data-cin]');
  if (!input) return;
  if (e.shiftKey) return;
  e.preventDefault();
  e.stopPropagation();
  var pid = input.dataset.cin;
  if (pid) sendComment(pid);
}, true);

// 5. Also handle button re-bind after render
setInterval(function() {
  document.querySelectorAll('.comment-form button[data-cs]').forEach(function(b) {
    if (b.dataset.csBound === 'v4') return;
    b.dataset.csBound = 'v4';
    b.onclick = function(e) {
      e.preventDefault();
      e.stopPropagation();
      var pid = b.dataset.cs;
      if (pid) sendComment(pid);
    };
  });
}, 600);

console.log('[Comment] DEDUP FINAL v4 installed');
/* ============ END COMMENT DEDUP FINAL v4 ============ */


/* ============ STORY CLOSE FIX v7 ============ */
/* Rebind close/prev/next/delete buttons after every story render */

function bindStoryControls() {
  var sv = document.getElementById('storyViewer');
  if (!sv || sv.classList.contains('hidden')) return;

  // Close button
  var closeBtn = document.getElementById('closeStory');
  if (closeBtn && closeBtn.dataset.bound !== 'v7') {
    closeBtn.dataset.bound = 'v7';
    closeBtn.onclick = function(e) {
      e.preventDefault();
      e.stopPropagation();
      closeStory();
    };
    closeBtn.ontouchstart = function(e) {
      e.stopPropagation();
    };
  }

  // Prev button
  var prevBtn = document.getElementById('prevStory');
  if (prevBtn && prevBtn.dataset.bound !== 'v7') {
    prevBtn.dataset.bound = 'v7';
    prevBtn.onclick = function(e) {
      e.preventDefault();
      e.stopPropagation();
      prevStory();
    };
  }

  // Next button
  var nextBtn = document.getElementById('nextStory');
  if (nextBtn && nextBtn.dataset.bound !== 'v7') {
    nextBtn.dataset.bound = 'v7';
    nextBtn.onclick = function(e) {
      e.preventDefault();
      e.stopPropagation();
      nextStory();
    };
  }

  // Delete button (own story)
  var delBtn = document.querySelector('#storyViewer .story-del');
  if (delBtn && delBtn.dataset.bound !== 'v7') {
    delBtn.dataset.bound = 'v7';
    delBtn.onclick = async function(e) {
      e.preventDefault();
      e.stopPropagation();
      var s = stories[currentStoryIdx];
      if (!s) return;
      if (!confirm('Delete this story?')) return;
      try {
        await api('/stories/' + s._id, { method: 'DELETE' });
        toast('Story deleted');
        closeStory();
      } catch (err) { toast(err.message); }
    };
  }

  // Viewers button
  var vcBtn = document.querySelector('#storyViewer .story-view-count');
  if (vcBtn && vcBtn.dataset.bound !== 'v7') {
    vcBtn.dataset.bound = 'v7';
    vcBtn.onclick = function(e) {
      e.preventDefault();
      e.stopPropagation();
      var s = stories[currentStoryIdx];
      if (s) showViewersList(s._id);
    };
  }
}

// Run frequently to catch new story renders
setInterval(bindStoryControls, 400);

// Also bind immediately after any showStory call
if (typeof window.showStory === 'function') {
  var _origShowStory = window.showStory;
  window.showStory = function() {
    _origShowStory.apply(this, arguments);
    setTimeout(bindStoryControls, 60);
  };
}

// Bind on hidden class change
(function watchStoryViewer() {
  var sv = document.getElementById('storyViewer');
  if (!sv) { setTimeout(watchStoryViewer, 500); return; }
  var obs = new MutationObserver(function() {
    if (!sv.classList.contains('hidden')) {
      setTimeout(bindStoryControls, 30);
    }
  });
  obs.observe(sv, { attributes: true, attributeFilter: ['class'] });
})();

console.log('[Story] Close fix v7 installed');
/* ============ END STORY CLOSE FIX v7 ============ */


/* ============ VIEW TRACK YOUTUBE v1 ============ */
/* Every play counts + 5-second cooldown per video to avoid spam */
(function() {
  var cooldowns = {};   // postId -> lastCountTime
  var COOLDOWN_MS = 5000;  // 5 seconds between counts on same video

  function trackVideoView(video) {
    if (video.dataset.viewTracked === 'v1') return;
    video.dataset.viewTracked = 'v1';

    var post = video.closest('.post');
    if (!post) return;
    var postId = post.dataset.post;
    if (!postId) return;
    var authorId = post.getAttribute('data-author-id');

    var counted = false;

    function bumpView() {
      // Skip own videos
      if (authorId && authorId === me._id) return;

      // Cooldown — don't count more than once per 5 seconds
      var now = Date.now();
      if (cooldowns[postId] && (now - cooldowns[postId]) < COOLDOWN_MS) return;
      cooldowns[postId] = now;

      console.log('[View] Counting play for', postId);
      api('/posts/' + postId + '/view', { method: 'POST' }).then(function(r) {
        if (r.views !== undefined) {
          var el = document.querySelector('[data-stat="views"][data-id="' + postId + '"]');
          if (el) el.textContent = r.views;

          // Update unique viewers tooltip if exists
          var uniqueEl = document.querySelector('[data-stat="unique"][data-id="' + postId + '"]');
          if (uniqueEl && r.unique !== undefined) uniqueEl.textContent = r.unique;
        }
      }).catch(function(e){ console.log('[View] Failed:', e.message); });
    }

    // Count on 'play' event
    video.addEventListener('play', function() {
      // Slight delay to make sure user actually watches
      setTimeout(bumpView, 2000);
    });

    // Fallback for autoplay
    video.addEventListener('playing', function() {
      if (video.currentTime > 0.5) bumpView();
    });
  }

  // Scan for new videos every 800ms
  setInterval(function() {
    document.querySelectorAll('.post-media-wrap video, .post-media video').forEach(trackVideoView);
  }, 800);

  // Initial scan
  setTimeout(function() {
    document.querySelectorAll('.post-media-wrap video, .post-media video').forEach(trackVideoView);
  }, 500);

  console.log('[View] YouTube-style tracking v1 installed');
})();

/* ============ END VIEW TRACK YOUTUBE v1 ============ */


/* ============ VIEWERS LIST FIX v2 ============ */
function showViewersList(storyId) {
  console.log('[Viewers] Opening list for story:', storyId);

  // Build modal
  var modal = document.createElement('div');
  modal.className = 'edit-modal viewer-modal';
  modal.innerHTML = '<div class="viewer-modal-card">' +
    '<div class="viewer-modal-head">' +
      '<h3><i class="fa-solid fa-eye"></i> Viewers</h3>' +
      '<button id="closeViewers"><i class="fa-solid fa-xmark"></i></button>' +
    '</div>' +
    '<div class="viewer-modal-body" id="viewersList"><div class="loader"><div class="spin"></div></div></div>' +
  '</div>';
  document.body.appendChild(modal);

  modal.querySelector('#closeViewers').onclick = function(){ modal.remove(); };
  modal.onclick = function(e){ if (e.target === modal) modal.remove(); };

  // Fetch viewers
  api('/stories/' + storyId + '/viewers').then(function(data) {
    console.log('[Viewers] Received:', data);
    var list = modal.querySelector('#viewersList');
    var viewers = data.viewers || [];
    var count = data.count || 0;

    // Update heading with count
    var head = modal.querySelector('.viewer-modal-head h3');
    if (head) head.innerHTML = '<i class="fa-solid fa-eye"></i> ' + count + ' ' + (count === 1 ? 'view' : 'views');

    if (viewers.length === 0) {
      list.innerHTML = '<div class="viewer-empty"><i class="fa-regular fa-eye"></i><p>No views yet</p></div>';
      return;
    }

    list.innerHTML = viewers.map(function(v) {
      var u = v.user || {};
      var avatarHtml = u.avatar
        ? '<img src="' + u.avatar + '" class="avatar" style="width:44px;height:44px" alt=""/>'
        : '<div class="avatar-fb" style="width:44px;height:44px;font-size:' + Math.round(44*0.4) + 'px;">' +
            ((u.name || '?').trim().split(/\s+/).map(function(w){return w[0];}).slice(0,2).join('').toUpperCase()) +
          '</div>';

      return '<div class="viewer-row" data-username="' + esc(u.username || '') + '">' +
        avatarHtml +
        '<div class="viewer-info">' +
          '<div class="viewer-name">' + esc(u.name || 'User') + '</div>' +
          '<div class="viewer-handle">@' + esc(u.username || '') + '</div>' +
        '</div>' +
        '<div class="viewer-time">' + ago(v.at) + '</div>' +
      '</div>';
    }).join('');

    // Click viewer → go to profile
    list.querySelectorAll('.viewer-row').forEach(function(row) {
      row.onclick = function() {
        var un = row.dataset.username;
        if (!un) return;
        modal.remove();
        try { closeStory(); } catch(e) {}
        location.hash = '#/u/' + un;
      };
    });
  }).catch(function(e) {
    console.error('[Viewers] Failed:', e);
    var list = modal.querySelector('#viewersList');
    if (list) list.innerHTML = '<div class="viewer-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>Could not load viewers<br/><small>' + esc(e.message) + '</small></p></div>';
  });
}
console.log('[Viewers] v2 installed');
/* ============ END VIEWERS LIST FIX v2 ============ */


/* ============ STORY SMART v8 FINAL ============ */
/* Bulletproof event delegation — no button binding needed */
(function() {
  var sv = null;
  var touchStartX = 0;
  var touchStartY = 0;
  var touchMoved = false;
  var holdTimer = null;
  var isPaused = false;

  function getSV() {
    if (!sv || !document.body.contains(sv)) sv = document.getElementById('storyViewer');
    return sv;
  }

  function forceClose() {
    console.log('[Story v8] forceClose called');
    var svEl = getSV();
    if (!svEl) return;
    clearTimeout(window._storyTm);
    if (typeof storyTimer !== 'undefined') clearInterval(storyTimer);
    if (typeof storyHoldTimer !== 'undefined') clearTimeout(storyHoldTimer);
    svEl.classList.add('hidden');
    svEl.classList.remove('story-open');
    document.body.style.overflow = '';
    document.body.style.position = '';
    document.body.style.height = '';
    var fill = document.getElementById('storyProgressFill');
    if (fill) { fill.style.width = '0%'; fill.style.transition = 'none'; }
    // Also try the global closeStory if it exists
    try { if (typeof closeStory === 'function') closeStory(); } catch(e) {}
  }

  function forceNext() {
    try { if (typeof nextStory === 'function') nextStory(); } catch(e) { console.log('[Story v8] nextStory error', e); }
  }

  function forcePrev() {
    try { if (typeof prevStory === 'function') prevStory(); } catch(e) { console.log('[Story v8] prevStory error', e); }
  }

  // ============ Document-level click delegation ============
  document.addEventListener('click', function(e) {
    var svEl = getSV();
    if (!svEl || svEl.classList.contains('hidden')) return;

    // Close button (X)
    var closeBtn = e.target.closest('#closeStory') || e.target.closest('.story-close');
    if (closeBtn) {
      e.preventDefault();
      e.stopPropagation();
      console.log('[Story v8] Close clicked');
      forceClose();
      return;
    }

    // Previous arrow
    var prevBtn = e.target.closest('#prevStory') || e.target.closest('.story-nav.left');
    if (prevBtn) {
      e.preventDefault();
      e.stopPropagation();
      console.log('[Story v8] Prev clicked');
      forcePrev();
      return;
    }

    // Next arrow
    var nextBtn = e.target.closest('#nextStory') || e.target.closest('.story-nav.right');
    if (nextBtn) {
      e.preventDefault();
      e.stopPropagation();
      console.log('[Story v8] Next clicked');
      forceNext();
      return;
    }

    // Delete button
    var delBtn = e.target.closest('.story-del');
    if (delBtn) {
      e.preventDefault();
      e.stopPropagation();
      console.log('[Story v8] Delete clicked');
      var s = (typeof stories !== 'undefined' && stories[currentStoryIdx]) ? stories[currentStoryIdx] : null;
      if (!s) return;
      if (!confirm('Delete this story?')) return;
      api('/stories/' + s._id, { method: 'DELETE' }).then(function() {
        toast('Story deleted');
        forceClose();
      }).catch(function(err) { toast(err.message); });
      return;
    }

    // Viewers button
    var vcBtn = e.target.closest('.story-view-count');
    if (vcBtn) {
      e.preventDefault();
      e.stopPropagation();
      var s2 = (typeof stories !== 'undefined' && stories[currentStoryIdx]) ? stories[currentStoryIdx] : null;
      if (s2) {
        try { showViewersList(s2._id); } catch(err) {}
      }
      return;
    }

    // Reactions
    var reactBtn = e.target.closest('.story-reactions button');
    if (reactBtn) {
      e.preventDefault();
      e.stopPropagation();
      var s3 = (typeof stories !== 'undefined' && stories[currentStoryIdx]) ? stories[currentStoryIdx] : null;
      if (!s3) return;
      var emoji = reactBtn.textContent.trim();
      api('/stories/' + s3._id + '/react', { method: 'POST', body: { emoji: emoji } })
        .then(function() { toast(emoji + ' sent'); })
        .catch(function() {});
      return;
    }

    // Click on black backdrop (outside media) → close
    if (e.target.id === 'storyViewer' || e.target.classList.contains('story-media')) {
      // Only close if it's not the media itself and it's a real backdrop tap
      // (handled in tap zones below)
    }
  }, true);

  // ============ Keyboard: Escape closes story ============
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      var svEl = getSV();
      if (svEl && !svEl.classList.contains('hidden')) {
        forceClose();
      }
    }
    if (e.key === 'ArrowRight') {
      var svEl = getSV();
      if (svEl && !svEl.classList.contains('hidden')) forceNext();
    }
    if (e.key === 'ArrowLeft') {
      var svEl = getSV();
      if (svEl && !svEl.classList.contains('hidden')) forcePrev();
    }
  });

  // ============ Touch gestures on media ============
  document.addEventListener('touchstart', function(e) {
    var media = e.target.closest('#storyMedia, .story-media');
    if (!media) return;
    var t = e.touches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
    touchMoved = false;
    isPaused = false;

    clearTimeout(holdTimer);
    holdTimer = setTimeout(function() {
      // Long-press → pause
      isPaused = true;
      var fill = document.getElementById('storyProgressFill');
      if (fill) {
        var w = fill.getBoundingClientRect().width;
        var parentW = fill.parentNode ? fill.parentNode.getBoundingClientRect().width : w;
        fill.style.transition = 'none';
        fill.style.width = ((w / parentW) * 100) + '%';
      }
      clearTimeout(window._storyTm);
      console.log('[Story v8] Paused (long-press)');
    }, 250);
  }, { passive: true });

  document.addEventListener('touchmove', function(e) {
    var media = e.target.closest('#storyMedia, .story-media');
    if (!media) return;
    var t = e.touches[0];
    if (Math.abs(t.clientX - touchStartX) > 8 || Math.abs(t.clientY - touchStartY) > 8) {
      touchMoved = true;
      clearTimeout(holdTimer);
    }
  }, { passive: true });

  document.addEventListener('touchend', function(e) {
    var media = e.target.closest('#storyMedia, .story-media');
    if (!media) return;
    clearTimeout(holdTimer);

    var t = e.changedTouches[0];
    var dx = t.clientX - touchStartX;
    var dy = t.clientY - touchStartY;

    // If it was a pause, resume
    if (isPaused) {
      isPaused = false;
      if (typeof showStory === 'function') {
        try { showStory(); } catch(err) {}
      }
      return;
    }

    // Swipe down → close (Facebook style)
    if (dy > 80 && Math.abs(dy) > Math.abs(dx)) {
      console.log('[Story v8] Swipe down → close');
      forceClose();
      return;
    }

    // Swipe left/right → navigation
    if (Math.abs(dx) > 50) {
      if (dx < 0) forceNext();
      else forcePrev();
      return;
    }

    // Simple tap: left third → prev, right third → next
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      var w = window.innerWidth;
      if (t.clientX < w * 0.35) forcePrev();
      else if (t.clientX > w * 0.65) forceNext();
    }
  }, { passive: true });

  // ============ Mouse gestures (desktop) ============
  document.addEventListener('mousedown', function(e) {
    var media = e.target.closest('#storyMedia, .story-media');
    if (!media) return;
    touchStartX = e.clientX;
    touchStartY = e.clientY;
    touchMoved = false;
  });
  document.addEventListener('mouseup', function(e) {
    var media = e.target.closest('#storyMedia, .story-media');
    if (!media) return;
    var dx = e.clientX - touchStartX;
    var dy = e.clientY - touchStartY;
    if (dy > 80 && Math.abs(dy) > Math.abs(dx)) {
      forceClose();
      return;
    }
    if (Math.abs(dx) > 50) {
      if (dx < 0) forceNext(); else forcePrev();
      return;
    }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      var w = window.innerWidth;
      if (e.clientX < w * 0.35) forcePrev();
      else if (e.clientX > w * 0.65) forceNext();
    }
  });

  // ============ Expose global helpers ============
  window.forceCloseStory = forceClose;
  window.forceNextStory = forceNext;
  window.forcePrevStory = forcePrev;

  // ============ Watch for story open: ensure body locked ============
  setInterval(function() {
    var svEl = getSV();
    if (!svEl) return;
    if (!svEl.classList.contains('hidden')) {
      document.body.style.overflow = 'hidden';
      svEl.classList.add('story-open');
    } else {
      document.body.style.overflow = '';
      svEl.classList.remove('story-open');
    }
  }, 300);

  console.log('[Story v8] SMART controls installed — click/tap/swipe/keyboard');
})();

/* ============ END STORY SMART v8 FINAL ============ */


/* ============ ADMIN FORCE SHOW v1 ============ */
function forceShowAdminLink() {
  if (!me || !me.isAdmin) return;
  var menu = document.getElementById('userMenu');
  if (!menu) return;
  if (menu.querySelector('a[href="#/admin"]')) return;

  var link = document.createElement('a');
  link.href = '#/admin';
  link.className = 'admin-link';
  link.innerHTML = '<i class="fa-solid fa-shield-halved"></i> Admin Panel';
  link.style.color = 'var(--green)';
  link.style.fontWeight = '600';
  link.onclick = function(e) {
    e.preventDefault();
    e.stopPropagation();
    menu.classList.add('hidden');
    location.hash = '#/admin';
    setTimeout(function(){ showAdminPanel(); }, 60);
  };
  if (menu.firstChild) menu.insertBefore(link, menu.firstChild);
  else menu.appendChild(link);
}

function showAdminPanel() {
  if (typeof renderAdminPanel === 'function') {
    try { renderAdminPanel('stats'); }
    catch (e) {
      var ma = document.getElementById('mainArea');
      if (ma) ma.innerHTML = '<div class="empty">Error: ' + e.message + '</div>';
    }
  } else {
    var ma = document.getElementById('mainArea');
    if (ma) ma.innerHTML = '<div class="empty">Refresh the page and try again</div>';
  }
}

setInterval(forceShowAdminLink, 500);
document.addEventListener('click', function(e) {
  if (e.target.closest('#meChip')) setTimeout(forceShowAdminLink, 50);
}, true);
window.addEventListener('hashchange', function() {
  if (location.hash === '#/admin') showAdminPanel();
});
setInterval(function() {
  if (location.hash === '#/admin' && !document.querySelector('.admin-panel')) {
    showAdminPanel();
  }
}, 700);
window.showAdminPanel = showAdminPanel;
window.forceShowAdminLink = forceShowAdminLink;
/* ============ END ADMIN FORCE SHOW v1 ============ */


/* ============ ADMIN PANEL COMPLETE v2 ============ */
/* Self-contained admin panel — no external dependencies */

window.showAdminPanel = async function(tab) {
  tab = tab || 'stats';
  console.log('[Admin] Opening panel, tab:', tab);
  var ma = document.getElementById('mainArea');
  if (!ma) return;

  ma.innerHTML = '<div class="admin-panel">' +
    '<div class="admin-head">' +
      '<h1><i class="fa-solid fa-shield-halved"></i> Admin Panel</h1>' +
      '<p>Content moderation & user management</p>' +
    '</div>' +
    '<div class="admin-tabs">' +
      ['stats','posts','stories','users','reports'].map(function(t) {
        return '<button class="admin-tab ' + (t === tab ? 'active' : '') + '" data-tab="' + t + '">' + t.charAt(0).toUpperCase() + t.slice(1) + '</button>';
      }).join('') +
    '</div>' +
    '<div class="admin-content" id="adminContent"><div class="loader"><div class="spin"></div></div></div>' +
  '</div>';

  ma.querySelectorAll('.admin-tab').forEach(function(b) {
    b.onclick = function() { window.showAdminPanel(b.dataset.tab); };
  });

  var content = document.getElementById('adminContent');
  try {
    if (tab === 'stats') {
      var s = await api('/admin/stats');
      content.innerHTML = '<div class="admin-stats">' +
        '<div class="admin-stat-card"><i class="fa-solid fa-users"></i><div class="asc-value">' + s.users + '</div><div class="asc-label">Users</div></div>' +
        '<div class="admin-stat-card"><i class="fa-solid fa-newspaper"></i><div class="asc-value">' + s.posts + '</div><div class="asc-label">Posts</div></div>' +
        '<div class="admin-stat-card"><i class="fa-solid fa-circle-play"></i><div class="asc-value">' + s.stories + '</div><div class="asc-label">Stories</div></div>' +
        '<div class="admin-stat-card"><i class="fa-solid fa-comments"></i><div class="asc-value">' + s.messages + '</div><div class="asc-label">Messages</div></div>' +
        '<div class="admin-stat-card"><i class="fa-solid fa-ban"></i><div class="asc-value">' + s.bannedUsers + '</div><div class="asc-label">Banned</div></div>' +
        '<div class="admin-stat-card"><i class="fa-solid fa-flag"></i><div class="asc-value">' + s.pendingReports + '</div><div class="asc-label">Reports</div></div>' +
      '</div>';
    } else if (tab === 'posts') {
      var posts = await api('/admin/posts');
      if (!posts.length) { content.innerHTML = '<div class="empty">No posts yet</div>'; return; }
      content.innerHTML = '<div class="admin-list">' + posts.map(function(p) {
        var thumb = '';
        if (p.media && p.media[0]) {
          thumb = p.mediaType === 'video'
            ? '<video src="' + p.media[0] + '" muted class="admin-thumb"></video>'
            : '<img src="' + p.media[0] + '" class="admin-thumb"/>';
        } else {
          thumb = '<div class="admin-thumb no-img"><i class="fa-regular fa-file-lines"></i></div>';
        }
        return '<div class="admin-row">' +
          thumb +
          '<div class="admin-row-info">' +
            '<div class="ar-name">' + esc(p.author ? p.author.name : 'Unknown') +
              (p.author && p.author.banned ? ' <span class="banned-tag">BANNED</span>' : '') + '</div>' +
            '<div class="ar-meta">@' + esc(p.author ? p.author.username : 'unknown') + ' · ' + ago(p.createdAt) + '</div>' +
            '<div class="ar-text">' + esc((p.text || '(no text)').slice(0, 90)) + '</div>' +
          '</div>' +
          '<div class="admin-row-actions">' +
            '<button class="admin-btn danger" data-adm="delpost" data-id="' + p._id + '"><i class="fa-solid fa-trash"></i> Delete</button>' +
            '<button class="admin-btn" data-adm="banuser" data-id="' + (p.author ? p.author._id : '') + '"><i class="fa-solid fa-ban"></i> Ban</button>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    } else if (tab === 'stories') {
      var st = await api('/admin/stories');
      if (!st.length) { content.innerHTML = '<div class="empty">No stories</div>'; return; }
      content.innerHTML = '<div class="admin-list">' + st.map(function(s) {
        var thumb = s.mediaType === 'video'
          ? '<video src="' + s.media + '" muted class="admin-thumb"></video>'
          : '<img src="' + s.media + '" class="admin-thumb"/>';
        return '<div class="admin-row">' + thumb +
          '<div class="admin-row-info">' +
            '<div class="ar-name">' + esc(s.author ? s.author.name : 'Unknown') + '</div>' +
            '<div class="ar-meta">@' + esc(s.author ? s.author.username : 'unknown') + ' · ' + ago(s.createdAt) + '</div>' +
            '<div class="ar-text">' + esc(s.caption || '(no caption)') + '</div>' +
          '</div>' +
          '<div class="admin-row-actions">' +
            '<button class="admin-btn danger" data-adm="delstory" data-id="' + s._id + '"><i class="fa-solid fa-trash"></i> Delete</button>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    } else if (tab === 'users') {
      var users = await api('/admin/users');
      if (!users.length) { content.innerHTML = '<div class="empty">No users</div>'; return; }
      content.innerHTML = '<div class="admin-list">' + users.map(function(u) {
        var avatar = u.avatar
          ? '<img src="' + u.avatar + '" class="admin-thumb" style="border-radius:50%;"/>'
          : '<div class="admin-thumb no-img" style="border-radius:50%;"><i class="fa-solid fa-user"></i></div>';
        return '<div class="admin-row">' + avatar +
          '<div class="admin-row-info">' +
            '<div class="ar-name">' + esc(u.name) +
              (u.isAdmin ? ' <span class="admin-tag">ADMIN</span>' : '') +
              (u.banned ? ' <span class="banned-tag">BANNED</span>' : '') + '</div>' +
            '<div class="ar-meta">@' + esc(u.username) + ' · ' + esc(u.email) + '</div>' +
          '</div>' +
          '<div class="admin-row-actions">' +
            (u.banned
              ? '<button class="admin-btn success" data-adm="unbanuser" data-id="' + u._id + '"><i class="fa-solid fa-check"></i> Unban</button>'
              : (!u.isAdmin ? '<button class="admin-btn danger" data-adm="banuser" data-id="' + u._id + '"><i class="fa-solid fa-ban"></i> Ban</button>' : '')) +
            (!u.isAdmin ? '<button class="admin-btn" data-adm="deluser" data-id="' + u._id + '"><i class="fa-solid fa-trash"></i></button>' : '') +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    } else if (tab === 'reports') {
      var reports = await api('/admin/reports?status=pending');
      if (!reports.length) { content.innerHTML = '<div class="empty"><i class="fa-solid fa-check-circle" style="font-size:44px;color:var(--green);display:block;margin-bottom:12px;"></i>No pending reports</div>'; return; }
      content.innerHTML = '<div class="admin-list">' + reports.map(function(r) {
        return '<div class="admin-row">' +
          '<div class="admin-thumb no-img"><i class="fa-regular fa-flag"></i></div>' +
          '<div class="admin-row-info">' +
            '<div class="ar-name">' + esc((r.reason || 'other').toUpperCase()) + ' — ' + r.targetType + '</div>' +
            '<div class="ar-meta">By @' + esc(r.reporter ? r.reporter.username : 'unknown') + ' · ' + ago(r.createdAt) + '</div>' +
            (r.targetUser ? '<div class="ar-text">Target: @' + esc(r.targetUser.username) + '</div>' : '') +
            (r.details ? '<div class="ar-text">"' + esc(r.details) + '"</div>' : '') +
          '</div>' +
          '<div class="admin-row-actions">' +
            '<button class="admin-btn danger" data-adm="actionreport" data-id="' + r._id + '"><i class="fa-solid fa-trash"></i> Delete Content</button>' +
            '<button class="admin-btn" data-adm="dismissreport" data-id="' + r._id + '"><i class="fa-solid fa-xmark"></i> Dismiss</button>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    }
  } catch (e) {
    content.innerHTML = '<div class="empty">Error: ' + esc(e.message) + '</div>';
  }

  // Bind admin action buttons
  ma.querySelectorAll('[data-adm]').forEach(function(btn) {
    btn.onclick = async function() {
      var action = btn.dataset.adm;
      var id = btn.dataset.id;
      try {
        if (action === 'delpost') {
          if (!confirm('Delete this post permanently?')) return;
          await api('/admin/posts/' + id, { method: 'DELETE' });
          toast('Post deleted');
          window.showAdminPanel('posts');
        } else if (action === 'delstory') {
          if (!confirm('Delete this story?')) return;
          await api('/admin/stories/' + id, { method: 'DELETE' });
          toast('Story deleted');
          window.showAdminPanel('stories');
        } else if (action === 'banuser') {
          var reason = prompt('Ban reason:', 'Violation of guidelines');
          if (reason === null) return;
          await api('/admin/users/' + id + '/ban', { method: 'POST', body: { reason: reason } });
          toast('User banned');
          window.showAdminPanel('users');
        } else if (action === 'unbanuser') {
          await api('/admin/users/' + id + '/unban', { method: 'POST' });
          toast('User unbanned');
          window.showAdminPanel('users');
        } else if (action === 'deluser') {
          if (!confirm('Delete user and ALL their content?')) return;
          await api('/admin/users/' + id, { method: 'DELETE' });
          toast('User deleted');
          window.showAdminPanel('users');
        } else if (action === 'actionreport') {
          if (!confirm('Delete the reported content?')) return;
          await api('/admin/reports/' + id + '/action', { method: 'POST' });
          toast('Content deleted');
          window.showAdminPanel('reports');
        } else if (action === 'dismissreport') {
          await api('/admin/reports/' + id + '/dismiss', { method: 'POST' });
          toast('Dismissed');
          window.showAdminPanel('reports');
        }
      } catch (err) {
        toast(err.message || 'Action failed');
      }
    };
  });
};

console.log('[Admin] Complete panel v2 installed');
/* ============ END ADMIN PANEL COMPLETE v2 ============ */


/* ============ ADMIN POST VIEWER v1 ============ */
/* Full post/story viewer inside admin panel — no navigation needed */

window.showAdminPostViewer = function(postId, type) {
  type = type || 'post';
  console.log('[Admin Viewer] Opening', type, postId);

  var modal = document.createElement('div');
  modal.className = 'admin-viewer-modal';
  modal.innerHTML = '<div class="admin-viewer-box">' +
    '<div class="admin-viewer-head">' +
      '<div class="avh-title"><i class="fa-solid fa-file-lines"></i> Full ' + (type === 'post' ? 'Post' : 'Story') + '</div>' +
      '<button class="avh-close" id="avhClose"><i class="fa-solid fa-xmark"></i></button>' +
    '</div>' +
    '<div class="admin-viewer-body" id="avhBody">' +
      '<div class="loader"><div class="spin"></div></div>' +
    '</div>' +
  '</div>';
  document.body.appendChild(modal);
  document.body.style.overflow = 'hidden';

  var close = function() {
    modal.remove();
    document.body.style.overflow = '';
  };
  modal.querySelector('#avhClose').onclick = close;
  modal.onclick = function(e) { if (e.target === modal) close(); };

  // Fetch full post data
  var endpoint = type === 'post' ? '/admin/posts/' + postId + '/full' : '/admin/stories/' + postId + '/full';

  api(endpoint).then(function(p) {
    var body = document.getElementById('avhBody');
    if (!p) { body.innerHTML = '<div class="empty">Not found</div>'; return; }

    var author = p.author || {};
    var avatarHtml = author.avatar
      ? '<img src="' + author.avatar + '" class="avatar" style="width:44px;height:44px"/>'
      : '<div class="avatar-fb" style="width:44px;height:44px;font-size:17px;">' +
          ((author.name || '?').trim().split(/\s+/).map(function(w){return w[0];}).slice(0,2).join('').toUpperCase()) +
        '</div>';

    var mediaHtml = '';
    if (p.media && p.media.length) {
      mediaHtml = '<div class="av-media">';
      p.media.forEach(function(m) {
        var isVideo = (p.mediaType === 'video') || /\.(mp4|webm|mov|mkv|m4v)$/i.test(m);
        if (isVideo) {
          mediaHtml += '<video src="' + m + '" controls playsinline preload="metadata"></video>';
        } else {
          mediaHtml += '<img src="' + m + '" loading="lazy"/>';
        }
      });
      mediaHtml += '</div>';
    }

    var statsHtml = '';
    if (type === 'post') {
      var reactions = p.reactions || [];
      var reactionCounts = { like:0, love:0, haha:0, wow:0, sad:0, angry:0 };
      reactions.forEach(function(r){ if (reactionCounts[r.type] !== undefined) reactionCounts[r.type]++; });
      var totalReactions = 0;
      Object.keys(reactionCounts).forEach(function(k){ totalReactions += reactionCounts[k]; });

      statsHtml = '<div class="av-stats">' +
        '<div class="av-stat"><i class="fa-solid fa-heart" style="color:#f85149"></i><b>' + (totalReactions || (p.likes || []).length) + '</b><span>Likes</span></div>' +
        '<div class="av-stat"><i class="fa-regular fa-comment" style="color:#58a6ff"></i><b>' + (p.comments || []).length + '</b><span>Comments</span></div>' +
        '<div class="av-stat"><i class="fa-solid fa-arrow-up-from-bracket" style="color:#3fb950"></i><b>' + (p.shares || 0) + '</b><span>Shares</span></div>' +
        (p.mediaType === 'video'
          ? '<div class="av-stat"><i class="fa-solid fa-eye" style="color:#d29922"></i><b>' + (p.views || 0) + '</b><span>Views</span></div>' +
            '<div class="av-stat"><i class="fa-solid fa-users" style="color:#bc8cff"></i><b>' + ((p.viewers || []).length) + '</b><span>Unique</span></div>'
          : '') +
        '<div class="av-stat"><i class="fa-regular fa-clock" style="color:#8b949e"></i><b>' + ago(p.createdAt) + '</b><span>Posted</span></div>' +
      '</div>';

      if (p.comments && p.comments.length) {
        statsHtml += '<div class="av-section-title"><i class="fa-regular fa-comment"></i> All Comments (' + p.comments.length + ')</div>';
        statsHtml += '<div class="av-comments">' + p.comments.map(function(c) {
          var cu = c.user || {};
          var cav = cu.avatar
            ? '<img src="' + cu.avatar + '" class="avatar" style="width:32px;height:32px"/>'
            : '<div class="avatar-fb" style="width:32px;height:32px;font-size:13px;">' +
                ((cu.name || '?').trim().split(/\s+/).map(function(w){return w[0];}).slice(0,2).join('').toUpperCase()) + '</div>';
          return '<div class="av-comment">' + cav +
            '<div class="av-comment-body">' +
              '<div class="av-comment-name">' + esc(cu.name || 'User') + '</div>' +
              '<div class="av-comment-text">' + esc(c.text || '') + '</div>' +
              '<div class="av-comment-time">' + ago(c.createdAt) + '</div>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>';
      }
    } else {
      // Story
      statsHtml = '<div class="av-stats">' +
        '<div class="av-stat"><i class="fa-solid fa-eye" style="color:#d29922"></i><b>' + ((p.viewers || []).length) + '</b><span>Views</span></div>' +
        '<div class="av-stat"><i class="fa-regular fa-clock" style="color:#8b949e"></i><b>' + ago(p.createdAt) + '</b><span>Posted</span></div>' +
        '<div class="av-stat"><i class="fa-solid fa-clock-rotate-left" style="color:#f85149"></i><b>' + ago(p.expiresAt) + '</b><span>Expires</span></div>' +
      '</div>';
      if (p.caption) {
        statsHtml += '<div class="av-section-title"><i class="fa-solid fa-quote-left"></i> Caption</div>';
        statsHtml += '<div class="av-caption">' + esc(p.caption) + '</div>';
      }
    }

    body.innerHTML =
      '<div class="av-author">' +
        avatarHtml +
        '<div class="av-author-info">' +
          '<div class="av-author-name">' + esc(author.name || 'Unknown') +
            (author.isAdmin ? ' <span class="admin-tag">ADMIN</span>' : '') +
            (author.banned ? ' <span class="banned-tag">BANNED</span>' : '') +
          '</div>' +
          '<div class="av-author-handle">@' + esc(author.username || 'unknown') + '</div>' +
        '</div>' +
        '<button class="admin-btn" id="avBanUser" data-id="' + (author._id || '') + '"><i class="fa-solid fa-ban"></i> Ban</button>' +
      '</div>' +
      (p.text ? '<div class="av-text">' + esc(p.text) + '</div>' : '') +
      mediaHtml +
      statsHtml +
      '<div class="av-actions">' +
        '<button class="admin-btn danger" id="avDelete"><i class="fa-solid fa-trash"></i> Delete Permanently</button>' +
      '</div>';

    // Delete button
    document.getElementById('avDelete').onclick = async function() {
      if (!confirm('Permanently delete this ' + type + '?')) return;
      try {
        if (type === 'post') await api('/admin/posts/' + p._id, { method: 'DELETE' });
        else await api('/admin/stories/' + p._id, { method: 'DELETE' });
        toast('Deleted');
        close();
        if (typeof window.showAdminPanel === 'function') {
          window.showAdminPanel(type === 'post' ? 'posts' : 'stories');
        }
      } catch (e) { toast(e.message); }
    };

    // Ban button
    var banBtn = document.getElementById('avBanUser');
    if (banBtn && banBtn.dataset.id) {
      banBtn.onclick = async function() {
        var reason = prompt('Ban reason:', 'Violation of guidelines');
        if (reason === null) return;
        try {
          await api('/admin/users/' + banBtn.dataset.id + '/ban', { method: 'POST', body: { reason: reason } });
          toast('User banned');
          close();
          if (typeof window.showAdminPanel === 'function') window.showAdminPanel('posts');
        } catch (e) { toast(e.message); }
      };
    }
  }).catch(function(e) {
    document.getElementById('avhBody').innerHTML = '<div class="empty">Error: ' + esc(e.message) + '</div>';
  });
};

/* Override admin panel to make rows clickable */
var _origShowAdminPanel = window.showAdminPanel;
window.showAdminPanel = async function(tab) {
  tab = tab || 'stats';
  await _origShowAdminPanel(tab);

  // Make post/story rows clickable
  setTimeout(function() {
    document.querySelectorAll('.admin-panel .admin-row').forEach(function(row) {
      var info = row.querySelector('.admin-row-info');
      if (!info) return;
      if (info.dataset.clickBound === 'v1') return;
      info.dataset.clickBound = 'v1';
      info.style.cursor = 'pointer';
      info.style.transition = 'background .15s';
      info.title = 'Click to view full content';
      info.onclick = function(e) {
        // Don't fire if user clicked a button
        if (e.target.closest('.admin-btn') || e.target.closest('[data-adm]')) return;
        // Get post/story id
        var delBtn = row.querySelector('[data-adm][data-id]');
        if (!delBtn) return;
        var id = delBtn.dataset.id;
        var action = delBtn.dataset.adm;
        if (action === 'delpost') window.showAdminPostViewer(id, 'post');
        else if (action === 'delstory') window.showAdminPostViewer(id, 'story');
      };
    });
  }, 100);
};

console.log('[Admin Viewer] v1 installed');
/* ============ END ADMIN POST VIEWER v1 ============ */


/* ============ OTP AUTH v3 FINAL ============ */
(function() {
  var pendingLoginEmail = null;
  var pendingSignupEmail = null;
  var loginTimer = null, signupTimer = null;

  function $id(x) { return document.getElementById(x); }
  function show(x) { var e = $id(x); if (e) e.classList.remove('hidden'); }
  function hide(x) { var e = $id(x); if (e) e.classList.add('hidden'); }

  function setupOTP(boxId, submitFn) {
    var box = $id(boxId);
    if (!box) return;
    var inputs = box.querySelectorAll('input');
    inputs.forEach(function(inp, i) {
      inp.value = '';
      inp.oninput = function() {
        inp.value = inp.value.replace(/[^0-9]/g, '');
        if (inp.value && i < inputs.length - 1) inputs[i + 1].focus();
        var code = Array.from(inputs).map(function(x){return x.value;}).join('');
        if (code.length === 6) submitFn();
      };
      inp.onkeydown = function(e) {
        if (e.key === 'Backspace' && !inp.value && i > 0) {
          inputs[i - 1].focus();
          inputs[i - 1].value = '';
          e.preventDefault();
        }
      };
      inp.onpaste = function(e) {
        var txt = (e.clipboardData || window.clipboardData).getData('text');
        var digits = txt.replace(/[^0-9]/g, '').slice(0, 6);
        if (digits.length > 1) {
          e.preventDefault();
          for (var k = 0; k < 6; k++) inputs[k].value = digits[k] || '';
          if (digits.length === 6) submitFn();
        }
      };
    });
    setTimeout(function() { if (inputs[0]) inputs[0].focus(); }, 150);
  }

  function getCode(boxId) {
    var box = $id(boxId);
    if (!box) return '';
    return Array.from(box.querySelectorAll('input')).map(function(x){return x.value;}).join('');
  }

  function startTimer(spanId, btnId) {
    var t = 30;
    $id(spanId).textContent = t;
    $id(btnId).disabled = true;
    var iv = setInterval(function() {
      t--;
      $id(spanId).textContent = t;
      if (t <= 0) {
        clearInterval(iv);
        $id(btnId).disabled = false;
        $id(btnId).innerHTML = 'Resend code';
      }
    }, 1000);
    return iv;
  }

  /* LOGIN STEP 1 */
  var lf = $id('loginForm');
  if (lf) {
    lf.onsubmit = async function(e) {
      e.preventDefault();
      var id = $id('loginId').value.trim();
      var pass = $id('loginPass').value;
      var msg = $id('authMsg');
      if (msg) { msg.textContent = 'Checking...'; msg.style.color = 'var(--text-3)'; }
      try {
        var r = await api('/auth/login', { method: 'POST', body: { email: id, password: pass } });
        if (r.needsOTP) {
          pendingLoginEmail = r.email;
          $id('loginOtpEmail').textContent = r.email;
          hide('loginStep1');
          show('loginStep2');
          if (msg) msg.textContent = '';
          setupOTP('loginOtpInputs', doLoginVerify);
          if (loginTimer) clearInterval(loginTimer);
          loginTimer = startTimer('loginResendTimer', 'loginResendBtn');
          var lm = $id('loginMsg');
          if (r.dev && lm) {
            lm.textContent = '⚠️ Dev mode — check Termux terminal';
            lm.style.color = 'var(--orange)';
          } else if (lm) lm.textContent = '';
        }
      } catch (err) {
        if (msg) { msg.textContent = err.message; msg.style.color = 'var(--red)'; }
      }
    };
  }

  async function doLoginVerify() {
    var code = getCode('loginOtpInputs');
    if (code.length !== 6) return;
    var msg = $id('loginMsg');
    if (msg) { msg.textContent = 'Verifying...'; msg.style.color = 'var(--text-3)'; }
    try {
      var r = await api('/auth/login/verify', { method: 'POST', body: { email: pendingLoginEmail, code: code } });
      token = r.token;
      localStorage.setItem('anik_token', token);
      me = r.user;
      toast('Welcome back, ' + me.name);
      startApp();
    } catch (err) {
      if (msg) { msg.textContent = err.message; msg.style.color = 'var(--red)'; }
      var inp = $id('loginOtpInputs');
      if (inp) {
        inp.querySelectorAll('input').forEach(function(x){x.value='';});
        inp.querySelector('input').focus();
      }
    }
  }

  var lvb = $id('loginVerifyBtn');
  if (lvb) lvb.onclick = doLoginVerify;

  var lrb = $id('loginResendBtn');
  if (lrb) lrb.onclick = async function() {
    if (!pendingLoginEmail) return;
    var msg = $id('loginMsg');
    if (msg) { msg.textContent = 'Sending...'; msg.style.color = 'var(--text-3)'; }
    try {
      var r = await api('/auth/login/resend', { method: 'POST', body: { email: pendingLoginEmail } });
      if (msg) { msg.textContent = '✓ New code sent'; msg.style.color = 'var(--green)'; }
      setupOTP('loginOtpInputs', doLoginVerify);
      if (loginTimer) clearInterval(loginTimer);
      loginTimer = startTimer('loginResendTimer', 'loginResendBtn');
      if (r.dev && msg) {
        msg.textContent = '⚠️ Dev — check Termux terminal';
        msg.style.color = 'var(--orange)';
      }
    } catch (err) {
      if (msg) { msg.textContent = err.message; msg.style.color = 'var(--red)'; }
    }
  };

  var lbb = $id('loginBackBtn');
  if (lbb) lbb.onclick = function() {
    hide('loginStep2');
    show('loginStep1');
    pendingLoginEmail = null;
    if (loginTimer) clearInterval(loginTimer);
    if ($id('loginId')) $id('loginId').value = '';
    if ($id('loginPass')) $id('loginPass').value = '';
    if ($id('authMsg')) $id('authMsg').textContent = '';
  };

  /* SIGNUP STEP 1 */
  var rf = $id('registerForm');
  if (rf) {
    rf.onsubmit = async function(e) {
      e.preventDefault();
      var body = {
        name: $id('regName').value.trim(),
        username: $id('regUser').value.trim(),
        email: $id('regEmail').value.trim(),
        password: $id('regPass').value
      };
      var msg = $id('authMsg');
      if (msg) { msg.textContent = 'Sending code...'; msg.style.color = 'var(--text-3)'; }
      try {
        var r = await api('/auth/signup/start', { method: 'POST', body: body });
        pendingSignupEmail = r.email;
        $id('signupOtpEmail').textContent = r.email;
        hide('signupStep1');
        show('signupStep2');
        if (msg) msg.textContent = '';
        setupOTP('signupOtpInputs', doSignupVerify);
        if (signupTimer) clearInterval(signupTimer);
        signupTimer = startTimer('signupResendTimer', 'signupResendBtn');
        var sm = $id('signupMsg');
        if (r.dev && sm) {
          sm.textContent = '⚠️ Dev mode — check Termux terminal';
          sm.style.color = 'var(--orange)';
        } else if (sm) sm.textContent = '';
      } catch (err) {
        if (msg) { msg.textContent = err.message; msg.style.color = 'var(--red)'; }
      }
    };
  }

  async function doSignupVerify() {
    var code = getCode('signupOtpInputs');
    if (code.length !== 6) return;
    var msg = $id('signupMsg');
    if (msg) { msg.textContent = 'Verifying...'; msg.style.color = 'var(--text-3)'; }
    try {
      var r = await api('/auth/signup/verify', { method: 'POST', body: { email: pendingSignupEmail, code: code } });
      token = r.token;
      localStorage.setItem('anik_token', token);
      me = r.user;
      toast('Welcome to Anik, ' + me.name + '!');
      startApp();
    } catch (err) {
      if (msg) { msg.textContent = err.message; msg.style.color = 'var(--red)'; }
      var inp = $id('signupOtpInputs');
      if (inp) {
        inp.querySelectorAll('input').forEach(function(x){x.value='';});
        inp.querySelector('input').focus();
      }
    }
  }

  var svb = $id('signupVerifyBtn');
  if (svb) svb.onclick = doSignupVerify;

  var srb = $id('signupResendBtn');
  if (srb) srb.onclick = async function() {
    if (!pendingSignupEmail) return;
    var msg = $id('signupMsg');
    if (msg) { msg.textContent = 'Sending...'; msg.style.color = 'var(--text-3)'; }
    try {
      var r = await api('/auth/signup/resend', { method: 'POST', body: { email: pendingSignupEmail } });
      if (msg) { msg.textContent = '✓ New code sent'; msg.style.color = 'var(--green)'; }
      setupOTP('signupOtpInputs', doSignupVerify);
      if (signupTimer) clearInterval(signupTimer);
      signupTimer = startTimer('signupResendTimer', 'signupResendBtn');
      if (r.dev && msg) {
        msg.textContent = '⚠️ Dev — check Termux terminal';
        msg.style.color = 'var(--orange)';
      }
    } catch (err) {
      if (msg) { msg.textContent = err.message; msg.style.color = 'var(--red)'; }
    }
  };

  var sbb = $id('signupBackBtn');
  if (sbb) sbb.onclick = function() {
    hide('signupStep2');
    show('signupStep1');
    pendingSignupEmail = null;
    if (signupTimer) clearInterval(signupTimer);
    if ($id('authMsg')) $id('authMsg').textContent = '';
  };

  function showLoginTab() {
    show('loginStep1'); hide('signupStep1'); hide('loginStep2'); hide('signupStep2');
    var t1 = $id('tabLogin'), t2 = $id('tabRegister');
    if (t1) t1.classList.add('active');
    if (t2) t2.classList.remove('active');
    if ($id('authMsg')) $id('authMsg').textContent = '';
  }
  function showSignupTab() {
    hide('loginStep1'); show('signupStep1'); hide('loginStep2'); hide('signupStep2');
    var t1 = $id('tabLogin'), t2 = $id('tabRegister');
    if (t1) t1.classList.remove('active');
    if (t2) t2.classList.add('active');
    if ($id('authMsg')) $id('authMsg').textContent = '';
  }
  ['tabLogin', 'tabLogin2'].forEach(function(id) {
    var el = $id(id); if (el) el.onclick = showLoginTab;
  });
  ['tabRegister', 'tabRegister2'].forEach(function(id) {
    var el = $id(id); if (el) el.onclick = showSignupTab;
  });

  console.log('[OTP Auth] v3 installed');
})();
/* ============ END OTP AUTH v3 FINAL ============ */


/* ============ FRIENDS SYSTEM v1 ============ */
(function() {

  function esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function av(u, size) {
    if (u && u.avatar) return '<img src="' + u.avatar + '" class="avatar" style="width:' + size + 'px;height:' + size + 'px"/>';
    var ini = (u && u.name ? u.name : '?').trim().split(/\s+/).map(function(w){return w[0];}).slice(0,2).join('').toUpperCase();
    return '<div class="avatar-fb" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size*0.4) + 'px">' + ini + '</div>';
  }

  window.renderFriendsPage = async function(tab) {
    tab = tab || 'all';
    var ma = document.getElementById('mainArea');
    if (!ma) return;

    ma.innerHTML = '<div class="friends-page">' +
      '<div class="friends-head">' +
        '<h1>👥 Friends</h1>' +
        '<p>Connect with people on Anik</p>' +
      '</div>' +
      '<div class="friends-tabs">' +
        '<button class="ftab ' + (tab === 'all' ? 'active' : '') + '" data-tab="all">All People</button>' +
        '<button class="ftab ' + (tab === 'requests' ? 'active' : '') + '" data-tab="requests">Requests</button>' +
        '<button class="ftab ' + (tab === 'sent' ? 'active' : '') + '" data-tab="sent">Sent</button>' +
        '<button class="ftab ' + (tab === 'friends' ? 'active' : '') + '" data-tab="friends">My Friends</button>' +
      '</div>' +
      '<div id="friendsContent" class="friends-content"><div class="loader"><div class="spin"></div></div></div>' +
    '</div>';

    ma.querySelectorAll('.ftab').forEach(function(b) {
      b.onclick = function() { window.renderFriendsPage(b.dataset.tab); };
    });

    var box = document.getElementById('friendsContent');

    try {
      if (tab === 'all') {
        var list = await api('/friends/all');
        if (!list.length) { box.innerHTML = '<div class="empty">No users yet</div>'; return; }
        box.innerHTML = '<div class="friends-grid">' + list.map(function(u) {
          return '<div class="fcard">' +
            '<a href="#/u/' + esc(u.username) + '">' + av(u, 80) + '</a>' +
            '<div class="fcard-name">' + esc(u.name) + '</div>' +
            '<div class="fcard-handle">@' + esc(u.username) + '</div>' +
            '<div class="fcard-bio">' + esc((u.bio || '').slice(0, 60)) + '</div>' +
            '<div class="fcard-btn-wrap">' + friendBtn(u._id, u.status) + '</div>' +
          '</div>';
        }).join('') + '</div>';
      } else if (tab === 'requests') {
        var reqs = await api('/friends/requests');
        if (!reqs.length) { box.innerHTML = '<div class="empty-state"><i class="fa-solid fa-user-check"></i><h3>No pending requests</h3><p>When someone sends you a request, you\'ll see it here</p></div>'; return; }
        box.innerHTML = '<div class="friends-list">' + reqs.map(function(u) {
          return '<div class="frow">' +
            '<a href="#/u/' + esc(u.username) + '">' + av(u, 54) + '</a>' +
            '<div class="frow-info">' +
              '<div class="frow-name">' + esc(u.name) + '</div>' +
              '<div class="frow-handle">@' + esc(u.username) + '</div>' +
              '<div class="frow-bio">' + esc((u.bio || '').slice(0, 80)) + '</div>' +
            '</div>' +
            '<div class="frow-actions">' +
              '<button class="btn-accept" data-accept="' + u._id + '"><i class="fa-solid fa-check"></i> Accept</button>' +
              '<button class="btn-reject" data-reject="' + u._id + '"><i class="fa-solid fa-xmark"></i> Reject</button>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>';
      } else if (tab === 'sent') {
        var sent = await api('/friends/sent');
        if (!sent.length) { box.innerHTML = '<div class="empty-state"><i class="fa-solid fa-paper-plane"></i><h3>No sent requests</h3><p>Requests you send will appear here</p></div>'; return; }
        box.innerHTML = '<div class="friends-list">' + sent.map(function(u) {
          return '<div class="frow">' +
            '<a href="#/u/' + esc(u.username) + '">' + av(u, 54) + '</a>' +
            '<div class="frow-info">' +
              '<div class="frow-name">' + esc(u.name) + '</div>' +
              '<div class="frow-handle">@' + esc(u.username) + '</div>' +
            '</div>' +
            '<div class="frow-actions">' +
              '<button class="btn-cancel" data-cancel="' + u._id + '"><i class="fa-solid fa-xmark"></i> Cancel</button>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>';
      } else if (tab === 'friends') {
        var friends = await api('/friends/list');
        if (!friends.length) { box.innerHTML = '<div class="empty-state"><i class="fa-solid fa-user-group"></i><h3>No friends yet</h3><p>Start adding people from "All People"</p></div>'; return; }
        box.innerHTML = '<div class="friends-list">' + friends.map(function(u) {
          return '<div class="frow">' +
            '<a href="#/u/' + esc(u.username) + '">' + av(u, 54) + '</a>' +
            '<div class="frow-info">' +
              '<div class="frow-name">' + esc(u.name) + '</div>' +
              '<div class="frow-handle">@' + esc(u.username) + '</div>' +
            '</div>' +
            '<div class="frow-actions">' +
              '<a href="#/chat/' + esc(u.username) + '" class="btn-msg"><i class="fa-regular fa-comment"></i> Message</a>' +
              '<button class="btn-unfriend" data-unfriend="' + u._id + '"><i class="fa-solid fa-user-minus"></i></button>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>';
      }
      bindFriendActions();
    } catch (e) {
      box.innerHTML = '<div class="empty">Error: ' + esc(e.message) + '</div>';
    }
  };

  function friendBtn(userId, status) {
    if (status === 'friends') return '<button class="btn-friends" disabled><i class="fa-solid fa-user-check"></i> Friends</button>';
    if (status === 'requested') return '<button class="btn-cancel-req" data-cancel="' + userId + '"><i class="fa-solid fa-clock"></i> Requested</button>';
    if (status === 'incoming') return '<button class="btn-accept" data-accept="' + userId + '"><i class="fa-solid fa-check"></i> Accept</button>';
    return '<button class="btn-add" data-add="' + userId + '"><i class="fa-solid fa-user-plus"></i> Add Friend</button>';
  }

  function bindFriendActions() {
    document.querySelectorAll('[data-add]').forEach(function(b) {
      if (b.dataset.bound) return; b.dataset.bound = '1';
      b.onclick = async function() {
        try {
          b.disabled = true;
          await api('/friends/request/' + b.dataset.add, { method: 'POST' });
          toast('✅ Friend request sent');
          b.outerHTML = '<button class="btn-cancel-req" data-cancel="' + b.dataset.add + '"><i class="fa-solid fa-clock"></i> Requested</button>';
          bindFriendActions();
        } catch (e) { b.disabled = false; toast(e.message); }
      };
    });
    document.querySelectorAll('[data-accept]').forEach(function(b) {
      if (b.dataset.bound) return; b.dataset.bound = '1';
      b.onclick = async function() {
        try {
          b.disabled = true;
          await api('/friends/accept/' + b.dataset.accept, { method: 'POST' });
          toast('✅ Now friends!');
          window.renderFriendsPage('requests');
        } catch (e) { b.disabled = false; toast(e.message); }
      };
    });
    document.querySelectorAll('[data-reject]').forEach(function(b) {
      if (b.dataset.bound) return; b.dataset.bound = '1';
      b.onclick = async function() {
        try { await api('/friends/reject/' + b.dataset.reject, { method: 'POST' }); toast('Rejected'); window.renderFriendsPage('requests'); }
        catch (e) { toast(e.message); }
      };
    });
    document.querySelectorAll('[data-cancel]').forEach(function(b) {
      if (b.dataset.bound) return; b.dataset.bound = '1';
      b.onclick = async function() {
        try { await api('/friends/cancel/' + b.dataset.cancel, { method: 'POST' }); toast('Cancelled'); window.renderFriendsPage('sent'); }
        catch (e) { toast(e.message); }
      };
    });
    document.querySelectorAll('[data-unfriend]').forEach(function(b) {
      if (b.dataset.bound) return; b.dataset.bound = '1';
      b.onclick = async function() {
        if (!confirm('Unfriend this person?')) return;
        try { await api('/friends/unfriend/' + b.dataset.unfriend, { method: 'POST' }); toast('Unfriended'); window.renderFriendsPage('friends'); }
        catch (e) { toast(e.message); }
      };
    });
  }

  console.log('[Friends] System v1 installed');
})();
/* ============ END FRIENDS SYSTEM v1 ============ */


/* ============ FRIENDS ROUTE v1 ============ */
var _origRouteFriends = window.route;
window.addEventListener('hashchange', function() {
  if (location.hash === '#/friends') {
    if (typeof renderFriendsPage === 'function') renderFriendsPage('all');
  }
});
setInterval(function() {
  if (location.hash === '#/friends' && !document.querySelector('.friends-page')) {
    if (typeof renderFriendsPage === 'function') renderFriendsPage('all');
  }
}, 500);
/* ============ END FRIENDS ROUTE v1 ============ */

boot();
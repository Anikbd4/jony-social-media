/* ═══════════════════════════════════════════════════════
NEXIVOS v14 — Frontend Logic (Clean Final Version)
═══════════════════════════════════════════════════════ */
(function () {
'use strict';

window.token = localStorage.getItem('nexivos_token') || '';
window.currentUser = null;
try { window.currentUser = JSON.parse(localStorage.getItem('nexivos_user') || 'null'); } catch (e) {}

var currentChatFriendId = null;
var chatPollInterval = null;
var currentReactionPostId = null;
var feedPollInterval = null;
var editingPostId = null;
var currentFeedFilter = 'all';
var lastPostCount = 0;
var searchDebounce = null;
var usernameDebounce = null;
var activeEmojiInput = null;
var temp2FA = null;
var pendingSignup = null;
var isDark = localStorage.getItem('nexivos_dark') === 'true';
if (isDark) document.body.classList.add('dark-mode');

var storyState = { stories: [], allStories: [], currentIndex: 0, timer: null, paused: false, progressEls: [], remainingMs: 0, countdownInterval: null };
var REACTION_ICONS = { like: '👍', love: '❤️', haha: '😂', wow: '😮', sad: '😢', angry: '😡' };
var $ = function (id) { return document.getElementById(id); };

/* ═══════════ UTILITIES ═══════════ */
function escapeHTML(s) {
if (!s) return '';
return String(s).replace(/[&<>"']/g, function (m) {
return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
});
}
function avatarHTML(url, fb) {
return url ? '<img src="' + url + '" alt="">' : (fb || '<i class="fa-solid fa-user"></i>');
}
function timeAgo(d) {
var diff = (Date.now() - new Date(d)) / 1000;
if (diff < 60) return 'Just now';
if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
return new Date(d).toLocaleDateString();
}
function fmtMsgTime(d) {
return new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function fmtMsgDate(d) {
var dd = new Date(d), now = new Date();
var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
var yest = new Date(today); yest.setDate(yest.getDate() - 1);
var md = new Date(dd.getFullYear(), dd.getMonth(), dd.getDate());
if (md.getTime() === today.getTime()) return 'Today';
if (md.getTime() === yest.getTime()) return 'Yesterday';
var diff = Math.floor((today - md) / 86400000);
if (diff < 7) return dd.toLocaleDateString([], { weekday: 'long' });
return dd.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function showToast(msg, type) {
type = type || 'success';
var c = $('toastContainer');
if (!c) { console.log('[Toast]', msg); return; }
var t = document.createElement('div');
t.className = 'toast ' + type;
var icon = type === 'success'
? '<i class="fa-solid fa-circle-check" style="color:#22c55e;font-size:18px;"></i>'
: '<i class="fa-solid fa-circle-exclamation" style="color:#ef4444;font-size:18px;"></i>';
t.innerHTML = icon + ' <span>' + escapeHTML(msg) + '</span>';
c.appendChild(t);
setTimeout(function () { if (t.parentNode) t.remove(); }, 3500);
}
window.showToast = showToast;

function showConfirm(title, msg, opt) {
opt = opt || {};
return new Promise(function (resolve) {
var modal = $('confirmModal'), iconEl = $('confirmIcon');
var okBtn = $('confirmOk'), cancelBtn = $('confirmCancel');
$('confirmTitle').textContent = title;
$('confirmMessage').textContent = msg;
var danger = opt.danger !== false;
iconEl.className = 'confirm-icon' + (danger ? ' danger' : '');
iconEl.innerHTML = '<i class="fa-solid ' + (opt.icon || (danger ? 'fa-triangle-exclamation' : 'fa-question')) + '"></i>';
okBtn.textContent = opt.okText || 'Confirm';
cancelBtn.textContent = opt.cancelText || 'Cancel';
okBtn.className = danger ? 'btn-danger' : 'btn-primary';
modal.classList.remove('hidden');
function cleanup() {
modal.classList.add('hidden');
okBtn.onclick = null; cancelBtn.onclick = null; modal.onclick = null;
}
okBtn.onclick = function () { cleanup(); resolve(true); };
cancelBtn.onclick = function () { cleanup(); resolve(false); };
modal.onclick = function (e) { if (e.target === modal) { cleanup(); resolve(false); } };
});
}

async function api(path, options) {
options = options || {};
var headers = Object.assign({}, options.headers || {});
var t = localStorage.getItem('nexivos_token') || '';
if (t) headers['Authorization'] = 'Bearer ' + t;
if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
var resp = await fetch(path, Object.assign({}, options, { headers: headers }));
var data = {};
try { data = await resp.json(); } catch (e) {}
if (!resp.ok) {
if (resp.status === 401) {
localStorage.removeItem('nexivos_token');
localStorage.removeItem('nexivos_user');
setTimeout(function () { window.location.reload(); }, 600);
}
var err = new Error(data.error || ('Error ' + resp.status));
err.status = resp.status;
throw err;
}
return data;
}
window.api = api;

/* ═══════════ THEME ═══════════ */
function toggleDark() {
document.body.classList.toggle('dark-mode');
isDark = document.body.classList.contains('dark-mode');
localStorage.setItem('nexivos_dark', isDark);
var b = $('darkModeToggle');
if (b) b.innerHTML = isDark ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
var s = $('settingsDarkToggle');
if (s) s.checked = isDark;
}

/* ═══════════ SCREENS ═══════════ */
function showAuth() {
var a = $('authScreen'), b = $('appScreen');
if (a) a.classList.remove('hidden');
if (b) b.classList.add('hidden');
document.body.style.overflow = '';
window.scrollTo(0, 0);
}
function showApp() {
var a = $('authScreen'), b = $('appScreen');
if (a) a.classList.add('hidden');
if (b) b.classList.remove('hidden');
loadMyProfile();
loadFeed();
loadUsersAndRequests();
loadStories();
loadNotifications();
checkUnreadMessages();
if (feedPollInterval) clearInterval(feedPollInterval);
feedPollInterval = setInterval(function () {
if (document.visibilityState === 'visible') {
loadFeed(true);
checkUnreadMessages();
loadNotifications();
}
}, 15000);
}

/* ═══════════ AUTH HELPERS ═══════════ */
function isValidEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }

function showAuthError(id, msg) {
var el = $(id);
if (!el) { alert(msg); return; }
el.textContent = msg;
el.classList.add('show');
clearTimeout(el._t);
el._t = setTimeout(function () { el.classList.remove('show'); }, 6000);
}

function setAuthBtnLoading(btnId, loading) {
var b = $(btnId);
if (!b) return;
b.disabled = loading;
var t = b.querySelector('.btn-text'), l = b.querySelector('.btn-loader'), i = b.querySelector('.btn-icon');
if (loading) { if (t) t.style.opacity = '0'; if (l) l.classList.remove('hidden'); if (i) i.style.opacity = '0'; }
else { if (t) t.style.opacity = '1'; if (l) l.classList.add('hidden'); if (i) i.style.opacity = '1'; }
}

function showOnlyForm(formId) {
document.querySelectorAll('.auth-form').forEach(function (f) { f.classList.remove('active-form'); });
var f = $(formId);
if (f) f.classList.add('active-form');
}

function switchAuthTab(name) {
var tabsEl = document.querySelector('.auth-tabs');
if (tabsEl) tabsEl.style.display = '';
document.querySelectorAll('.auth-tab').forEach(function (t) {
t.classList.toggle('active', t.getAttribute('data-tab') === name);
});
showOnlyForm(name === 'login' ? 'loginForm' : 'registerForm');
var s = document.querySelector('.auth-tab-slider');
if (s) s.classList.toggle('right', name === 'register');
}

function showLogin2FAStep() {
document.querySelectorAll('.auth-tab').forEach(function (t) { t.classList.remove('active'); });
var tabsEl = document.querySelector('.auth-tabs');
if (tabsEl) tabsEl.style.display = 'none';
showOnlyForm('login2FAForm');
setTimeout(function () { var c = $('login2FACode'); if (c) c.focus(); }, 150);
}

function showSignupVerifyStep() {
document.querySelectorAll('.auth-tab').forEach(function (t) { t.classList.remove('active'); });
var tabsEl = document.querySelector('.auth-tabs');
if (tabsEl) tabsEl.style.display = 'none';
showOnlyForm('signupVerifyForm');
setTimeout(function () { var c = $('signupCode'); if (c) c.focus(); }, 150);
}

/* ═══════════ LOGIN (step 1) ═══════════ */
async function doLogin(e) {
if (e) { e.preventDefault(); e.stopPropagation(); }
var email = ($('loginEmail') ? $('loginEmail').value.trim() : '');
var password = ($('loginPassword') ? $('loginPassword').value : '');
var errEl = $('loginError');
if (errEl) { errEl.textContent = ''; errEl.classList.remove('show'); }
if (!email) return showAuthError('loginError', 'Please enter your email');
if (!isValidEmail(email)) return showAuthError('loginError', 'Please enter a valid email');
if (!password) return showAuthError('loginError', 'Please enter your password');

setAuthBtnLoading('loginBtn', true);
try {
var data = await api('/api/login', {
method: 'POST',
body: JSON.stringify({ email: email, password: password })
});
if (data.twoFactor) {
temp2FA = { token: data.tempToken, email: data.email };
var e2 = $('login2FAEmail'); if (e2) e2.textContent = data.email;
var c2 = $('login2FACode'); if (c2) c2.value = '';
var x2 = $('login2FAError');
if (x2) { x2.textContent = ''; x2.classList.remove('show'); }
setAuthBtnLoading('loginBtn', false);
showLogin2FAStep();
showToast('Code sent to ' + data.email);
return false;
}
localStorage.setItem('nexivos_token', data.token);
localStorage.setItem('nexivos_user', JSON.stringify(data.user));
window.token = data.token; window.currentUser = data.user;
if ($('rememberMe') && $('rememberMe').checked) localStorage.setItem('nexivos_remember', email);
showToast('Welcome back, ' + data.user.name + '!');
setTimeout(function () { window.location.reload(); }, 300);
} catch (err) {
showAuthError('loginError', err.message || 'Login failed');
setAuthBtnLoading('loginBtn', false);
}
return false;
}

/* ═══════════ LOGIN (step 2 — 2FA) ═══════════ */
async function doLoginVerify(e) {
if (e) { e.preventDefault(); e.stopPropagation(); }
var code = ($('login2FACode') ? $('login2FACode').value.trim() : '');
var errEl = $('login2FAError');
if (errEl) { errEl.textContent = ''; errEl.classList.remove('show'); }
if (!code || code.length !== 6) return showAuthError('login2FAError', 'Enter the 6-digit code');
if (!temp2FA) return showAuthError('login2FAError', 'Session expired. Please log in again.');

var btn = $('login2FABtn');
if (btn) btn.disabled = true;
var tl = btn && btn.querySelector('.btn-loader'); if (tl) tl.classList.remove('hidden');
var tt = btn && btn.querySelector('.btn-text'); if (tt) tt.style.opacity = '0';
try {
var data = await api('/api/login/verify', {
method: 'POST',
body: JSON.stringify({ tempToken: temp2FA.token, code: code })
});
localStorage.setItem('nexivos_token', data.token);
localStorage.setItem('nexivos_user', JSON.stringify(data.user));
window.token = data.token; window.currentUser = data.user;
if ($('rememberMe') && $('rememberMe').checked && temp2FA) {
localStorage.setItem('nexivos_remember', temp2FA.email);
}
temp2FA = null;
showToast('Welcome back, ' + data.user.name + '!');
setTimeout(function () { window.location.reload(); }, 300);
} catch (err) {
showAuthError('login2FAError', err.message || 'Verification failed');
if (btn) btn.disabled = false;
if (tl) tl.classList.add('hidden');
if (tt) tt.style.opacity = '1';
}
return false;
}

/* ═══════════ REGISTER (step 1) ═══════════ */
async function doRegister(e) {
if (e) { e.preventDefault(); e.stopPropagation(); }
var name = ($('regName') ? $('regName').value.trim() : '');
var email = ($('regEmail') ? $('regEmail').value.trim() : '');
var password = ($('regPassword') ? $('regPassword').value : '');
var terms = $('agreeTerms');

if (!name) return showAuthError('regError', 'Please enter your name');
if (name.length < 2) return showAuthError('regError', 'Name must be 2+ characters');
if (!email) return showAuthError('regError', 'Please enter your email');
if (!isValidEmail(email)) return showAuthError('regError', 'Invalid email');
if (!password) return showAuthError('regError', 'Please create a password');
if (password.length < 6) return showAuthError('regError', 'Password must be 6+ chars');
if (terms && !terms.checked) return showAuthError('regError', 'Please agree to Terms');

setAuthBtnLoading('registerBtn', true);
try {
var data = await api('/api/register', {
method: 'POST',
body: JSON.stringify({ name: name, email: email, password: password })
});
if (data.pending) {
pendingSignup = { email: data.email, name: name };
var e3 = $('signupVerifyEmail'); if (e3) e3.textContent = data.email;
var c3 = $('signupCode'); if (c3) c3.value = '';
var x3 = $('signupVerifyError');
if (x3) { x3.textContent = ''; x3.classList.remove('show'); }
setAuthBtnLoading('registerBtn', false);
showSignupVerifyStep();
showToast('Verification code sent to ' + data.email);
return false;
}
localStorage.setItem('nexivos_token', data.token);
localStorage.setItem('nexivos_user', JSON.stringify(data.user));
window.token = data.token; window.currentUser = data.user;
showToast('Welcome to Nexivos, ' + data.user.name + '!');
setTimeout(function () { window.location.reload(); }, 300);
} catch (err) {
showAuthError('regError', err.message || 'Registration failed');
setAuthBtnLoading('registerBtn', false);
}
return false;
}

/* ═══════════ REGISTER (step 2 — email code) ═══════════ */
async function doSignupVerify(e) {
if (e) { e.preventDefault(); e.stopPropagation(); }
var code = ($('signupCode') ? $('signupCode').value.trim() : '');
var errEl = $('signupVerifyError');
if (errEl) { errEl.textContent = ''; errEl.classList.remove('show'); }
if (!code || code.length !== 6) return showAuthError('signupVerifyError', 'Enter the 6-digit code');
if (!pendingSignup) return showAuthError('signupVerifyError', 'Session expired. Please sign up again.');

var btn = $('signupVerifyBtn');
if (btn) btn.disabled = true;
var tl = btn && btn.querySelector('.btn-loader'); if (tl) tl.classList.remove('hidden');
var tt = btn && btn.querySelector('.btn-text'); if (tt) tt.style.opacity = '0';
try {
var data = await api('/api/register/verify', {
method: 'POST',
body: JSON.stringify({ email: pendingSignup.email, code: code })
});
localStorage.setItem('nexivos_token', data.token);
localStorage.setItem('nexivos_user', JSON.stringify(data.user));
window.token = data.token; window.currentUser = data.user;
pendingSignup = null;
showToast('Welcome to Nexivos, ' + data.user.name + '!');
setTimeout(function () { window.location.reload(); }, 300);
} catch (err) {
showAuthError('signupVerifyError', err.message || 'Verification failed');
if (btn) btn.disabled = false;
if (tl) tl.classList.add('hidden');
if (tt) tt.style.opacity = '1';
}
return false;
}

/* ═══════════ LOGOUT ═══════════ */
async function doLogout() {
var ok = await showConfirm('Logout?', 'Are you sure?', { icon: 'fa-right-from-bracket', okText: 'Logout' });
if (!ok) return;
try { await api('/api/logout', { method: 'POST' }); } catch (e) {}
localStorage.removeItem('nexivos_token');
localStorage.removeItem('nexivos_user');
window.token = ''; window.currentUser = null;
if (feedPollInterval) clearInterval(feedPollInterval);
if (chatPollInterval) clearInterval(chatPollInterval);
showToast('Logged out');
setTimeout(function () { window.location.reload(); }, 300);
}

/* ═══════════ FORGOT PASSWORD ═══════════ */
function openForgotModal() {
var m = $('forgotModal'); if (!m) return;
document.querySelectorAll('.forgot-step').forEach(function (s) {
s.classList.toggle('active', s.dataset.step === '1');
});
var e = $('forgotEmail'); if (e) e.value = '';
var c = $('forgotCode'); if (c) c.value = '';
var p1 = $('newPassword'); if (p1) p1.value = '';
var p2 = $('confirmPassword'); if (p2) p2.value = '';
['forgotError1', 'forgotError2', 'forgotError3'].forEach(function (id) {
var el = $(id); if (el) el.classList.remove('show');
});
m.classList.remove('hidden');
}
function showForgotStep(n) {
document.querySelectorAll('.forgot-step').forEach(function (s) {
s.classList.toggle('active', s.dataset.step === String(n));
});
}
window.nxvForgot = openForgotModal;

async function sendResetCode() {
var email = ($('forgotEmail') || {}).value ? $('forgotEmail').value.trim() : '';
var errEl = $('forgotError1');
if (errEl) errEl.classList.remove('show');
if (!email) { if (errEl) { errEl.textContent = 'Enter your email'; errEl.classList.add('show'); } return; }
var btn = $('sendResetCodeBtn');
if (btn) { btn.disabled = true; btn.querySelector('.btn-text').textContent = 'Sending...'; }
try {
var r = await api('/api/forgot-password', {
method: 'POST', auth: false,
body: JSON.stringify({ email: email })
});
var ed = $('forgotEmailDisplay'); if (ed) ed.textContent = email;
showForgotStep(2);
showToast('Code sent to ' + email);
} catch (err) {
if (errEl) { errEl.textContent = err.message; errEl.classList.add('show'); }
} finally {
if (btn) { btn.disabled = false; btn.querySelector('.btn-text').textContent = 'Send Reset Code'; }
}
}

async function verifyResetCode() {
var code = ($('forgotCode') || {}).value ? $('forgotCode').value.trim() : '';
var email = ($('forgotEmailDisplay') || {}).textContent || '';
var errEl = $('forgotError2');
if (errEl) errEl.classList.remove('show');
if (code.length !== 6) { if (errEl) { errEl.textContent = 'Enter 6-digit code'; errEl.classList.add('show'); } return; }
try {
await api('/api/verify-reset-code', {
method: 'POST', auth: false,
body: JSON.stringify({ email: email, code: code })
});
showForgotStep(3);
} catch (err) {
if (errEl) { errEl.textContent = err.message; errEl.classList.add('show'); }
}
}

async function submitResetPassword() {
var p1 = ($('newPassword') || {}).value || '';
var p2 = ($('confirmPassword') || {}).value || '';
var email = ($('forgotEmailDisplay') || {}).textContent || '';
var code = ($('forgotCode') || {}).value ? $('forgotCode').value.trim() : '';
var errEl = $('forgotError3');
if (errEl) errEl.classList.remove('show');
if (p1.length < 6) { if (errEl) { errEl.textContent = 'Password must be 6+ chars'; errEl.classList.add('show'); } return; }
if (p1 !== p2) { if (errEl) { errEl.textContent = 'Passwords do not match'; errEl.classList.add('show'); } return; }
try {
await api('/api/reset-password', {
method: 'POST', auth: false,
body: JSON.stringify({ email: email, code: code, newPassword: p1 })
});
showForgotStep(4);
} catch (err) {
if (errEl) { errEl.textContent = err.message; errEl.classList.add('show'); }
}
}

/* ═══════════ PROFILE ═══════════ */
function updateDetailsPreview(u) {
var el = $('profileDetailsPreview');
if (!el) return;
var items = [];
if (u.occupation) items.push({ icon: 'fa-briefcase', label: 'Works at', value: u.occupation });
if (u.education) items.push({ icon: 'fa-graduation-cap', label: 'Studied at', value: u.education });
if (u.location) items.push({ icon: 'fa-house', label: 'Lives in', value: u.location });
if (u.hometown) items.push({ icon: 'fa-location-dot', label: 'From', value: u.hometown });
if (u.relationship) items.push({ icon: 'fa-heart', label: 'Relationship', value: u.relationship });
if (u.hobbies) items.push({ icon: 'fa-star', label: 'Hobbies', value: u.hobbies });
if (u.website) items.push({ icon: 'fa-link', label: 'Website', value: u.website, isLink: true });
if (!items.length) { el.classList.remove('has-content'); el.innerHTML = ''; return; }
el.classList.add('has-content');
var html = '';
items.forEach(function (it) {
var valHTML;
if (it.isLink) {
var href = it.value;
if (!/^https?:\/\//i.test(href)) href = 'https://' + href;
valHTML = '<a class="pd-link" href="' + escapeHTML(href) + '" target="_blank" rel="noopener">' + escapeHTML(it.value) + '</a>';
} else {
valHTML = '<strong>' + escapeHTML(it.value) + '</strong>';
}
html += '<div class="profile-detail-item"><i class="fa-solid ' + it.icon + '"></i><div class="pd-text">' + it.label + ': ' + valHTML + '</div></div>';
});
el.innerHTML = html;
}

async function loadMyProfile() {
try {
var u = await api('/api/me');
window.currentUser = Object.assign({}, window.currentUser, u);
localStorage.setItem('nexivos_user', JSON.stringify(window.currentUser));
var el;
el = $('profileName'); if (el) el.value = u.name || '';
el = $('profileBio'); if (el) el.value = u.bio || '';
el = $('profileOccupation'); if (el) el.value = u.occupation || '';
el = $('profileEducation'); if (el) el.value = u.education || '';
el = $('profileLocation'); if (el) el.value = u.location || '';
el = $('profileHometown'); if (el) el.value = u.hometown || '';
el = $('profileRelationship'); if (el) el.value = u.relationship || '';
el = $('profileHobbies'); if (el) el.value = u.hobbies || '';
el = $('profileWebsite'); if (el) el.value = u.website || '';
updateDetailsPreview(u);
el = $('profileDisplayName'); if (el) el.textContent = u.name || '—';
el = $('profileAvatar'); if (el) el.innerHTML = avatarHTML(u.avatar);
el = $('profileCover'); if (el) el.style.backgroundImage = u.coverImage ? 'url(' + u.coverImage + ')' : '';
el = $('myAvatarSmall'); if (el) el.innerHTML = avatarHTML(u.avatar);
el = $('sidebarAvatar'); if (el) el.innerHTML = avatarHTML(u.avatar);
el = $('sidebarName'); if (el) el.textContent = u.name;
el = $('headerAvatar'); if (el) el.innerHTML = avatarHTML(u.avatar);
el = $('userMenuAvatar'); if (el) el.innerHTML = avatarHTML(u.avatar);
el = $('userMenuName'); if (el) el.textContent = u.name || '';
el = $('userMenuEmail'); if (el) el.textContent = u.email || '';
el = $('profileUsername'); if (el) el.textContent = u.username ? '@' + u.username : '@username';
el = $('profileJoined');
if (el && u.createdAt) {
var jd = new Date(u.createdAt);
var mo = ['January','February','March','April','May','June','July','August','September','October','November','December'];
el.innerHTML = '<i class="fa-solid fa-calendar"></i> Joined ' + mo[jd.getMonth()] + ' ' + jd.getFullYear();
}
updateProfileCounters();
var fc = (u.friends || []).length;
var sc = $('sidebarFriendsCount');
if (sc) { if (fc > 0) { sc.textContent = fc; sc.classList.remove('hidden'); } else sc.classList.add('hidden'); }
var statsEl = $('profileStats');
if (statsEl) {
statsEl.innerHTML =
'<div class="pstat-card"><div class="pstat-icon"><i class="fa-solid fa-newspaper"></i></div><div class="pstat-info"><strong>' + (u.postCount || 0) + '</strong><span>Posts</span></div></div>' +
'<div class="pstat-card"><div class="pstat-icon"><i class="fa-solid fa-user-group"></i></div><div class="pstat-info"><strong>' + fc + '</strong><span>Friends</span></div></div>' +
'<div class="pstat-card"><div class="pstat-icon"><i class="fa-solid fa-bookmark"></i></div><div class="pstat-info"><strong>' + ((u.savedPosts || []).length) + '</strong><span>Saved</span></div></div>';
}
} catch (e) { console.error('Profile:', e); }
}

function updateProfileCounters() {
var nEl = $('profileName'), bEl = $('profileBio'), hEl = $('profileHobbies');
var nc = $('profileNameCount'), bc = $('profileBioCount'), hc = $('profileHobbiesCount');
if (nEl && nc) nc.textContent = nEl.value.length + '/40';
if (bEl && bc) bc.textContent = bEl.value.length + '/150';
if (hEl && hc) hc.textContent = hEl.value.length + '/200';
}

/* ═══════════ FEED ═══════════ */
async function loadFeed(isAuto) {
try {
var feedEl = $('feed');
if (!feedEl) return;
if (!isAuto && lastPostCount === 0) {
feedEl.innerHTML = '<div class="post-card" style="padding:16px"><div style="display:flex;gap:12px"><div style="width:42px;height:42px;border-radius:50%;background:var(--border)"></div><div style="flex:1"><div style="height:12px;width:40%;background:var(--border);border-radius:6px;margin-bottom:8px"></div><div style="height:10px;width:25%;background:var(--border);border-radius:6px"></div></div></div></div>';
}
var posts = await api('/api/posts?filter=' + currentFeedFilter);
if (isAuto && posts.length === lastPostCount) return;
lastPostCount = posts.length;
feedEl.innerHTML = '';
if (!posts.length) {
var msg = {
'all': 'No posts yet. Be the first to share!',
'friends': 'No posts from your friends yet.',
'mine': "You haven't posted anything yet."
}[currentFeedFilter] || 'No posts';
feedEl.innerHTML = '<div style="text-align:center;color:var(--text-light);padding:60px 20px"><i class="fa-solid fa-newspaper" style="font-size:48px;opacity:.35;margin-bottom:16px;display:block"></i><p style="font-size:14px;line-height:1.6;max-width:280px;margin:0 auto">' + msg + '</p></div>';
return;
}
posts.forEach(function (p) { renderPost(p); });
} catch (e) {
var fe = $('feed');
if (fe) fe.innerHTML = '<p style="text-align:center;color:var(--danger);padding:20px">Failed: ' + escapeHTML(e.message) + '</p>';
}
}

function renderPost(post, prepend) {
var feedEl = $('feed');
if (!feedEl) return;
var el = document.createElement('div');
el.className = 'post-card' + (post.pinned ? ' pinned-card' : '');
el.dataset.id = post.id;
var myReaction = (post.reactions && window.currentUser && post.reactions[window.currentUser.id]) || null;
var isSaved = ((window.currentUser && window.currentUser.savedPosts) || []).indexOf(post.id) !== -1;

var mediaHTML = '';
if (post.media) {
if (post.mediaType === 'video') {
mediaHTML = '<div class="post-media"><video src="' + post.media + '" controls preload="metadata"></video><div class="video-views" id="views-' + post.id + '"><i class="fa-solid fa-eye"></i> <span class="view-count">' + (post.views || 0) + '</span></div></div>';
} else {
mediaHTML = '<div class="post-media"><img src="' + post.media + '" alt="" loading="lazy"></div>';
}
}

var comments = post.comments || [];
var commentsHTML = comments.map(function (c) {
var likes = c.likes || [];
var iLiked = window.currentUser && likes.indexOf(window.currentUser.id) !== -1;
return '<div class="comment"><div class="avatar" data-profile="' + c.userId + '" style="cursor:pointer">' + avatarHTML(c.userAvatar) + '</div><div class="comment-body"><div class="comment-bubble"><h5 data-profile="' + c.userId + '" style="cursor:pointer">' + escapeHTML(c.userName) + '</h5><p>' + escapeHTML(c.text) + '</p></div><div class="comment-actions"><button class="comment-like-btn' + (iLiked ? ' liked' : '') + '" data-post="' + post.id + '" data-comment="' + c.id + '"><i class="fa-solid fa-heart"></i> ' + (likes.length || 'Like') + '</button></div></div></div>';
}).join('');

var reactions = post.reactions || {};
var reactionCounts = {};
Object.values(reactions).forEach(function (t) { reactionCounts[t] = (reactionCounts[t] || 0) + 1; });
var totalReactions = Object.keys(reactions).length;
var reactionDisplay = '';
if (totalReactions > 0) {
reactionDisplay = Object.keys(reactionCounts).map(function (t) { return REACTION_ICONS[t]; }).join('') + ' ' + totalReactions;
}
var isOwner = window.currentUser && post.userId === window.currentUser.id;
var menuHTML = isOwner
? '<button class="post-menu-btn"><i class="fa-solid fa-ellipsis"></i></button><div class="post-menu-dropdown hidden" id="menu-' + post.id + '"><button class="pin-post-btn"><i class="fa-solid fa-thumbtack"></i> ' + (post.pinned ? 'Unpin' : 'Pin') + '</button><button class="edit-post-btn"><i class="fa-solid fa-pen"></i> Edit</button><button class="delete-post-btn"><i class="fa-solid fa-trash"></i> Delete</button></div>'
: '';

el.innerHTML =
'<div class="post-header">' +
'<div class="avatar" data-profile="' + post.userId + '" style="cursor:pointer">' + avatarHTML(post.userAvatar) + '</div>' +
'<div class="post-user-info" data-profile="' + post.userId + '" style="cursor:pointer">' +
'<h4>' + escapeHTML(post.userName) + '</h4>' +
'<span>' + timeAgo(post.createdAt) + (post.edited ? ' · Edited' : '') + '</span>' +
'</div>' + menuHTML +
'</div>' +
(post.text ? '<div class="post-text">' + escapeHTML(post.text) + '</div>' : '') +
mediaHTML +
'<div class="post-stats"><span class="reaction-count-btn" id="reaction-display-' + post.id + '">' + reactionDisplay + '</span><span>' + comments.length + ' comments · ' + (post.shares || 0) + ' shares</span></div>' +
'<div class="post-actions">' +
'<button class="action-btn like-btn' + (myReaction ? ' liked' : '') + '">' + (myReaction ? REACTION_ICONS[myReaction] + ' ' + myReaction.charAt(0).toUpperCase() + myReaction.slice(1) : '<i class="fa-solid fa-thumbs-up"></i> Like') + '</button>' +
'<button class="action-btn comment-btn"><i class="fa-solid fa-comment"></i> Comment</button>' +
'<button class="action-btn save-btn' + (isSaved ? ' saved' : '') + '"><i class="fa-solid fa-bookmark"></i> ' + (isSaved ? 'Saved' : 'Save') + '</button>' +
'<button class="action-btn share-btn"><i class="fa-solid fa-share"></i> Share</button>' +
'</div>' +
'<div class="comments-section' + (comments.length ? '' : ' hidden') + '">' +
'<div class="comments-list">' + commentsHTML + '</div>' +
'<div class="comment-input-row"><button class="emoji-btn">😀</button><input type="text" placeholder="Write a comment..." class="comment-input"><button class="send-comment">Send</button></div>' +
'</div>';

el.querySelectorAll('[data-profile]').forEach(function (e) {
e.onclick = function () { openUserProfile(post.userId); };
});

if (isOwner) {
var menuBtn = el.querySelector('.post-menu-btn');
var menuDrop = el.querySelector('#menu-' + post.id);
menuBtn.onclick = function (e) {
e.stopPropagation();
document.querySelectorAll('.post-menu-dropdown').forEach(function (m) { m.classList.add('hidden'); });
menuDrop.classList.toggle('hidden');
};
el.querySelector('.pin-post-btn').onclick = async function () {
menuDrop.classList.add('hidden');
try { var r = await api('/api/posts/' + post.id + '/pin', { method: 'POST' }); showToast(r.pinned ? 'Pinned' : 'Unpinned'); lastPostCount = 0; loadFeed(); }
catch (e) { showToast(e.message, 'error'); }
};
el.querySelector('.delete-post-btn').onclick = async function () {
menuDrop.classList.add('hidden');
var ok = await showConfirm('Delete post?', 'This cannot be undone.', { icon: 'fa-trash', okText: 'Delete' });
if (!ok) return;
try { await api('/api/posts/' + post.id, { method: 'DELETE' }); el.remove(); showToast('Deleted'); }
catch (e) { showToast(e.message, 'error'); }
};
el.querySelector('.edit-post-btn').onclick = function () {
editingPostId = post.id;
var t = $('editPostText'); if (t) t.value = post.text || '';
$('editPostModal').classList.remove('hidden');
menuDrop.classList.add('hidden');
};
}

var rDisplay = el.querySelector('#reaction-display-' + post.id);
if (rDisplay) rDisplay.onclick = function (e) {
e.stopPropagation();
if (totalReactions > 0) openReactionViewer(post.id);
};

var likeBtn = el.querySelector('.like-btn');
likeBtn.onclick = function () { submitReaction(post.id, 'like', el); };
var pressTimer;
function startPress() {
pressTimer = setTimeout(function () {
currentReactionPostId = post.id;
var rect = likeBtn.getBoundingClientRect();
var picker = $('reactionPicker');
picker.style.top = Math.max(10, rect.top - 60) + 'px';
picker.style.left = Math.max(10, Math.min(window.innerWidth - 280, rect.left)) + 'px';
picker.classList.remove('hidden');
}, 500);
}
function stopPress() { clearTimeout(pressTimer); }
likeBtn.addEventListener('mousedown', startPress);
likeBtn.addEventListener('mouseup', stopPress);
likeBtn.addEventListener('mouseleave', stopPress);
likeBtn.addEventListener('touchstart', startPress, { passive: true });
likeBtn.addEventListener('touchend', stopPress);

el.querySelector('.comment-btn').onclick = function () {
el.querySelector('.comments-section').classList.toggle('hidden');
};

var sendBtn = el.querySelector('.send-comment');
var commentInput = el.querySelector('.comment-input');
sendBtn.onclick = async function () {
var text = commentInput.value.trim();
if (!text) return;
try {
var c = await api('/api/posts/' + post.id + '/comment', {
method: 'POST', body: JSON.stringify({ text: text })
});
if (!post.comments) post.comments = [];
post.comments.push(c);
var list = el.querySelector('.comments-list');
var div = document.createElement('div');
div.className = 'comment';
div.innerHTML = '<div class="avatar">' + avatarHTML(c.userAvatar) + '</div><div class="comment-body"><div class="comment-bubble"><h5>' + escapeHTML(c.userName) + '</h5><p>' + escapeHTML(c.text) + '</p></div><div class="comment-actions"><button class="comment-like-btn" data-post="' + post.id + '" data-comment="' + c.id + '"><i class="fa-solid fa-heart"></i> Like</button></div></div>';
div.querySelector('.comment-like-btn').onclick = function () { toggleCommentLike(this, post.id, c.id); };
div.querySelector('.avatar').onclick = function () { openUserProfile(c.userId); };
list.appendChild(div);
commentInput.value = '';
el.querySelector('.comments-section').classList.remove('hidden');
} catch (e) { showToast(e.message, 'error'); }
};
commentInput.onkeypress = function (e) { if (e.key === 'Enter') sendBtn.click(); };

el.querySelectorAll('.comment-like-btn').forEach(function (btn) {
btn.onclick = function () { toggleCommentLike(btn, btn.dataset.post, btn.dataset.comment); };
});

el.querySelector('.emoji-btn').onclick = function (e) {
e.stopPropagation();
activeEmojiInput = commentInput;
var picker = $('emojiPicker');
var rect = e.currentTarget.getBoundingClientRect();
picker.style.top = Math.max(10, rect.top - 200) + 'px';
picker.style.left = Math.max(10, Math.min(window.innerWidth - 290, rect.left - 100)) + 'px';
picker.classList.toggle('hidden');
};

el.querySelector('.save-btn').onclick = async function (e) {
if (!window.currentUser) return;
var btn = e.currentTarget;
try {
var r = await api('/api/posts/' + post.id + '/save', { method: 'POST' });
if (r.saved) {
btn.classList.add('saved');
btn.innerHTML = '<i class="fa-solid fa-bookmark"></i> Saved';
if (!window.currentUser.savedPosts) window.currentUser.savedPosts = [];
window.currentUser.savedPosts.push(post.id);
localStorage.setItem('nexivos_user', JSON.stringify(window.currentUser));
showToast('Saved');
} else {
btn.classList.remove('saved');
btn.innerHTML = '<i class="fa-solid fa-bookmark"></i> Save';
window.currentUser.savedPosts = (window.currentUser.savedPosts || []).filter(function (id) { return id !== post.id; });
localStorage.setItem('nexivos_user', JSON.stringify(window.currentUser));
showToast('Removed');
}
} catch (e) { showToast(e.message, 'error'); }
};

el.querySelector('.share-btn').onclick = async function () {
try {
var r = await api('/api/posts/' + post.id + '/share', { method: 'POST' });
post.shares = r.shares;
el.querySelectorAll('.post-stats span')[1].textContent = (post.comments || []).length + ' comments · ' + r.shares + ' shares';
if (navigator.clipboard) navigator.clipboard.writeText(location.href);
showToast('Link copied');
} catch (e) { showToast(e.message, 'error'); }
};

var videoEl = el.querySelector('video');
if (videoEl) {
var counted = false;
var viewsEl = el.querySelector('#views-' + post.id + ' .view-count');
videoEl.addEventListener('play', async function () {
if (counted) return;
counted = true;
try { var res = await api('/api/posts/' + post.id + '/view', { method: 'POST' }); if (viewsEl && res.views !== undefined) viewsEl.textContent = res.views; } catch (e) {}
});
}

if (prepend) feedEl.prepend(el);
else feedEl.appendChild(el);
}

function submitReaction(postId, type, el) {
api('/api/posts/' + postId + '/react', {
method: 'POST', body: JSON.stringify({ type: type })
}).then(function (r) {
var lb = el.querySelector('.like-btn');
if (r.myReaction) {
lb.classList.add('liked');
lb.innerHTML = REACTION_ICONS[r.myReaction] + ' ' + r.myReaction.charAt(0).toUpperCase() + r.myReaction.slice(1);
} else {
lb.classList.remove('liked');
lb.innerHTML = '<i class="fa-solid fa-thumbs-up"></i> Like';
}
var d = '';
if (r.counts && Object.keys(r.counts).length > 0) {
d = Object.keys(r.counts).map(function (t) { return REACTION_ICONS[t]; }).join('') + ' ' +
Object.values(r.counts).reduce(function (a, b) { return a + b; }, 0);
}
var de = $('reaction-display-' + postId);
if (de) de.textContent = d;
}).catch(function (e) { showToast(e.message, 'error'); });
$('reactionPicker').classList.add('hidden');
}

async function toggleCommentLike(btn, postId, commentId) {
try {
var r = await api('/api/posts/' + postId + '/comment/' + commentId + '/like', { method: 'POST' });
btn.classList.toggle('liked', r.liked);
btn.innerHTML = '<i class="fa-solid fa-heart"></i> ' + (r.likes || 'Like');
} catch (e) {}
}

async function openReactionViewer(postId) {
try {
$('reactionViewerModal').classList.remove('hidden');
$('reactionViewerTabs').innerHTML = '';
$('reactionViewerList').innerHTML = '<div style="padding:30px;text-align:center">Loading...</div>';
var data = await api('/api/posts/' + postId + '/reactions');
var tabsEl = $('reactionViewerTabs');
var allTab = document.createElement('button');
allTab.className = 'reaction-tab active';
allTab.textContent = 'All ' + data.total;
allTab.dataset.type = 'all';
tabsEl.appendChild(allTab);
Object.keys(data.counts).forEach(function (t) {
var tab = document.createElement('button');
tab.className = 'reaction-tab';
tab.textContent = REACTION_ICONS[t] + ' ' + data.counts[t];
tab.dataset.type = t;
tabsEl.appendChild(tab);
});
function renderList(type) {
var list = $('reactionViewerList');
list.innerHTML = '';
var f = type === 'all' ? data.list : data.list.filter(function (x) { return x.type === type; });
if (!f.length) { list.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-light)">None</div>'; return; }
f.forEach(function (it) {
var d = document.createElement('div');
d.className = 'reaction-viewer-item';
d.innerHTML = '<div class="avatar">' + avatarHTML(it.user.avatar) + '</div><div class="rv-info"><h4>' + escapeHTML(it.user.name) + '</h4><p>' + escapeHTML(it.user.bio || '') + '</p></div><div class="rv-icon">' + REACTION_ICONS[it.type] + '</div>';
d.onclick = function () { $('reactionViewerModal').classList.add('hidden'); openUserProfile(it.user.id); };
list.appendChild(d);
});
}
renderList('all');
tabsEl.querySelectorAll('.reaction-tab').forEach(function (tab) {
tab.onclick = function () {
tabsEl.querySelectorAll('.reaction-tab').forEach(function (t) { t.classList.remove('active'); });
tab.classList.add('active');
renderList(tab.dataset.type);
};
});
} catch (e) { showToast(e.message, 'error'); }
}

/* ═══════════ USER PROFILE ═══════════ */
async function openUserProfile(userId) {
try {
if (window.currentUser && userId === window.currentUser.id) {
$('profileModal').classList.remove('hidden');
loadMyProfile();
return;
}
closeAllModals();
$('userProfileModal').classList.remove('hidden');
$('viewProfileCover').style.backgroundImage = '';
$('viewProfileAvatar').innerHTML = '<i class="fa-solid fa-user"></i>';
$('viewProfileName').textContent = 'Loading...';
$('viewProfileBio').textContent = '';
$('viewProfileStats').innerHTML = '';
$('viewProfileActions').innerHTML = '';
$('viewProfilePosts').innerHTML = '';
$('viewProfilePhotos').innerHTML = '';
document.querySelectorAll('.profile-tab').forEach(function (t, i) { t.classList.toggle('active', i === 0); });
$('viewProfilePosts').classList.remove('hidden');
$('viewProfilePhotos').classList.add('hidden');

var res = await Promise.all([
api('/api/users/' + userId),
api('/api/users/' + userId + '/posts'),
api('/api/users/' + userId + '/photos')
]);
var u = res[0], posts = res[1], photos = res[2];
$('viewProfileAvatar').innerHTML = avatarHTML(u.avatar);
if (u.coverImage) $('viewProfileCover').style.backgroundImage = 'url(' + u.coverImage + ')';
$('viewProfileName').textContent = u.name;
$('viewProfileBio').textContent = u.bio || 'No bio';
$('viewProfileStats').innerHTML = '<div><strong>' + u.postCount + '</strong><span>Posts</span></div><div><strong>' + u.friendCount + '</strong><span>Friends</span></div><div><strong>' + photos.length + '</strong><span>Photos</span></div>';

var actions = '';
if (u.isMe) actions = '<button class="btn-secondary" id="goToMyProfile"><i class="fa-solid fa-pen"></i> Edit Profile</button>';
else if (u.isFriend) actions = '<button class="btn-primary" id="msgFromProfile"><i class="fa-solid fa-comment"></i> Message</button><button class="btn-secondary" id="unfriendBtn" style="color:var(--danger)"><i class="fa-solid fa-user-minus"></i> Unfriend</button>';
else if (u.requestSent) actions = '<button class="btn-pending" disabled><i class="fa-solid fa-clock"></i> Sent</button>';
else if (u.requestReceived) actions = '<button class="btn-accept" id="acceptFromProfile"><i class="fa-solid fa-check"></i> Accept</button>';
else actions = '<button class="btn-primary" id="addFromProfile"><i class="fa-solid fa-user-plus"></i> Add Friend</button>';
$('viewProfileActions').innerHTML = actions;

var pd = $('viewProfilePosts');
pd.innerHTML = '';
if (!posts.length) pd.innerHTML = '<p style="text-align:center;color:var(--text-light);padding:20px">No posts</p>';
else posts.slice(0, 10).forEach(function (p) {
var item = document.createElement('div');
item.className = 'view-post-item';
item.innerHTML = (p.text ? '<div class="vp-text">' + escapeHTML(p.text.substring(0, 150)) + '</div>' : '') + '<div class="vp-time">' + timeAgo(p.createdAt) + '</div>';
pd.appendChild(item);
});

var phd = $('viewProfilePhotos');
phd.innerHTML = '';
if (!photos.length) phd.innerHTML = '<p class="photo-gallery-empty">No photos</p>';
else photos.forEach(function (p) {
var item = document.createElement('div');
item.className = 'photo-gallery-item';
if (p.mediaType === 'video') item.innerHTML = '<video src="' + p.media + '" muted></video>';
else item.innerHTML = '<img src="' + p.media + '" alt="">';
phd.appendChild(item);
});

if (u.isMe) $('goToMyProfile').onclick = function () { $('userProfileModal').classList.add('hidden'); $('profileModal').classList.remove('hidden'); loadMyProfile(); };
if (u.isFriend) {
$('msgFromProfile').onclick = function () { $('userProfileModal').classList.add('hidden'); openMessenger(u.id, u.name); };
$('unfriendBtn').onclick = async function () {
var ok = await showConfirm('Unfriend ' + u.name + '?', 'Send a new request to reconnect.', { icon: 'fa-user-minus', okText: 'Unfriend' });
if (!ok) return;
try { await api('/api/friends/unfriend/' + u.id, { method: 'POST' }); showToast('Unfriended'); $('userProfileModal').classList.add('hidden'); loadUsersAndRequests(); }
catch (e) { showToast(e.message, 'error'); }
};
}
if (u.requestReceived) $('acceptFromProfile').onclick = async function () {
try { await api('/api/friends/accept/' + u.id, { method: 'POST' }); showToast('Accepted'); openUserProfile(u.id); loadUsersAndRequests(); }
catch (e) { showToast(e.message, 'error'); }
};
if (!u.isMe && !u.isFriend && !u.requestSent && !u.requestReceived) $('addFromProfile').onclick = async function () {
try { await api('/api/friends/request/' + u.id, { method: 'POST' }); showToast('Request sent'); openUserProfile(u.id); }
catch (e) { showToast(e.message, 'error'); }
};
} catch (e) { showToast(e.message, 'error'); }
}

/* ═══════════ USERS / FRIENDS ═══════════ */
async function loadUsersAndRequests() {
try {
var me = await api('/api/me');
window.currentUser = Object.assign({}, window.currentUser, me);
var all = await api('/api/users');
var map = {};
all.forEach(function (u) { map[u.id] = u; });

var rl = $('friendRequestsList');
if (rl) {
rl.innerHTML = '';
if (me.friendRequests && me.friendRequests.length) {
me.friendRequests.forEach(function (id) {
var u = map[id];
if (!u) return;
var d = document.createElement('div');
d.style.cssText = 'display:flex;gap:10px;padding:8px;border-radius:10px;margin-bottom:8px';
d.innerHTML = '<div class="avatar" style="cursor:pointer;width:42px;height:42px;border-radius:50%;overflow:hidden;background:var(--bg);display:flex;align-items:center;justify-content:center;flex-shrink:0">' + avatarHTML(u.avatar) + '</div><div style="flex:1;min-width:0"><h4 style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escapeHTML(u.name) + '</h4><div style="display:flex;gap:6px;margin-top:6px"><button class="btn-accept">Confirm</button><button class="btn-decline">Delete</button></div></div>';
d.querySelector('.avatar').onclick = function () { openUserProfile(u.id); };
d.querySelector('.btn-accept').onclick = async function (ev) {
var b = ev.currentTarget; b.disabled = true; b.textContent = '...';
try { await api('/api/friends/accept/' + u.id, { method: 'POST' }); showToast(u.name + ' is now your friend!'); await loadUsersAndRequests(); }
catch (e) { showToast(e.message, 'error'); b.disabled = false; b.textContent = 'Confirm'; }
};
d.querySelector('.btn-decline').onclick = async function () {
try { await api('/api/friends/cancel-request/' + u.id, { method: 'POST' }); showToast('Deleted'); await loadUsersAndRequests(); }
catch (e) { showToast(e.message, 'error'); }
};
rl.appendChild(d);
});
} else rl.innerHTML = '<p style="font-size:13px;color:var(--text-light)">No friend requests</p>';
}

var sl = $('suggestionsList');
if (sl) {
sl.innerHTML = '';
var sugg = all.filter(function (u) {
return u.id !== me.id &&
!(me.friends || []).includes(u.id) &&
!(me.friendRequests || []).includes(u.id) &&
!(me.sentRequests || []).includes(u.id);
});
if (sugg.length) {
sugg.slice(0, 3).forEach(function (u) {
var d = document.createElement('div');
d.style.cssText = 'display:flex;gap:10px;padding:8px;border-radius:10px;margin-bottom:8px';
d.innerHTML = '<div class="avatar" style="cursor:pointer;width:42px;height:42px;border-radius:50%;overflow:hidden;background:var(--bg);display:flex;align-items:center;justify-content:center;flex-shrink:0">' + avatarHTML(u.avatar) + '</div><div style="flex:1;min-width:0"><h4 style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escapeHTML(u.name) + '</h4><div style="margin-top:6px"><button class="btn-add-friend">Add Friend</button></div></div>';
d.querySelector('.avatar').onclick = function () { openUserProfile(u.id); };
d.querySelector('.btn-add-friend').onclick = async function (ev) {
var b = ev.currentTarget; b.disabled = true; b.textContent = 'Sent';
try { await api('/api/friends/request/' + u.id, { method: 'POST' }); showToast('Sent!'); loadUsersAndRequests(); }
catch (e) { showToast(e.message, 'error'); b.disabled = false; b.textContent = 'Add Friend'; }
};
sl.appendChild(d);
});
} else sl.innerHTML = '<p style="font-size:13px;color:var(--text-light)">No suggestions</p>';
}

var cl = $('contactsList');
if (cl) {
cl.innerHTML = '';
if (me.friends && me.friends.length) {
me.friends.slice(0, 8).forEach(function (id) {
var u = map[id];
if (!u) return;
var d = document.createElement('div');
d.style.cssText = 'display:flex;gap:10px;padding:8px;border-radius:10px;cursor:pointer;margin-bottom:8px;align-items:center';
d.innerHTML = '<div class="avatar" style="width:42px;height:42px;border-radius:50%;overflow:hidden;background:var(--bg);display:flex;align-items:center;justify-content:center;flex-shrink:0">' + avatarHTML(u.avatar) + '</div><div style="flex:1;min-width:0"><h4 style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escapeHTML(u.name) + '</h4></div>';
d.onclick = function () { openMessenger(u.id, u.name); };
cl.appendChild(d);
});
} else cl.innerHTML = '<p style="font-size:13px;color:var(--text-light)">No friends yet</p>';
}
} catch (e) { console.error('Users:', e); }
}

async function loadFriendsModalData() {
try {
document.querySelectorAll('.friends-list-section').forEach(function (s) {
s.innerHTML = '<div style="padding:20px;text-align:center">Loading...</div>';
});
var data = await api('/api/friends/data');

function makeCard(u, type) {
var d = document.createElement('div');
d.className = 'friend-card';
var actions = '';
if (type === 'friend') actions = '<button class="btn-message">Message</button>';
else if (type === 'request') actions = '<div style="display:flex;gap:6px"><button class="btn-accept">Confirm</button><button class="btn-decline">Delete</button></div>';
else if (type === 'sent') actions = '<button class="btn-cancel-request">Cancel</button>';
else if (type === 'suggestion') actions = '<button class="btn-add-friend">Add Friend</button>';
d.innerHTML = '<div class="avatar" data-profile style="cursor:pointer">' + avatarHTML(u.avatar) + '</div><div class="friend-card-info" data-profile style="cursor:pointer"><h4>' + escapeHTML(u.name) + '</h4><p>' + escapeHTML(u.bio || '') + '</p></div>' + actions;
d.querySelectorAll('[data-profile]').forEach(function (el) { el.onclick = function () { openUserProfile(u.id); }; });
return d;
}

var mfl = $('myFriendsList'); mfl.innerHTML = '';
if (!data.myFriends.length) mfl.innerHTML = '<p style="text-align:center;color:var(--text-light);padding:24px;font-size:14px">No friends yet</p>';
else data.myFriends.forEach(function (u) {
var c = makeCard(u, 'friend');
c.querySelector('.btn-message').onclick = function () { $('friendsModal').classList.add('hidden'); openMessenger(u.id, u.name); };
mfl.appendChild(c);
});

var rl = $('mobileFriendRequestsList'); rl.innerHTML = '';
if (!data.requests.length) rl.innerHTML = '<p style="text-align:center;color:var(--text-light);padding:24px;font-size:14px">No requests</p>';
else data.requests.forEach(function (u) {
var c = makeCard(u, 'request');
c.querySelector('.btn-accept').onclick = async function (e) {
var b = e.currentTarget; b.disabled = true; b.textContent = '...';
try { await api('/api/friends/accept/' + u.id, { method: 'POST' }); showToast('Accepted'); await loadFriendsModalData(); await loadUsersAndRequests(); }
catch (err) { showToast(err.message, 'error'); b.disabled = false; b.textContent = 'Confirm'; }
};
c.querySelector('.btn-decline').onclick = async function () {
try { await api('/api/friends/cancel-request/' + u.id, { method: 'POST' }); showToast('Deleted'); await loadFriendsModalData(); }
catch (err) { showToast(err.message, 'error'); }
};
rl.appendChild(c);
});

var sl = $('mobileSentRequestsList'); sl.innerHTML = '';
if (!data.sentRequests.length) sl.innerHTML = '<p style="text-align:center;color:var(--text-light);padding:24px;font-size:14px">No sent</p>';
else data.sentRequests.forEach(function (u) {
var c = makeCard(u, 'sent');
c.querySelector('.btn-cancel-request').onclick = async function () {
try { await api('/api/friends/cancel-request/' + u.id, { method: 'POST' }); showToast('Cancelled'); await loadFriendsModalData(); }
catch (err) { showToast(err.message, 'error'); }
};
sl.appendChild(c);
});

var sg = $('mobileSuggestionsList'); sg.innerHTML = '';
if (!data.suggestions.length) sg.innerHTML = '<p style="text-align:center;color:var(--text-light);padding:24px;font-size:14px">No suggestions</p>';
else data.suggestions.forEach(function (u) {
var c = makeCard(u, 'suggestion');
c.querySelector('.btn-add-friend').onclick = async function (e) {
var b = e.currentTarget; b.disabled = true; b.textContent = 'Sent';
try { await api('/api/friends/request/' + u.id, { method: 'POST' }); showToast('Sent'); await loadFriendsModalData(); await loadUsersAndRequests(); }
catch (err) { showToast(err.message, 'error'); b.disabled = false; b.textContent = 'Add Friend'; }
};
sg.appendChild(c);
});
} catch (e) { showToast(e.message, 'error'); }
}

/* ═══════════ STORIES ═══════════ */
async function loadStories() {
try {
var stories = await api('/api/stories');
storyState.allStories = stories || [];
var c = $('storiesContainer');
if (!c) return;
c.innerHTML = '<div class="story-card create-story" id="createStoryBtn"><div class="story-avatar"><i class="fa-solid fa-plus"></i></div><span>Create Story</span></div>';
var csb = $('createStoryBtn');
if (csb) csb.onclick = function () { $('storyModal').classList.remove('hidden'); };
stories.forEach(function (s) {
var d = document.createElement('div');
d.className = 'story-card';
var av = s.userAvatar ? '<img src="' + s.userAvatar + '" alt="">' : '<i class="fa-solid fa-user"></i>';
d.innerHTML = '<img class="story-bg" src="' + s.media + '" alt="" loading="lazy"><div class="story-avatar-ring">' + av + '</div><span>' + escapeHTML(s.userName) + '</span>';
d.onclick = function () { viewStory(s); };
c.appendChild(d);
});
} catch (e) { console.error('[Stories]', e); }
}

function buildProgressBars(count, activeIndex) {
var progress = document.querySelector('#viewStoryModal .story-progress');
if (!progress) return;
var html = '';
for (var i = 0; i < count; i++) {
var cls = i < activeIndex ? 'completed' : '';
html += '<div class="story-progress-segment"><div class="story-progress-fill ' + cls + '" data-idx="' + i + '"></div></div>';
}
progress.innerHTML = html;
storyState.progressEls = progress.querySelectorAll('.story-progress-fill');
}

function updateProgressBar(index, animating) {
if (!storyState.progressEls) return;
var els = storyState.progressEls;
for (var i = 0; i < els.length; i++) {
var el = els[i];
el.classList.remove('completed', 'filling');
el.style.transition = 'none';
el.style.width = i < index ? '100%' : '0%';
}
if (els[index]) {
var cur = els[index];
cur.style.transition = 'none';
cur.style.width = '0%';
void cur.offsetWidth;
if (animating) {
cur.style.transition = 'width 5s linear';
cur.style.width = '100%';
cur.classList.add('filling');
}
}
}

function showStoryAt(index) {
if (!storyState.stories.length) return;
if (index < 0) index = 0;
if (index >= storyState.stories.length) { closeStoryViewer(); return; }
storyState.currentIndex = index;
storyState.paused = false;
var story = storyState.stories[index];
var modal = $('viewStoryModal');
if (!modal) return;
var oldVids = modal.querySelectorAll('video');
for (var v = 0; v < oldVids.length; v++) { try { oldVids[v].pause(); } catch (e) {} }

var avatarEl = $('storyViewerAvatar');
var nameEl = $('storyViewerName');
if (avatarEl) avatarEl.innerHTML = story.userAvatar ? '<img src="' + story.userAvatar + '" alt="">' : '<i class="fa-solid fa-user" style="color:#fff;font-size:15px"></i>';
if (nameEl) nameEl.textContent = story.userName || 'User';

var header = modal.querySelector('.story-header');
if (header) {
header.onclick = function (e) {
e.stopPropagation(); e.preventDefault();
closeStoryViewer();
if (story.userId) setTimeout(function () { openUserProfile(story.userId); }, 200);
};
}

var duration = 5000;
var container = $('storyMediaContainer');
if (container) {
if (story.mediaType === 'video') {
var vid = document.createElement('video');
vid.src = story.media; vid.autoplay = true; vid.playsInline = true;
vid.style.cssText = 'width:100%;height:100%;object-fit:cover;position:absolute;top:0;left:0';
container.innerHTML = ''; container.appendChild(vid);
vid.onloadedmetadata = function () {
var dur = (vid.duration && isFinite(vid.duration)) ? vid.duration * 1000 : 5000;
if (dur > 60000) dur = 60000;
startStoryTimer(dur);
};
vid.onended = function () { nextStory(); };
vid.play().catch(function () {});
} else {
container.innerHTML = '<img src="' + story.media + '" alt="" style="width:100%;height:100%;object-fit:cover;position:absolute;top:0;left:0">';
startStoryTimer(duration);
}
}
buildProgressBars(storyState.stories.length, index);
updateProgressBar(index, true);
}

function startStoryTimer(duration) {
clearTimeout(storyState.timer);
if (storyState.paused) return;
storyState.timer = setTimeout(function () { nextStory(); }, duration);
}
function nextStory() {
if (storyState.paused) return;
if (storyState.currentIndex + 1 < storyState.stories.length) showStoryAt(storyState.currentIndex + 1);
else closeStoryViewer();
}
function prevStory() {
if (storyState.currentIndex - 1 >= 0) showStoryAt(storyState.currentIndex - 1);
else showStoryAt(0);
}
function pauseStory() {
storyState.paused = true;
clearTimeout(storyState.timer);
var modal = $('viewStoryModal');
if (modal) modal.classList.add('paused');
var vid = modal && modal.querySelector('video');
if (vid) { try { vid.pause(); } catch (e) {} }
}
function resumeStory() {
if (!storyState.paused) return;
storyState.paused = false;
var modal = $('viewStoryModal');
if (modal) modal.classList.remove('paused');
var vid = modal && modal.querySelector('video');
if (vid) { try { vid.play(); } catch (e) {} }
startStoryTimer(5000);
}
function viewStory(story) {
storyState.stories = storyState.allStories.length ? storyState.allStories : [story];
var idx = storyState.stories.findIndex(function (s) { return s.id === story.id; });
if (idx === -1) idx = 0;
var modal = $('viewStoryModal');
if (!modal) return;
modal.classList.remove('hidden');
buildProgressBars(storyState.stories.length, idx);
setupStoryTapZones();
showStoryAt(idx);
}
function closeStoryViewer() {
var modal = $('viewStoryModal');
if (!modal) return;
modal.classList.add('hidden');
modal.classList.remove('paused');
clearTimeout(storyState.timer);
storyState.paused = false;
var vids = modal.querySelectorAll('video');
for (var i = 0; i < vids.length; i++) { try { vids[i].pause(); } catch (e) {} }
var container = $('storyMediaContainer');
if (container) container.innerHTML = '';
}
function setupStoryTapZones() {
var viewer = document.querySelector('#viewStoryModal .story-viewer');
if (!viewer || viewer._tapZonesSetup) return;
viewer._tapZonesSetup = true;
var prevZone = document.createElement('div');
prevZone.className = 'story-tap-prev';
prevZone.onclick = function (e) { e.stopPropagation(); prevStory(); };
var nextZone = document.createElement('div');
nextZone.className = 'story-tap-next';
nextZone.onclick = function (e) { e.stopPropagation(); nextStory(); };
viewer.appendChild(prevZone);
viewer.appendChild(nextZone);
}

/* ═══════════ MESSENGER ═══════════ */
async function openMessenger(fid, fname) {
currentChatFriendId = fid;
$('chatWithName').textContent = fname;
$('messengerModal').classList.remove('hidden');
try {
var u = await api('/api/users/' + fid);
$('chatAvatar').innerHTML = u.avatar ? '<img src="' + u.avatar + '" alt="">' : '<i class="fa-solid fa-user"></i>';
} catch (e) {}
loadChatMessages();
if (chatPollInterval) clearInterval(chatPollInterval);
chatPollInterval = setInterval(loadChatMessages, 3000);
}

async function loadChatMessages() {
if (!currentChatFriendId) return;
try {
var msgs = await api('/api/messages/' + currentChatFriendId);
var body = $('chatMessages');
var wasBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
body.innerHTML = '';
if (!msgs.length) {
body.innerHTML = '<div class="messenger-empty"><div class="empty-icon"><i class="fa-solid fa-comments"></i></div><h4>Say hi! 👋</h4><p>Start the conversation</p></div>';
} else {
var lastDate = '';
msgs.forEach(function (m) {
var md = new Date(m.createdAt).toDateString();
if (md !== lastDate) {
var sep = document.createElement('div');
sep.className = 'date-separator';
sep.innerHTML = '<span>' + fmtMsgDate(m.createdAt) + '</span>';
body.appendChild(sep);
lastDate = md;
}
var isSent = window.currentUser && m.senderId === window.currentUser.id;
var d = document.createElement('div');
d.className = 'message-bubble ' + (isSent ? 'sent' : 'received');
d.innerHTML = '<div>' + escapeHTML(m.text) + '</div><div class="message-time">' + fmtMsgTime(m.createdAt) + '</div>';
body.appendChild(d);
});
}
if (wasBottom) requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; });
await api('/api/messages/' + currentChatFriendId + '/read', { method: 'POST' });
checkUnreadMessages();
} catch (e) {}
}

async function sendMessage() {
var inp = $('chatInput');
var text = inp.value.trim();
if (!text || !currentChatFriendId) return;
inp.value = '';
try {
await api('/api/messages/' + currentChatFriendId, { method: 'POST', body: JSON.stringify({ text: text }) });
loadChatMessages();
} catch (e) { showToast(e.message, 'error'); }
}

async function loadInboxList() {
try {
var cs = await api('/api/conversations/list');
var list = $('inboxList');
list.innerHTML = '';
if (!cs.length) {
list.innerHTML = '<p style="text-align:center;color:var(--text-light);padding:40px 20px;font-size:14px">No conversations yet.</p>';
return;
}
cs.forEach(function (c) {
var d = document.createElement('div');
d.className = 'inbox-item' + (c.unreadCount > 0 ? ' unread' : '');
var preview = c.lastMessage.senderId === window.currentUser.id ? 'You: ' + c.lastMessage.text : c.lastMessage.text;
d.innerHTML = '<div class="avatar">' + avatarHTML(c.user.avatar) + '</div><div class="inbox-item-info" style="flex:1;min-width:0"><h4>' + escapeHTML(c.user.name) + '</h4><p style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escapeHTML(preview.substring(0, 45)) + '</p></div>' + (c.unreadCount > 0 ? '<div class="unread-dot"></div>' : '');
d.onclick = function () { $('messengerInboxModal').classList.add('hidden'); openMessenger(c.user.id, c.user.name); };
list.appendChild(d);
});
} catch (e) {}
}

/* ═══════════ NOTIFICATIONS ═══════════ */
async function loadNotifications() {
try {
var data = await api('/api/notifications');
var list = $('notificationsList');
if (!list) return;
list.innerHTML = '';
var unread = data.unreadCount || 0;
updateNotifBadge(unread);
if (!data.notifications.length) {
list.innerHTML = '<div class="dropdown-empty"><i class="fa-solid fa-bell"></i><div>No notifications</div></div>';
return;
}
var map = {};
data.users.forEach(function (u) { map[u.id] = u; });
data.notifications.forEach(function (n) {
var fu = map[n.fromUserId];
if (!fu) return;
var text = '';
if (n.type === 'friend_request') text = '<strong>' + escapeHTML(fu.name) + '</strong> sent you a friend request';
else if (n.type === 'friend_accept') text = '<strong>' + escapeHTML(fu.name) + '</strong> accepted your request';
else if (n.type === 'reaction') text = '<strong>' + escapeHTML(fu.name) + '</strong> reacted to your post';
else if (n.type === 'comment') text = '<strong>' + escapeHTML(fu.name) + '</strong> commented on your post';
else if (n.type === 'comment_like') text = '<strong>' + escapeHTML(fu.name) + '</strong> liked your comment';
var d = document.createElement('div');
d.style.cssText = 'display:flex;gap:12px;padding:12px;border-radius:10px;cursor:pointer;' + (n.read ? '' : 'background:var(--primary-light)');
d.innerHTML = '<div class="avatar" style="width:40px;height:40px;border-radius:50%;overflow:hidden;flex-shrink:0;background:var(--bg);display:flex;align-items:center;justify-content:center">' + avatarHTML(fu.avatar) + '</div><div style="flex:1;font-size:13.5px;line-height:1.45"><div>' + text + '</div><div style="font-size:12px;color:var(--text-light);margin-top:3px">' + timeAgo(n.createdAt) + '</div></div>';
d.onclick = function () { $('notificationsDropdown').classList.add('hidden'); openUserProfile(fu.id); };
list.appendChild(d);
});
} catch (e) { console.error('Notifications:', e); }
}

function updateNotifBadge(n) {
var b = $('notifBadge');
if (!b) return;
if (n > 0) { b.textContent = n > 9 ? '9+' : n; b.classList.remove('hidden'); }
else b.classList.add('hidden');
}

async function checkUnreadMessages() {
try {
var d = await api('/api/messages/unread/count');
var b = $('msgBadge');
if (!b) return;
if (d.count > 0) { b.textContent = d.count > 9 ? '9+' : d.count; b.classList.remove('hidden'); }
else b.classList.add('hidden');
} catch (e) {}
}

async function loadMessagesDropdown() {
try {
var list = await api('/api/conversations/list');
var el = $('messagesDropdownList');
el.innerHTML = '';
if (!list.length) {
el.innerHTML = '<div class="dropdown-empty"><i class="fa-brands fa-facebook-messenger"></i><div>No conversations</div></div>';
return;
}
list.slice(0, 5).forEach(function (c) {
var d = document.createElement('div');
d.style.cssText = 'display:flex;gap:12px;padding:10px;border-radius:10px;cursor:pointer;align-items:center';
var isMe = c.lastMessage.senderId === window.currentUser.id;
var preview = (isMe ? 'You: ' : '') + c.lastMessage.text;
d.innerHTML = '<div style="width:46px;height:46px;border-radius:50%;overflow:hidden;background:var(--bg);display:flex;align-items:center;justify-content:center;flex-shrink:0">' + avatarHTML(c.user.avatar) + '</div><div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escapeHTML(c.user.name) + '</div><div style="font-size:12.5px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escapeHTML(preview.substring(0, 40)) + '</div></div>';
d.onclick = function () { $('messagesDropdown').classList.add('hidden'); openMessenger(c.user.id, c.user.name); };
el.appendChild(d);
});
} catch (e) {}
}

/* ═══════════ SEARCH ═══════════ */
function searchHL(text, q) {
if (!text || !q) return escapeHTML(text || '');
var s = escapeHTML(text);
var re = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
try { return s.replace(new RegExp('(' + re + ')', 'gi'), '<span class="match-highlight">$1</span>'); }
catch (e) { return s; }
}

async function performSearch(q) {
var dd = $('searchDropdown'), ct = $('searchDropdownContent');
if (!dd || !ct) return;
ct.innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-light)">Searching...</div>';
dd.classList.remove('hidden');
try {
var data = await api('/api/search?q=' + encodeURIComponent(q) + '&limit=15');
if (!data.users.length && !data.posts.length) {
ct.innerHTML = '<div style="padding:40px 20px;text-align:center;color:var(--text-light)"><i class="fa-solid fa-magnifying-glass" style="font-size:32px;opacity:.35;margin-bottom:12px;display:block"></i><div style="font-size:14px">No results for "' + escapeHTML(q) + '"</div></div>';
return;
}
var html = '';
if (data.users.length) {
html += '<div style="padding:6px 0"><div style="padding:8px 12px 6px;font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-light)">People</div>';
data.users.forEach(function (item) {
var u = item.user || item;
html += '<div class="search-result-item" data-uid="' + escapeHTML(u.id) + '"><div style="width:38px;height:38px;border-radius:50%;overflow:hidden;background:var(--bg);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--text-secondary)">' + avatarHTML(u.avatar) + '</div><div class="search-result-info"><h4>' + searchHL(u.name, q) + '</h4><p>' + escapeHTML(u.bio || (u.username ? '@' + u.username : '')) + '</p></div></div>';
});
html += '</div>';
}
if (data.posts.length) {
html += '<div style="padding:6px 0;border-top:1px solid var(--border)"><div style="padding:8px 12px 6px;font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-light)">Posts</div>';
data.posts.forEach(function (p) {
html += '<div class="search-result-item" data-puid="' + escapeHTML(p.userId) + '"><div style="width:38px;height:38px;border-radius:10px;background:linear-gradient(135deg,#1877f2,#7c3aed);display:flex;align-items:center;justify-content:center;color:#fff;flex-shrink:0;font-size:14px"><i class="fa-solid fa-quote-left"></i></div><div class="search-result-info"><h4>' + searchHL(p.userName, q) + '</h4><p>' + searchHL((p.text || '').substring(0, 60), q) + '</p></div></div>';
});
html += '</div>';
}
ct.innerHTML = html;
ct.querySelectorAll('[data-uid]').forEach(function (e) { e.onclick = function () { dd.classList.add('hidden'); openUserProfile(e.dataset.uid); }; });
ct.querySelectorAll('[data-puid]').forEach(function (e) { e.onclick = function () { dd.classList.add('hidden'); openUserProfile(e.dataset.puid); }; });
} catch (e) {
ct.innerHTML = '<div style="padding:30px;text-align:center;color:var(--danger)">Search failed</div>';
}
}

function openMobileSearch(e) {
if (e) { e.preventDefault(); e.stopPropagation(); }
var o = $('mobileSearchOverlay');
if (!o) return;
o.classList.add('open');
document.body.style.overflow = 'hidden';
setTimeout(function () { var i = $('mobileSearchInput'); if (i) i.focus(); }, 150);
}
function closeMobileSearch() {
var o = $('mobileSearchOverlay');
if (o) o.classList.remove('open');
document.body.style.overflow = '';
var i = $('mobileSearchInput'); if (i) i.value = '';
var c = $('mobileSearchClear'); if (c) c.style.display = 'none';
var r = $('mobileSearchResults');
if (r) r.innerHTML = '<div class="search-empty"><div class="empty-icon"><i class="fa-solid fa-magnifying-glass"></i></div><h4>Search Nexivos</h4><p>Find people, posts, hashtags</p></div>';
}

async function doMobileSearch(q) {
var r = $('mobileSearchResults');
if (!r) return;
r.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text-light)">Searching...</div>';
try {
var data = await api('/api/search?q=' + encodeURIComponent(q) + '&limit=20');
if (!data.users.length && !data.posts.length) {
r.innerHTML = '<div class="search-empty"><div class="empty-icon"><i class="fa-solid fa-magnifying-glass"></i></div><h4>No results</h4></div>';
return;
}
var html = '';
if (data.users.length) {
html += '<div style="padding:6px 0"><div style="padding:8px 12px 6px;font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-light)">People</div>';
data.users.forEach(function (item) {
var u = item.user || item;
html += '<div class="search-result-item" data-muid="' + escapeHTML(u.id) + '" style="padding:12px"><div style="width:46px;height:46px;border-radius:50%;overflow:hidden;background:var(--bg);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--text-secondary)">' + avatarHTML(u.avatar) + '</div><div class="search-result-info"><h4>' + searchHL(u.name, q) + '</h4><p>' + escapeHTML(u.bio || (u.username ? '@' + u.username : '')) + '</p></div></div>';
});
html += '</div>';
}
if (data.posts.length) {
html += '<div style="padding:6px 0;border-top:1px solid var(--border)"><div style="padding:8px 12px 6px;font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-light)">Posts</div>';
data.posts.forEach(function (p) {
html += '<div class="search-result-item" data-mpuid="' + escapeHTML(p.userId) + '" style="padding:12px"><div style="width:46px;height:46px;border-radius:10px;background:linear-gradient(135deg,#1877f2,#7c3aed);display:flex;align-items:center;justify-content:center;color:#fff;flex-shrink:0"><i class="fa-solid fa-quote-left"></i></div><div class="search-result-info"><h4>' + searchHL(p.userName, q) + '</h4><p>' + searchHL((p.text || '').substring(0, 70), q) + '</p></div></div>';
});
html += '</div>';
}
r.innerHTML = html;
r.querySelectorAll('[data-muid]').forEach(function (e) { e.onclick = function () { closeMobileSearch(); openUserProfile(e.dataset.muid); }; });
r.querySelectorAll('[data-mpuid]').forEach(function (e) { e.onclick = function () { closeMobileSearch(); openUserProfile(e.dataset.mpuid); }; });
} catch (e) {
r.innerHTML = '<div class="search-empty"><div class="empty-icon"><i class="fa-solid fa-triangle-exclamation"></i></div><h4>Search failed</h4></div>';
}
}

/* ═══════════ MISC ═══════════ */
function closeAllModals() {
['messengerModal','profileModal','messengerInboxModal','friendsModal','userProfileModal','savedPostsModal','editPostModal','reactionViewerModal','settingsModal','usernameEditModal','forgotModal'].forEach(function (id) {
var el = $(id);
if (el) el.classList.add('hidden');
});
}
function closeAllHeaderDropdowns() {
['userMenuDropdown','notificationsDropdown','messagesDropdown','searchDropdown'].forEach(function (id) {
var el = $(id);
if (el) el.classList.add('hidden');
});
}

async function loadSavedPosts() {
try {
var saved = await api('/api/posts/saved/all');
var list = $('savedPostsList');
list.innerHTML = '';
if (!saved.length) {
list.innerHTML = '<p style="text-align:center;color:var(--text-light);padding:40px 20px">No saved posts</p>';
return;
}
saved.forEach(function (p) {
var d = document.createElement('div');
d.className = 'saved-post-card';
d.innerHTML = '<h4>' + escapeHTML(p.userName) + '</h4><p>' + escapeHTML((p.text || '').substring(0, 150)) + '</p><small style="color:var(--text-light)">' + timeAgo(p.createdAt) + '</small>';
d.onclick = function () { $('savedPostsModal').classList.add('hidden'); openUserProfile(p.userId); };
list.appendChild(d);
});
} catch (e) {}
}

/* ═══════════ EVENT BINDING ═══════════ */
function bindAll() {
var lg = $('logoHome');
if (lg) lg.onclick = function (e) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); closeAllModals(); };

document.querySelectorAll('.auth-tab').forEach(function (tab) {
tab.onclick = function (e) { e.preventDefault(); switchAuthTab(tab.dataset.tab); };
});
document.querySelectorAll('[data-switch-to]').forEach(function (link) {
link.onclick = function (e) { e.preventDefault(); switchAuthTab(link.dataset.switchTo); };
});
document.querySelectorAll('.password-toggle').forEach(function (btn) {
btn.onclick = function (e) {
e.preventDefault();
var input = $(btn.dataset.target);
if (!input) return;
var isPw = input.type === 'password';
input.type = isPw ? 'text' : 'password';
btn.innerHTML = isPw ? '<i class="fa-solid fa-eye-slash"></i>' : '<i class="fa-solid fa-eye"></i>';
};
});

var lf = $('loginForm'); if (lf) lf.onsubmit = doLogin;
var rf = $('registerForm'); if (rf) rf.onsubmit = doRegister;
var l2f = $('login2FAForm'); if (l2f) l2f.onsubmit = doLoginVerify;
var svf = $('signupVerifyForm'); if (svf) svf.onsubmit = doSignupVerify;

var rp = $('regPassword');
if (rp) rp.oninput = function () {
var val = rp.value;
var el = $('passwordStrength');
if (!el) return;
if (!val) { el.classList.remove('active'); return; }
el.classList.add('active');
var sc = 0;
if (val.length >= 6) sc++;
if (val.length >= 10) sc++;
if (/[A-Z]/.test(val) && /[a-z]/.test(val)) sc++;
if (/\d/.test(val)) sc++;
if (/[^A-Za-z0-9]/.test(val)) sc++;
sc = Math.min(sc, 4);
el.dataset.strength = sc;
var lbl = el.querySelector('.strength-label');
if (lbl) lbl.textContent = ['', 'Weak', 'Fair', 'Good', 'Strong'][sc] || 'Password';
};

var rem = localStorage.getItem('nexivos_remember');
var le = $('loginEmail');
if (rem && le && !le.value) { le.value = rem; var rm = $('rememberMe'); if (rm) rm.checked = true; }

var umb = $('userMenuBtn');
if (umb) umb.onclick = function (e) {
e.stopPropagation();
closeAllHeaderDropdowns();
var d = $('userMenuDropdown');
if (d) d.classList.toggle('hidden');
};
var mb = $('messagesBtn');
if (mb) mb.onclick = async function (e) {
e.stopPropagation();
closeAllHeaderDropdowns();
var d = $('messagesDropdown');
if (d) d.classList.toggle('hidden');
if (!d.classList.contains('hidden')) await loadMessagesDropdown();
};
var nb = $('notificationBtn');
if (nb) nb.onclick = function (e) {
e.stopPropagation();
closeAllHeaderDropdowns();
var d = $('notificationsDropdown');
if (d) d.classList.toggle('hidden');
if (!d.classList.contains('hidden')) loadNotifications();
};
var dt = $('darkModeToggle');
if (dt) { dt.onclick = toggleDark; if (isDark) dt.innerHTML = '<i class="fa-solid fa-sun"></i>'; }
var sdt = $('settingsDarkToggle');
if (sdt) { sdt.checked = isDark; sdt.onchange = toggleDark; }

var mvp = $('menuViewProfile');
if (mvp) mvp.onclick = function () { $('userMenuDropdown').classList.add('hidden'); $('profileModal').classList.remove('hidden'); loadMyProfile(); };
var msp = $('menuSavedPosts');
if (msp) msp.onclick = function () { $('userMenuDropdown').classList.add('hidden'); $('savedPostsModal').classList.remove('hidden'); loadSavedPosts(); };
var mst = $('menuSettings');
if (mst) mst.onclick = function () { $('userMenuDropdown').classList.add('hidden'); $('settingsModal').classList.remove('hidden'); };
var mlo = $('menuLogout');
if (mlo) mlo.onclick = function () { $('userMenuDropdown').classList.add('hidden'); doLogout(); };
var mam = $('markAllReadBtn');
if (mam) mam.onclick = async function () {
try { await api('/api/notifications/read', { method: 'POST' }); loadNotifications(); updateNotifBadge(0); } catch (e) {}
};
var vam = $('viewAllMessages');
if (vam) vam.onclick = function () { $('messagesDropdown').classList.add('hidden'); $('messengerInboxModal').classList.remove('hidden'); loadInboxList(); };

var sp = $('sidebarProfile'); if (sp) sp.onclick = function () { $('profileModal').classList.remove('hidden'); loadMyProfile(); };
var sf = $('sidebarFriends'); if (sf) sf.onclick = function () { $('friendsModal').classList.remove('hidden'); loadFriendsModalData(); };
var sm = $('sidebarMessenger'); if (sm) sm.onclick = function () { $('messengerInboxModal').classList.remove('hidden'); loadInboxList(); };
var ss = $('sidebarSaved'); if (ss) ss.onclick = function () { $('savedPostsModal').classList.remove('hidden'); loadSavedPosts(); };

document.querySelectorAll('.bottom-nav-item').forEach(function (item) {
item.onclick = function () {
document.querySelectorAll('.bottom-nav-item').forEach(function (i) { i.classList.remove('active'); });
item.classList.add('active');
var t = item.dataset.target;
if (t === 'home') { window.scrollTo({ top: 0, behavior: 'smooth' }); closeAllModals(); }
else if (t === 'friends') { $('friendsModal').classList.remove('hidden'); loadFriendsModalData(); }
else if (t === 'create') { var pt = $('postText'); if (pt) pt.focus(); window.scrollTo({ top: 200, behavior: 'smooth' }); }
else if (t === 'messenger') { $('messengerInboxModal').classList.remove('hidden'); loadInboxList(); }
else if (t === 'profile') { $('profileModal').classList.remove('hidden'); loadMyProfile(); }
};
});

document.querySelectorAll('.feed-tab').forEach(function (tab) {
tab.onclick = function () {
document.querySelectorAll('.feed-tab').forEach(function (t) { t.classList.remove('active'); });
tab.classList.add('active');
currentFeedFilter = tab.dataset.filter;
lastPostCount = 0;
loadFeed();
};
});

document.querySelectorAll('.ftab').forEach(function (tab) {
tab.onclick = function () {
document.querySelectorAll('.ftab').forEach(function (t) { t.classList.remove('active'); });
tab.classList.add('active');
document.querySelectorAll('.friends-list-section').forEach(function (s) { s.classList.add('hidden'); });
var map = { 'my-friends': 'myFriendsList', 'requests': 'mobileFriendRequestsList', 'sent': 'mobileSentRequestsList', 'suggestions': 'mobileSuggestionsList' };
var el = $(map[tab.dataset.ftab]); if (el) el.classList.remove('hidden');
};
});

document.querySelectorAll('.profile-tab').forEach(function (tab) {
tab.onclick = function () {
document.querySelectorAll('.profile-tab').forEach(function (t) { t.classList.remove('active'); });
tab.classList.add('active');
var isPosts = tab.dataset.ptab === 'posts';
$('viewProfilePosts').classList.toggle('hidden', !isPosts);
$('viewProfilePhotos').classList.toggle('hidden', isPosts);
};
});

/* Close buttons */
[
['closeFriendsModal', 'friendsModal'],
['closeInbox', 'messengerInboxModal'],
['closeUserProfile', 'userProfileModal'],
['closeSaved', 'savedPostsModal'],
['closeEditPost', 'editPostModal'],
['closeMessenger', 'messengerModal'],
['closeProfile', 'profileModal'],
['closeStory', 'storyModal'],
['closeViewStory', 'viewStoryModal'],
['closeReactionViewer', 'reactionViewerModal'],
['closeSettings', 'settingsModal'],
['closeUsernameModal', 'usernameEditModal'],
['closeForgot', 'forgotModal']
].forEach(function (pair) {
var b = $(pair[0]);
if (b) b.onclick = function () {
$(pair[1]).classList.add('hidden');
if (pair[1] === 'messengerModal') {
currentChatFriendId = null;
if (chatPollInterval) clearInterval(chatPollInterval);
}
if (pair[1] === 'viewStoryModal') closeStoryViewer();
};
});

['friendsModal','messengerInboxModal','userProfileModal','savedPostsModal','editPostModal','profileModal','storyModal','viewStoryModal','reactionViewerModal','settingsModal','usernameEditModal','forgotModal'].forEach(function (id) {
var el = $(id);
if (el) el.onclick = function (e) {
if (e.target === el) {
el.classList.add('hidden');
if (id === 'viewStoryModal') closeStoryViewer();
}
};
});

var cpb = $('createPostBtn');
if (cpb) cpb.onclick = async function () {
var text = $('postText').value.trim();
var file = $('postMedia').files[0];
if (!text && !file) { showToast('Write something', 'error'); return; }
var btn = cpb;
btn.disabled = true;
btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Posting...';
try {
var fd = new FormData();
fd.append('text', text);
if (file) fd.append('media', file);
await api('/api/posts', { method: 'POST', body: fd });
$('postText').value = '';
$('postMedia').value = '';
$('mediaPreviewName').textContent = '';
lastPostCount = 0;
loadFeed();
showToast('Posted!');
} catch (e) { showToast(e.message, 'error'); }
finally { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Post'; }
};
var pm = $('postMedia');
if (pm) pm.onchange = function () { $('mediaPreviewName').textContent = pm.files[0] ? pm.files[0].name : ''; };

var sep = $('saveEditPostBtn');
if (sep) sep.onclick = async function () {
if (!editingPostId) return;
var t = $('editPostText').value.trim();
try {
await api('/api/posts/' + editingPostId, { method: 'PUT', body: JSON.stringify({ text: t }) });
$('editPostModal').classList.add('hidden');
editingPostId = null;
lastPostCount = 0;
loadFeed();
showToast('Updated');
} catch (e) { showToast(e.message, 'error'); }
};

var pf = $('profileForm');
if (pf) pf.onsubmit = async function (e) {
e.preventDefault();
var name = $('profileName').value.trim();
var bio = $('profileBio').value.trim();
if (!name) { showToast('Name required', 'error'); return; }
var btn = $('saveProfileBtn');
var orig = btn.innerHTML;
btn.disabled = true;
btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
try {
var fd = new FormData();
fd.append('name', name); fd.append('bio', bio);
var occ = $('profileOccupation'); if (occ) fd.append('occupation', occ.value);
var edu = $('profileEducation'); if (edu) fd.append('education', edu.value);
var loc = $('profileLocation'); if (loc) fd.append('location', loc.value);
var ht = $('profileHometown'); if (ht) fd.append('hometown', ht.value);
var rel = $('profileRelationship'); if (rel) fd.append('relationship', rel.value);
var hob = $('profileHobbies'); if (hob) fd.append('hobbies', hob.value);
var web = $('profileWebsite'); if (web) fd.append('website', web.value);
var u = await api('/api/me', { method: 'PUT', body: fd });
window.currentUser = Object.assign({}, window.currentUser, u);
localStorage.setItem('nexivos_user', JSON.stringify(window.currentUser));
loadMyProfile();
showToast('Profile updated!');
setTimeout(function () { $('profileModal').classList.add('hidden'); }, 400);
} catch (e) { showToast(e.message, 'error'); }
finally { btn.disabled = false; btn.innerHTML = orig; }
};
['profileName','profileBio','profileHobbies'].forEach(function (id) {
var el = $(id); if (el) el.oninput = updateProfileCounters;
});
var cp = $('cancelProfileEdit');
if (cp) cp.onclick = function () { $('profileModal').classList.add('hidden'); };

var paf = $('profileAvatarFile');
if (paf) paf.onchange = async function () {
var file = paf.files[0]; if (!file) return;
var fd = new FormData(); fd.append('avatar', file);
try {
var u = await api('/api/me', { method: 'PUT', body: fd });
window.currentUser = Object.assign({}, window.currentUser, u);
localStorage.setItem('nexivos_user', JSON.stringify(window.currentUser));
loadMyProfile();
showToast('Avatar updated');
} catch (e) { showToast(e.message, 'error'); }
};
var pcf = $('profileCoverFile');
if (pcf) pcf.onchange = async function () {
var file = pcf.files[0]; if (!file) return;
var fd = new FormData(); fd.append('cover', file);
try {
var r = await api('/api/me/cover', { method: 'PUT', body: fd });
window.currentUser.coverImage = r.coverImage;
localStorage.setItem('nexivos_user', JSON.stringify(window.currentUser));
$('profileCover').style.backgroundImage = 'url(' + r.coverImage + ')';
showToast('Cover updated');
} catch (e) { showToast(e.message, 'error'); }
};

var cub = $('copyUsernameBtn');
if (cub) cub.onclick = function () {
var u = $('profileUsername');
if (!u) return;
var txt = u.textContent.replace(/^@/, '');
if (navigator.clipboard) navigator.clipboard.writeText('@' + txt);
showToast('Copied @' + txt);
};
var eub = $('editUsernameBtn');
if (eub) eub.onclick = function () {
var u = $('profileUsername');
var cur = u ? u.textContent.replace(/^@/, '') : '';
$('newUsernameInput').value = cur === 'username' ? '' : cur;
$('usernameStatus').textContent = '';
$('usernameStatus').className = 'username-status';
$('saveUsernameBtn').disabled = true;
$('usernameEditModal').classList.remove('hidden');
};
var nui = $('newUsernameInput');
if (nui) nui.oninput = function () {
var val = nui.value.toLowerCase().replace(/[^a-z0-9_]/g, '');
nui.value = val;
var st = $('usernameStatus'), sb = $('saveUsernameBtn');
clearTimeout(usernameDebounce);
sb.disabled = true;
if (!val) { st.textContent = ''; st.className = 'username-status'; return; }
if (val.length < 3) { st.className = 'username-status invalid'; st.textContent = 'Min 3 chars'; return; }
st.className = 'username-status checking'; st.textContent = 'Checking...';
usernameDebounce = setTimeout(async function () {
try {
var d = await api('/api/username/check/' + encodeURIComponent(val));
if (d.available) { st.className = 'username-status available'; st.textContent = '@' + val + ' is available'; sb.disabled = false; }
else { st.className = 'username-status taken'; st.textContent = d.error || 'Taken'; }
} catch (e) { st.className = 'username-status invalid'; st.textContent = 'Check failed'; }
}, 400);
};
var sub = $('saveUsernameBtn');
if (sub) sub.onclick = async function () {
var val = $('newUsernameInput').value.toLowerCase().trim();
if (!/^[a-z0-9_]{3,20}$/.test(val)) return;
sub.disabled = true;
try {
var r = await api('/api/me/username', { method: 'PUT', body: JSON.stringify({ username: val }) });
window.currentUser.username = r.username;
localStorage.setItem('nexivos_user', JSON.stringify(window.currentUser));
$('profileUsername').textContent = '@' + r.username;
$('usernameEditModal').classList.add('hidden');
showToast('Username updated');
} catch (e) { showToast(e.message, 'error'); sub.disabled = false; }
};

var csb = $('createStoryBtn');
if (csb) csb.onclick = function () { $('storyModal').classList.remove('hidden'); };
var sm2 = $('storyMedia');
if (sm2) sm2.onchange = function () { $('storyPreviewName').textContent = sm2.files[0] ? sm2.files[0].name : ''; };
var usb = $('uploadStoryBtn');
if (usb) usb.onclick = async function () {
var file = $('storyMedia').files[0];
if (!file) { showToast('Select a file', 'error'); return; }
var fd = new FormData(); fd.append('media', file);
usb.disabled = true;
try {
await api('/api/stories', { method: 'POST', body: fd });
$('storyModal').classList.add('hidden');
$('storyMedia').value = '';
$('storyPreviewName').textContent = '';
loadStories();
showToast('Story uploaded');
} catch (e) { showToast(e.message, 'error'); }
finally { usb.disabled = false; }
};

var scb = $('sendChatBtn'); if (scb) scb.onclick = sendMessage;
var ci = $('chatInput');
if (ci) ci.onkeypress = function (e) { if (e.key === 'Enter') sendMessage(); };

document.querySelectorAll('#reactionPicker button').forEach(function (btn) {
btn.onclick = function () {
if (!currentReactionPostId) return;
var pe = document.querySelector('.post-card[data-id="' + currentReactionPostId + '"]');
if (pe) submitReaction(currentReactionPostId, btn.dataset.reaction, pe);
};
});

document.querySelectorAll('#emojiPicker span').forEach(function (span) {
span.onclick = function () {
if (activeEmojiInput) { activeEmojiInput.value += span.dataset.emoji; activeEmojiInput.focus(); }
$('emojiPicker').classList.add('hidden');
};
});

var si = $('searchInput'), sc = $('searchClear');
if (si) {
si.oninput = function () {
var q = si.value.trim();
if (sc) sc.classList.toggle('hidden', !q);
clearTimeout(searchDebounce);
if (!q) { $('searchDropdown').classList.add('hidden'); return; }
searchDebounce = setTimeout(function () { performSearch(q); }, 280);
};
si.onfocus = function () { if (si.value.trim()) performSearch(si.value.trim()); };
si.onkeydown = function (e) { if (e.key === 'Escape') { $('searchDropdown').classList.add('hidden'); si.blur(); } };
}
if (sc) sc.onclick = function () { si.value = ''; sc.classList.add('hidden'); $('searchDropdown').classList.add('hidden'); si.focus(); };

var msb = $('mobileSearchBtn'); if (msb) msb.onclick = openMobileSearch;
var msb2 = $('mobileSearchBack'); if (msb2) msb2.onclick = closeMobileSearch;
var msc = $('mobileSearchClear'), msi = $('mobileSearchInput');
if (msi) msi.oninput = function () {
var q = msi.value.trim();
if (msc) msc.style.display = q ? 'flex' : 'none';
clearTimeout(searchDebounce);
if (!q) { closeMobileSearch(); openMobileSearch(); return; }
searchDebounce = setTimeout(function () { doMobileSearch(q); }, 280);
};
if (msc) msc.onclick = function () { msi.value = ''; msc.style.display = 'none'; closeMobileSearch(); openMobileSearch(); };

/* Forgot Password */
var fp = $('forgotPasswordBtn');
if (fp) fp.onclick = function (e) { e.preventDefault(); openForgotModal(); };
var srcb = $('sendResetCodeBtn');
if (srcb) srcb.onclick = function (e) { e.preventDefault(); sendResetCode(); };
var vcb = $('verifyCodeBtn');
if (vcb) vcb.onclick = function (e) { e.preventDefault(); verifyResetCode(); };
var rpb = $('resetPasswordBtn');
if (rpb) rpb.onclick = function (e) { e.preventDefault(); submitResetPassword(); };
var b1 = $('backToStep1');
if (b1) b1.onclick = function () { showForgotStep(1); };
var b2 = $('backToLoginBtn');
if (b2) b2.onclick = function () { closeAllModals(); switchAuthTab('login'); };
var fc = $('forgotCode');
if (fc) fc.oninput = function () { fc.value = fc.value.replace(/\D/g, '').slice(0, 6); };

var l2code = $('login2FACode');
if (l2code) l2code.oninput = function () { l2code.value = l2code.value.replace(/\D/g, '').slice(0, 6); };
var scode = $('signupCode');
if (scode) scode.oninput = function () { scode.value = scode.value.replace(/\D/g, '').slice(0, 6); };

var l2resend = $('login2FAResendBtn');
if (l2resend) l2resend.onclick = async function () {
if (!temp2FA) return;
l2resend.disabled = true; var orig = l2resend.textContent; l2resend.textContent = 'Sending...';
try {
await api('/api/login/resend', { method: 'POST', body: JSON.stringify({ tempToken: temp2FA.token }) });
showToast('New code sent');
} catch (e) { showToast(e.message, 'error'); }
finally { l2resend.disabled = false; l2resend.textContent = orig; }
};
var l2back = $('login2FABackBtn');
if (l2back) l2back.onclick = function () {
temp2FA = null;
var tabs = document.querySelector('.auth-tabs'); if (tabs) tabs.style.display = '';
switchAuthTab('login');
};
var sresend = $('signupResendBtn');
if (sresend) sresend.onclick = async function () {
if (!pendingSignup) return;
sresend.disabled = true; var orig = sresend.textContent; sresend.textContent = 'Sending...';
try {
await api('/api/register/resend', { method: 'POST', body: JSON.stringify({ email: pendingSignup.email }) });
showToast('New code sent');
} catch (e) { showToast(e.message, 'error'); }
finally { sresend.disabled = false; sresend.textContent = orig; }
};
var sback = $('signupBackBtn');
if (sback) sback.onclick = function () {
pendingSignup = null;
var tabs = document.querySelector('.auth-tabs'); if (tabs) tabs.style.display = '';
switchAuthTab('register');
};

document.addEventListener('click', function (e) {
if (!e.target.closest('.header-action-wrap') && !e.target.closest('.search-wrap')) closeAllHeaderDropdowns();
if (!e.target.closest('.post-menu-btn') && !e.target.closest('.post-menu-dropdown')) {
document.querySelectorAll('.post-menu-dropdown').forEach(function (m) { m.classList.add('hidden'); });
}
if (!e.target.closest('#emojiPicker') && !e.target.closest('.emoji-btn')) $('emojiPicker').classList.add('hidden');
if (!e.target.closest('.reaction-picker') && !e.target.closest('.like-btn')) $('reactionPicker').classList.add('hidden');
});
document.addEventListener('keydown', function (e) {
if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); if (si) si.focus(); }
if (e.key === 'Escape') closeAllHeaderDropdowns();
});

document.addEventListener('keydown', function (e) {
var modal = $('viewStoryModal');
if (!modal || modal.classList.contains('hidden')) return;
if (e.key === 'ArrowRight') { e.preventDefault(); nextStory(); }
if (e.key === 'ArrowLeft') { e.preventDefault(); prevStory(); }
if (e.key === 'Escape') { e.preventDefault(); closeStoryViewer(); }
});
}

/* ═══════════ INIT ═══════════ */
function init() {
bindAll();
if (window.token && window.currentUser) showApp();
else showAuth();
console.log('[Nexivos] v14 initialized');
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

window.addEventListener('storage', function (e) {
if (e.key === 'nexivos_token' || e.key === 'nexivos_user') {
window.token = localStorage.getItem('nexivos_token') || '';
try { window.currentUser = JSON.parse(localStorage.getItem('nexivos_user') || 'null'); } catch (err) {}
}
});
console.log('[Nexivos] v14 loaded');
})();

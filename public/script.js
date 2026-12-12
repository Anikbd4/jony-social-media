(function(){
'use strict';
let token = localStorage.getItem('qevon_token') || '';
let currentUser = null;
try { currentUser = JSON.parse(localStorage.getItem('qevon_user') || 'null'); } catch(e) {}
let currentChatFriendId = null, chatPollInterval = null;
let currentFeedFilter = 'all', selectedBgColor = '';

function $(id){ return document.getElementById(id); }
function esc(s){ return String(s||'').replace(/[&<>"']/g, function(m){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]; }); }

function avatarHTML(url) {
if(url && url.trim()) return '<img src="'+url+'" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">';
return '<i class="fa-solid fa-user" style="color:var(--text-secondary);"></i>';
}

function showToast(msg, type='success') {
const c = $('toastContainer'); if(!c) return;
c.innerHTML = ''; // ক্লিয়ার আগেরগুলো
const t = document.createElement('div'); t.className = 'toast';
t.innerHTML = (type==='error'?'<i class="fa-solid fa-circle-exclamation" style="color:var(--danger)"></i>':'<i class="fa-solid fa-circle-check" style="color:var(--primary)"></i>') + ' ' + esc(msg);
c.appendChild(t); setTimeout(()=>t.remove(), 3000);
}

function api(path, opt={}) {
const headers = Object.assign({}, opt.headers||{});
if(token) headers['Authorization'] = 'Bearer ' + token;
if(!(opt.body instanceof FormData)) headers['Content-Type'] = 'application/json';
return fetch(path, Object.assign({}, opt, {headers})).then(res => res.json().then(data => {
if(!res.ok) throw new Error(data.error || 'Error');
return data;
}));
}

function timeAgo(d) {
const s = (Date.now() - new Date(d).getTime())/1000;
if(s<60) return 'Just now'; if(s<3600) return Math.floor(s/60)+'m ago';
if(s<86400) return Math.floor(s/3600)+'h ago'; return new Date(d).toLocaleDateString();
}

// ═══════════ INIT & AUTH ═══════════
function init() {
if(token && currentUser) {
$('authScreen').classList.add('hidden');
$('appScreen').classList.remove('hidden');
loadAppData();
} else {
$('authScreen').classList.remove('hidden');
$('appScreen').classList.add('hidden');
}

// Auth Tabs
document.querySelectorAll('.auth-tab').forEach(tab => {
tab.onclick = () => {
document.querySelectorAll('.auth-tab').forEach(t=>t.classList.remove('active'));
tab.classList.add('active');
document.querySelectorAll('.auth-form').forEach(f=>f.classList.remove('active-form'));
if(tab.dataset.tab === 'login') $('loginForm').classList.add('active-form');
else $('registerForm').classList.add('active-form');
};
});

$('loginForm').onsubmit = async (e) => {
e.preventDefault();
try {
const res = await api('/api/login', {method:'POST', body:JSON.stringify({email:$('loginEmail').value, password:$('loginPassword').value})});
if(res.twoFactor) {
prompt2FA(res);
}
} catch(err) { showToast(err.message, 'error'); }
};

$('registerForm').onsubmit = async (e) => {
e.preventDefault();
if(!$('agreeTerms').checked) return showToast('Agree to terms', 'error');
try {
const res = await api('/api/register', {method:'POST', body:JSON.stringify({name:$('regName').value, email:$('regEmail').value, password:$('regPassword').value})});
if(res.pending) {
$('signupVerifyEmail').textContent = res.email;
document.querySelectorAll('.auth-form').forEach(f=>f.classList.remove('active-form'));
$('signupVerifyForm').classList.add('active-form');
$('signupVerifyForm').onsubmit = async (ev) => {
ev.preventDefault();
try {
const r = await api('/api/register/verify', {method:'POST', body:JSON.stringify({email:res.email, code:$('signupCode').value})});
saveAuth(r);
} catch(err) { showToast(err.message, 'error'); }
};
}
} catch(err) { showToast(err.message, 'error'); }
};

$('menuLogout').onclick = () => { localStorage.clear(); window.location.reload(); };

// Dropdowns
$('userMenuBtn').onclick = (e) => { e.stopPropagation(); $('userMenuDropdown').classList.toggle('hidden'); };
document.addEventListener('click', () => $('userMenuDropdown').classList.add('hidden'));

if($('settingsSoundToggle')) {
$('settingsSoundToggle').checked = localStorage.getItem('nx_sfx') !== '0';
$('settingsSoundToggle').onchange = (e) => localStorage.setItem('nx_sfx', e.target.checked ? '1' : '0');
}

setupComposer();
setupProfile();
setupChat();
}

function saveAuth(data) {
localStorage.setItem('qevon_token', data.token);
localStorage.setItem('qevon_user', JSON.stringify(data.user));
window.location.reload();
}

function prompt2FA(res) {
document.querySelectorAll('.auth-form').forEach(f=>f.classList.remove('active-form'));
$('login2FAForm').classList.add('active-form');
$('login2FAEmail').textContent = res.email;
$('login2FAForm').onsubmit = async (e) => {
e.preventDefault();
try {
const r = await api('/api/login/verify', {method:'POST', body:JSON.stringify({tempToken:res.tempToken, code:$('login2FACode').value})});
saveAuth(r);
} catch(err) { showToast(err.message, 'error'); }
};
}

// ═══════════ APP DATA LOADING ═══════════
function loadAppData() {
loadProfile();
loadFeed();
loadStories();
}

function loadProfile() {
api('/api/me').then(u => {
currentUser = u; localStorage.setItem('qevon_user', JSON.stringify(u));
if($('headerAvatar')) $('headerAvatar').innerHTML = avatarHTML(u.avatar);
if($('userMenuAvatar')) $('userMenuAvatar').innerHTML = avatarHTML(u.avatar);
if($('userMenuName')) $('userMenuName').textContent = u.name;
if($('myAvatarSmall')) $('myAvatarSmall').innerHTML = avatarHTML(u.avatar);
if($('createPostName')) $('createPostName').textContent = u.name.split(' ')[0];
if($('sidebarAvatar')) $('sidebarAvatar').innerHTML = avatarHTML(u.avatar);
if($('sidebarName')) $('sidebarName').textContent = u.name;

// Profile Modal Edit Data
if($('profileDisplayName')) $('profileDisplayName').textContent = u.name;
if($('profileUsername')) $('profileUsername').textContent = '@' + u.username;
if($('profileAvatar')) $('profileAvatar').innerHTML = avatarHTML(u.avatar);
if($('profileCover')) $('profileCover').style.backgroundImage = u.coverImage ? `url(${u.coverImage})` : '';

if($('profileName')) $('profileName').value = u.name;
if($('profileBio')) $('profileBio').value = u.bio;
if($('profileOccupation')) $('profileOccupation').value = u.occupation;
if($('profileEducation')) $('profileEducation').value = u.education;
if($('profileLocation')) $('profileLocation').value = u.location;

if($('aboutBio')) $('aboutBio').textContent = u.bio || '-';
if($('aboutOccupation')) $('aboutOccupation').textContent = u.occupation || '-';
if($('aboutEducation')) $('aboutEducation').textContent = u.education || '-';
if($('aboutLocation')) $('aboutLocation').textContent = u.location || '-';

// Bottom nav avatar
let navProf = document.querySelector('.bottom-nav-item[data-target="profile"]');
if(navProf) navProf.innerHTML = `<div style="width:24px;height:24px;border-radius:50%;overflow:hidden;">${avatarHTML(u.avatar)}</div><span>Profile</span>`;
});
}

function loadFeed(filter = 'all') {
api('/api/posts?filter=' + filter).then(posts => {
const feed = $('feed'); feed.innerHTML = '';
if(!posts.length) {
feed.innerHTML = '<div style="text-align:center; padding:40px; color:var(--text-light);">No posts yet</div>';
return;
}
posts.forEach(p => renderPost(p, feed));
});
}

function renderPost(p, container) {
const div = document.createElement('div'); div.className = 'post-card'; div.dataset.id = p.id;
const totalRx = Object.keys(p.reactions || {}).length;
const myRx = p.reactions && currentUser ? p.reactions[currentUser.id] : null;
const rxIcons = {like:'👍',love:'❤️',care:'🥰',haha:'😂',wow:'😮',sad:'😢',angry:'😡'};

let mediaHTML = '';
if(p.media) {
if(p.mediaType === 'video') mediaHTML = `<div class="post-media"><video src="${p.media}" controls muted loop playsinline></video></div>`;
else mediaHTML = `<div class="post-media"><img src="${p.media}" loading="lazy"></div>`;
}
let textHTML = p.text ? (p.bgColor ? `<div style="background:${p.bgColor};padding:20px;border-radius:12px;color:#fff;text-align:center;font-size:20px;font-weight:700;margin-bottom:12px;">${esc(p.text)}</div>` : `<div class="post-text">${esc(p.text)}</div>`) : '';

div.innerHTML = `
<div class="post-header">
<div class="avatar">${avatarHTML(p.userAvatar)}</div>
<div class="post-user-info"><h4>${esc(p.userName)}</h4><span>${timeAgo(p.createdAt)}</span></div>
</div>
${textHTML}${mediaHTML}
<div class="post-stats" style="display:flex; justify-content:space-between; font-size:12px; color:var(--text-secondary); margin-top:8px;">
<span>${totalRx > 0 ? totalRx + ' reactions' : ''}</span>
<span>${(p.comments||[]).length} comments</span>
</div>
<div class="post-actions">
<button class="action-btn like-btn ${myRx?'liked':''}" data-reaction="${myRx||''}">
${myRx ? rxIcons[myRx] : '<i class="fa-solid fa-thumbs-up"></i> Like'}
</button>
<button class="action-btn comment-btn"><i class="fa-solid fa-comment"></i> Comment</button>
<button class="action-btn share-btn"><i class="fa-solid fa-share"></i> Share</button>
</div>
`;

// Like Button Logic (Click & Long Press)
const lb = div.querySelector('.like-btn');
let pressTimer = null, isLong = false;

const startPress = (e) => { isLong = false; pressTimer = setTimeout(() => { isLong = true; showReactionPicker(lb, p.id); }, 350); };
const endPress = (e) => {
clearTimeout(pressTimer);
if(!isLong) {
const type = lb.dataset.reaction || 'like';
api(`/api/posts/${p.id}/react`, {method:'POST', body:JSON.stringify({type})}).then(res => {
if(res.myReaction) { lb.classList.add('liked'); lb.innerHTML = rxIcons[res.myReaction]; lb.dataset.reaction = res.myReaction; }
else { lb.classList.remove('liked'); lb.innerHTML = '<i class="fa-solid fa-thumbs-up"></i> Like'; lb.dataset.reaction = ''; }
div.querySelector('.post-stats span').textContent = Object.keys(res.reactions).length > 0 ? Object.keys(res.reactions).length + ' reactions' : '';
});
}
};

lb.addEventListener('touchstart', startPress, {passive:true});
lb.addEventListener('touchend', endPress);
lb.addEventListener('mousedown', startPress);
lb.addEventListener('mouseup', endPress);
lb.addEventListener('mouseleave', () => clearTimeout(pressTimer));

lb.onclick = (e) => { if(isLong) e.preventDefault(); };

container.appendChild(div);
}

let currentPostIdForReaction = null;
function showReactionPicker(btn, postId) {
currentPostIdForReaction = postId;
const picker = $('reactionPicker');
const rect = btn.getBoundingClientRect();
picker.style.left = (rect.left + rect.width/2) + 'px';
picker.style.top = (rect.top - 60) + 'px';
picker.classList.remove('hidden');
}

document.addEventListener('pointerdown', (e) => {
const pBtn = e.target.closest('#reactionPicker button');
if(pBtn) {
e.preventDefault(); e.stopPropagation();
const type = pBtn.dataset.reaction;
$('reactionPicker').classList.add('hidden');
if(currentPostIdForReaction) {
const btn = document.querySelector(`.post-card[data-id="${currentPostIdForReaction}"] .like-btn`);
if(btn) {
btn.dataset.reaction = type;
api(`/api/posts/${currentPostIdForReaction}/react`, {method:'POST', body:JSON.stringify({type})}).then(res => {
const rxIcons = {like:'👍',love:'❤️',care:'🥰',haha:'😂',wow:'😮',sad:'😢',angry:'😡'};
if(res.myReaction) { btn.classList.add('liked'); btn.innerHTML = rxIcons[res.myReaction]; }
const card = btn.closest('.post-card');
if(card) card.querySelector('.post-stats span').textContent = Object.keys(res.reactions).length + ' reactions';
});
}
}
}
});

// ═══════════ COMPOSER (Emoji, Color, Image) ═══════════
function setupComposer() {
const trigger = $('createPostTrigger');
const card = document.querySelector('.create-post-card');
if(trigger) trigger.onclick = () => { card.classList.add('editing'); $('postText').focus(); };
if($('cpCancelBtn')) $('cpCancelBtn').onclick = () => { card.classList.remove('editing'); $('postText').value = ''; };

// Color Picker
const colors = ['#ffffff', '#facc15', '#ef4444', '#3b82f6', '#22c55e', '#a855f7', '#f97316', '#111827'];
const cPicker = $('nxColorPicker');
if(cPicker) cPicker.innerHTML = colors.map(c => `<div class="nx-color-swatch" data-color="${c}" style="background:${c}; width:36px; height:36px; border-radius:50%; cursor:pointer; border:2px solid transparent;"></div>`).join('');

if($('cpColorBtn')) $('cpColorBtn').onclick = (e) => { e.preventDefault(); $('nxEmojiPicker').style.display='none'; cPicker.style.display = cPicker.style.display === 'grid' ? 'none' : 'grid'; };

cPicker.addEventListener('click', (e) => {
const sw = e.target.closest('.nx-color-swatch'); if(!sw) return;
const c = sw.dataset.color;
const ta = $('postText');
if(c === '#ffffff') { ta.style.background = 'transparent'; ta.style.color = 'var(--text)'; }
else { ta.style.background = c; ta.style.color = '#fff'; }
cPicker.style.display = 'none';
});

// Emoji Picker
const emojis = ['😀','😃','😄','😁','😆','😅','😂','🤣','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😝','😜','🤪','🤨','🧐','🤓','😎','🤩','🥳','😏','😒','😞','😔','😟','😕','🙁','☹️','😣','😖','😫','😩','🥺','😢','😭','😤','😠','😡','🤬','🤯','😳','🥵','🥶','😱','😨','😰','😥','😓','🤗','🤔','🤭','🤫','🤥','😶','😐','😑','😬','🙄','😯','😦','😧','😮','😲','🥱','😴','🤤','😪','😵','🤐','🥴','🤢','🤮','🤧','😷','🤒','🤕','🤑','🤠','😈','👿','👹','👺','🤡','💩','👻','💀','👽','👾','🤖','🎃','😺','😸','😹','😻','😼','😽','🙀','😿','😾'];
const ePicker = $('nxEmojiPicker');
if(ePicker) ePicker.innerHTML = emojis.map(e => `<span style="font-size:24px; cursor:pointer; text-align:center;">${e}</span>`).join('');

if($('cpFeelingBtn')) $('cpFeelingBtn').onclick = (e) => { e.preventDefault(); cPicker.style.display='none'; ePicker.style.display = ePicker.style.display === 'grid' ? 'none' : 'grid'; };

ePicker.addEventListener('click', (e) => {
if(e.target.tagName === 'SPAN') { $('postText').value += e.target.textContent; $('postText').focus(); }
});

// Media Preview & Submit
const fileInput = $('postMedia');
if($('cpPhotoBtn')) $('cpPhotoBtn').onclick = () => fileInput.click();
if($('cpMediaBtn')) $('cpMediaBtn').onclick = () => fileInput.click();

fileInput.onchange = (e) => {
const f = e.target.files[0]; if(!f) return;
const url = URL.createObjectURL(f);
$('nxMediaPreview').style.display = 'block';
$('mediaPreviewContent').innerHTML = f.type.startsWith('video') ? `<video src="${url}" controls style="width:100%; max-height:200px; object-fit:contain; background:#000;"></video>` : `<img src="${url}" style="width:100%; max-height:200px; object-fit:contain; background:#000;">`;
card.classList.add('editing');
};
if($('removeMediaBtn')) $('removeMediaBtn').onclick = () => { fileInput.value = ''; $('nxMediaPreview').style.display = 'none'; };

if($('createPostBtn')) $('createPostBtn').onclick = () => {
const text = $('postText').value.trim();
const f = fileInput.files[0];
if(!text && !f) return showToast('Write something', 'error');
const fd = new FormData();
fd.append('text', text);
if(f) fd.append('media', f);
const taBg = $('postText').style.background;
if(taBg && taBg !== 'transparent') fd.append('bgColor', taBg);

api('/api/posts', {method:'POST', body:fd}).then(() => {
card.classList.remove('editing'); $('postText').value = ''; $('postText').style.background = 'transparent';
$('postText').style.color = 'var(--text)'; fileInput.value = ''; $('nxMediaPreview').style.display = 'none';
loadFeed(); showToast('Posted!');
});
};

// Feed Tabs
document.querySelectorAll('.feed-tab').forEach(tab => {
tab.onclick = () => {
document.querySelectorAll('.feed-tab').forEach(t => t.classList.remove('active'));
tab.classList.add('active');
if(tab.id === 'nxReelsTab') {
$('feed').innerHTML = '<div style="text-align:center; padding:40px;"><button id="uploadReelTrigger" class="btn-primary" style="margin:0 auto;"><i class="fa-solid fa-video"></i> Upload First Reel</button></div>';
$('uploadReelTrigger').onclick = () => $('reelUploadModal').classList.remove('hidden');
return;
}
loadFeed(tab.dataset.filter);
};
});
}

// ═══════════ PROFILE & FRIENDS ═══════════
function setupProfile() {
$('menuViewProfile').onclick = () => { $('profileModal').classList.remove('hidden'); $('userMenuDropdown').classList.add('hidden'); };
$('closeProfile').onclick = () => $('profileModal').classList.add('hidden');
$('sidebarProfile').onclick = () => $('profileModal').classList.remove('hidden');

// Edit Mode Toggle
$('btnToggleEdit').onclick = () => {
$('profileViewMode').style.display = 'none';
$('profileEditMode').style.display = 'block';
};
$('btnCancelEdit').onclick = () => {
$('profileViewMode').style.display = 'block';
$('profileEditMode').style.display = 'none';
};

$('profileForm').onsubmit = (e) => {
e.preventDefault();
const fd = new FormData();
fd.append('name', $('profileName').value);
fd.append('bio', $('profileBio').value);
fd.append('occupation', $('profileOccupation').value);
fd.append('education', $('profileEducation').value);
fd.append('location', $('profileLocation').value);
api('/api/me', {method:'PUT', body:fd}).then(() => {
showToast('Profile updated!');
loadProfile();
$('profileViewMode').style.display = 'block';
$('profileEditMode').style.display = 'none';
});
};

// Profile Tabs
document.querySelectorAll('.fb-tab-item').forEach(tab => {
tab.onclick = () => {
document.querySelectorAll('.fb-tab-item').forEach(t => { t.classList.remove('active'); t.style.borderBottomColor = 'transparent'; t.style.color = 'var(--text-secondary)'; });
tab.classList.add('active'); tab.style.borderBottomColor = 'var(--primary)'; tab.style.color = 'var(--primary)';
document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('hidden'));
$('tab-content-' + tab.dataset.tab).classList.remove('hidden');
};
});

// Uploads
$('changeCoverBtn').onclick = () => $('profileCoverFile').click();
$('profileCoverFile').onchange = (e) => {
const f = e.target.files[0]; if(!f) return;
const fd = new FormData(); fd.append('cover', f);
api('/api/me/cover', {method:'PUT', body:fd}).then(res => { $('profileCover').style.backgroundImage = `url(${res.coverImage})`; showToast('Cover updated'); });
};

$('changeAvatarBtn').onclick = () => $('profileAvatarFile').click();
$('profileAvatarFile').onchange = (e) => {
const f = e.target.files[0]; if(!f) return;
const fd = new FormData(); fd.append('avatar', f);
api('/api/me', {method:'PUT', body:fd}).then(() => { showToast('Avatar updated'); loadProfile(); });
};

// 3-Dot Menu
$('btnMoreProfile').onclick = (e) => {
e.stopPropagation();
let m = $('nxMoreMenu');
if(m) { m.remove(); return; }
m = document.createElement('div');
m.id = 'nxMoreMenu';
m.style.cssText = 'position:absolute; top:60px; right:16px; background:var(--card-solid); border-radius:12px; box-shadow:0 10px 20px rgba(0,0,0,0.1); padding:6px; z-index:1000; border:1px solid var(--border); width:160px;';
m.innerHTML = '<button onclick="document.getElementById(\'settingsModal\').classList.remove(\'hidden\'); this.parentElement.remove();" style="width:100%; padding:10px; text-align:left; font-size:14px; font-weight:600; border-radius:8px; cursor:pointer;"><i class="fa-solid fa-gear"></i> Settings</button>';
document.querySelector('.fb-profile-header').appendChild(m);
setTimeout(() => { document.addEventListener('click', () => m.remove(), {once:true}); }, 100);
};

// Friends Modal
$('sidebarFriends').onclick = () => { $('friendsModal').classList.remove('hidden'); loadFriends(); };
$('closeFriendsModal').onclick = () => $('friendsModal').classList.add('hidden');

document.querySelectorAll('.ftab').forEach(tab => {
tab.onclick = () => {
document.querySelectorAll('.ftab').forEach(t => { t.classList.remove('active'); t.style.background = 'var(--bg)'; t.style.color = 'var(--text-secondary)'; });
tab.classList.add('active'); tab.style.background = 'var(--primary)'; tab.style.color = '#000';
['myFriendsList','mobileFriendRequestsList','mobileSentRequestsList','mobileSuggestionsList'].forEach(id => $(id).classList.add('hidden'));
let map = {'my-friends':'myFriendsList', 'requests':'mobileFriendRequestsList', 'sent':'mobileSentRequestsList', 'suggestions':'mobileSuggestionsList'};
$(map[tab.dataset.ftab]).classList.remove('hidden');
};
});
}

function loadFriends() {
api('/api/friends/data').then(data => {
const render = (el, list, type) => {
el.innerHTML = '';
list.forEach(u => {
const d = document.createElement('div');
d.className = 'friend-card';
d.innerHTML = `<div class="avatar">${avatarHTML(u.avatar)}</div><div style="flex:1;"><h4>${esc(u.name)}</h4></div>` +
(type==='friend'?'<button class="btn-message" style="background:var(--primary); padding:6px 10px; border-radius:6px; font-weight:700;">Message</button>':'') +
(type==='suggestion'?'<button class="btn-add" style="background:var(--primary); padding:6px 10px; border-radius:6px; font-weight:700;">Add</button>':'');
el.appendChild(d);
});
};
render($('myFriendsList'), data.myFriends, 'friend');
render($('mobileSuggestionsList'), data.suggestions, 'suggestion');
});
}

// ═══════════ CHAT & SOCKET ═══════════
function setupChat() {
$('messagesBtn').onclick = () => { $('messengerInboxModal').classList.remove('hidden'); loadInbox(); };
$('closeInbox').onclick = () => $('messengerInboxModal').classList.add('hidden');
$('closeMessenger').onclick = () => { $('messengerModal').classList.add('hidden'); currentChatFriendId = null; };

$('sendChatBtn').onclick = () => {
const text = $('chatInput').value.trim();
if(!text || !currentChatFriendId) return;
$('chatInput').value = '';
api('/api/messages/' + currentChatFriendId, {method:'POST', body:JSON.stringify({text})}).then(m => {
appendMsg(m);
});
};
}

function openMessenger(id, name) {
currentChatFriendId = id;
$('chatWithName').textContent = name;
$('messengerModal').classList.remove('hidden');
$('chatMessages').innerHTML = '';
api('/api/messages/' + id).then(msgs => {
msgs.forEach(appendMsg);
});
}

function appendMsg(m) {
const d = document.createElement('div');
const isSent = m.senderId === currentUser.id;
d.className = 'message-bubble ' + (isSent ? 'sent' : 'received');
d.innerHTML = `<div>${esc(m.text)}</div>`;
$('chatMessages').appendChild(d);
$('chatMessages').scrollTop = $('chatMessages').scrollHeight;
}

function loadInbox() {
api('/api/conversations/list').then(list => {
$('inboxList').innerHTML = list.map(c => `<div class="inbox-item" onclick="openMessenger('${c.user.id}', '${esc(c.user.name)}')" style="display:flex; gap:10px; padding:10px; cursor:pointer; align-items:center;"><div style="width:40px; height:40px; border-radius:50%; overflow:hidden;">${avatarHTML(c.user.avatar)}</div><div><h4 style="font-size:14px;">${esc(c.user.name)}</h4></div></div>`).join('');
});
}

// STORIES
function loadStories() {
api('/api/stories').then(list => {
const c = $('storiesContainer'); c.innerHTML = '';
// Create Story card
c.innerHTML = `<div class="story-card" onclick="document.getElementById('storyModal').classList.remove('hidden')" style="display:flex; flex-direction:column; align-items:center; justify-content:center; background:var(--card-solid); border:1px dashed var(--primary);"><div style="width:40px;height:40px;border-radius:50%;background:var(--primary);display:flex;align-items:center;justify-content:center;font-size:18px;"><i class="fa-solid fa-plus"></i></div><span style="color:var(--text); margin-top:8px;">Create</span></div>`;

list.forEach(s => {
const d = document.createElement('div'); d.className = 'story-card';
const isVid = s.mediaType === 'video';
const bg = isVid ? `<video class="story-bg" src="${s.media}#t=0.1" preload="metadata" muted playsinline></video>` : `<img class="story-bg" src="${s.media}">`;
d.innerHTML = bg + `<div class="story-avatar-ring">${avatarHTML(s.userAvatar)}</div><span>${esc(s.userName)}</span>`;
c.appendChild(d);
});
});

$('closeStory').onclick = () => $('storyModal').classList.add('hidden');
$('uploadStoryBtn').onclick = () => {
const f = $('storyMedia').files[0]; if(!f) return;
const fd = new FormData(); fd.append('media', f);
api('/api/stories', {method:'POST', body:fd}).then(() => { $('storyModal').classList.add('hidden'); loadStories(); showToast('Story added'); });
};
}

document.addEventListener('DOMContentLoaded', init);
window.openMessenger = openMessenger;
})();

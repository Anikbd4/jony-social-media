document.addEventListener('DOMContentLoaded', function() {
window.loadFriendsModalData = function() {
fetch('/api/friends/data', {headers:{'Authorization':'Bearer '+(localStorage.getItem('qevon_token')||'')}})
.then(r=>r.json()).then(data=>{
render('myFriendsList', data.myFriends||[], 'friend');
render('mobileFriendRequestsList', data.requests||[], 'request');
render('mobileSentRequestsList', data.sentRequests||[], 'sent');
render('mobileSuggestionsList', data.suggestions||[], 'suggestion');
});
};

function render(containerId, users, type) {
var container = document.getElementById(containerId);
if(!container) return;
container.innerHTML = '';
if(!users.length) { container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-light);">Empty</div>'; return; }

users.forEach(u => {
var card = document.createElement('div');
card.className = 'friend-card';
var av = u.avatar ? `<img src="${u.avatar}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">` : `<i class="fa-solid fa-user"></i>`;
var act = '';
if(type==='friend') act = `<button class="btn-message" style="padding:6px 12px;background:var(--primary);color:#000;border-radius:8px;font-weight:700;">Message</button>`;
else if(type==='request') act = `<button class="btn-accept" style="padding:6px 12px;background:var(--primary);color:#000;border-radius:8px;font-weight:700;">Accept</button>`;
else if(type==='suggestion') act = `<button class="btn-add" style="padding:6px 12px;background:var(--primary);color:#000;border-radius:8px;font-weight:700;">Add</button>`;

card.innerHTML = `<div style="width:50px;height:50px;border-radius:50%;background:var(--bg);overflow:hidden;display:flex;align-items:center;justify-content:center;">${av}</div><div style="flex:1;"><h4 style="font-size:14px;font-weight:700;">${u.name}</h4><p style="font-size:12px;color:var(--text-secondary);">@${u.username}</p></div>${act}`;

if(type==='friend') card.querySelector('.btn-message').onclick = ()=>{ document.getElementById('friendsModal').classList.add('hidden'); if(window.openMessenger) window.openMessenger(u.id, u.name); };
if(type==='request') card.querySelector('.btn-accept').onclick = ()=> fetch('/api/friends/accept/'+u.id, {method:'POST', headers:{'Authorization':'Bearer '+(localStorage.getItem('qevon_token')||'')}}).then(()=>window.loadFriendsModalData());
if(type==='suggestion') card.querySelector('.btn-add').onclick = ()=> fetch('/api/friends/request/'+u.id, {method:'POST', headers:{'Authorization':'Bearer '+(localStorage.getItem('qevon_token')||'')}}).then(()=>window.loadFriendsModalData());

container.appendChild(card);
});
}
});

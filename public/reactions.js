(function(){
'use strict';
var icons = {like:'👍', love:'❤️', care:'🥰', haha:'😂', wow:'😮', sad:'😢', angry:'😡'};
window.REACTION_ICONS = icons;

// Reaction Submit
window.forceReact = function(postId, type, btnEl) {
if (!postId) return;
fetch('/api/posts/' + postId + '/react', {
method: 'POST',
headers: {'Content-Type':'application/json', 'Authorization': 'Bearer ' + (localStorage.getItem('qevon_token') || '')},
body: JSON.stringify({type: type})
}).then(r=>r.json()).then(data => {
var cards = document.querySelectorAll('.post-card[data-id="'+postId+'"]');
cards.forEach(card => {
var lb = card.querySelector('.like-btn');
if (lb) {
if (data.myReaction) { lb.classList.add('liked'); lb.dataset.reaction = data.myReaction; lb.innerHTML = icons[data.myReaction]; }
else { lb.classList.remove('liked'); lb.dataset.reaction = ''; lb.innerHTML = '<i class="fa-solid fa-thumbs-up"></i> Like'; }
}
var stat = card.querySelector('.post-stats span:first-child');
if (stat) {
var total = Object.keys(data.reactions || {}).length;
stat.textContent = total > 0 ? total + ' reactions' : '';
}
});
});
};

// Picker Logic
document.addEventListener('pointerdown', function(e) {
var pBtn = e.target.closest('#reactionPicker button');
if (pBtn) {
e.preventDefault(); e.stopPropagation();
var type = pBtn.dataset.reaction;
var postId = window.__nxCurrentReactionPostId;
var picker = document.getElementById('reactionPicker');
if (picker) picker.classList.add('hidden');
if (postId) window.forceReact(postId, type, null);
}
});

// Long Press Hook for dynamically added posts
window.attachLongPress = function() {
document.querySelectorAll('.like-btn').forEach(btn => {
if (btn.dataset.lp) return;
btn.dataset.lp = '1';
let timer=null, isLong=false;

const start = () => { isLong=false; timer=setTimeout(()=>{ isLong=true; showPicker(btn); }, 350); };
const end = () => { clearTimeout(timer); if(!isLong) { const card=btn.closest('.post-card'); if(card) window.forceReact(card.dataset.id, btn.dataset.reaction||'like', btn); } };

btn.addEventListener('touchstart', start, {passive:true});
btn.addEventListener('touchend', end);
btn.addEventListener('touchmove', ()=>clearTimeout(timer));
btn.addEventListener('mousedown', start);
btn.addEventListener('mouseup', end);
btn.addEventListener('mouseleave', ()=>clearTimeout(timer));
});
};

function showPicker(btn) {
var card = btn.closest('.post-card');
window.__nxCurrentReactionPostId = card ? card.dataset.id : null;
var rect = btn.getBoundingClientRect();
var picker = document.getElementById('reactionPicker');
if (!picker) return;
picker.style.left = Math.max(100, Math.min(window.innerWidth-100, rect.left + rect.width/2)) + 'px';
picker.style.top = (rect.top - 60) + 'px';
picker.classList.remove('hidden');
}

setInterval(window.attachLongPress, 1000);
})();

document.addEventListener('DOMContentLoaded', function() {
const card = document.querySelector('.create-post-card');
const postText = document.getElementById('postText');
if (!card) return;

// কালার প্যালেট তৈরি (যদি না থাকে)
let cPicker = document.getElementById('nxColorPicker');
if (!cPicker) {
cPicker = document.createElement('div');
cPicker.id = 'nxColorPicker';
cPicker.style.cssText = 'display:none; position:absolute; bottom:60px; left:16px; background:var(--card-solid); border-radius:16px; padding:12px; box-shadow:0 10px 30px rgba(0,0,0,0.15); border:1px solid var(--border); z-index:99999; grid-template-columns:repeat(4,1fr); gap:8px;';
const colors = ['#ffffff', '#facc15', '#ef4444', '#3b82f6', '#22c55e', '#a855f7', '#f97316', '#111827'];
cPicker.innerHTML = colors.map(c => `<div class="nx-color-swatch" data-color="${c}" style="background:${c}; width:36px; height:36px; border-radius:50%; cursor:pointer; border:2px solid transparent;"></div>`).join('');
card.appendChild(cPicker);
}

// ইমোজি প্যালেট তৈরি (যদি না থাকে)
let ePicker = document.getElementById('nxEmojiPicker');
if (!ePicker) {
ePicker = document.createElement('div');
ePicker.id = 'nxEmojiPicker';
ePicker.style.cssText = 'display:none; position:absolute; bottom:60px; left:16px; right:16px; max-width:320px; background:var(--card-solid); border-radius:16px; padding:12px; box-shadow:0 10px 30px rgba(0,0,0,0.15); border:1px solid var(--border); z-index:99999; grid-template-columns:repeat(auto-fill,minmax(36px,1fr)); gap:6px; max-height:220px; overflow-y:auto;';
const emojis = ['😀','😃','😄','😁','😆','😅','😂','🤣','😊','😇','🙂','😍','🥰','😘','😋','😛','😜','🤪','🧐','🤓','😎','🤩','🥳','😏','😒','😞','😔','😟','😕','🙁','☹️','😣','😖','😫','😩','🥺','😢','😭','😤','😠','😡','🤬','🤯','😳','🥵','🥶','😱','😨','😰','🤗','🤔','🤭','🤫','😶','😐','😑','😬','🙄','😴','🤤','😪','😵','🤐','🥴','🤢','🤮','🤧','😷','🤒','🤕'];
ePicker.innerHTML = emojis.map(e => `<span style="font-size:24px; cursor:pointer; text-align:center;">${e}</span>`).join('');
card.appendChild(ePicker);
}

// টগল লজিক
document.body.addEventListener('click', function(e) {
if (e.target.closest('#cpColorBtn') || e.target.closest('#cpColorBtn2')) {
e.preventDefault(); e.stopPropagation();
ePicker.style.display = 'none';
cPicker.style.display = cPicker.style.display === 'grid' ? 'none' : 'grid';
}
if (e.target.closest('#cpFeelingBtn')) {
e.preventDefault(); e.stopPropagation();
cPicker.style.display = 'none';
ePicker.style.display = ePicker.style.display === 'grid' ? 'none' : 'grid';
}
}, true);

// কালার সিলেক্ট
cPicker.onclick = function(e) {
const sw = e.target.closest('.nx-color-swatch');
if(!sw) return;
const c = sw.dataset.color;
if(c === '#ffffff') { postText.style.background = 'transparent'; postText.style.color = 'var(--text)'; }
else { postText.style.background = c; postText.style.color = '#fff'; }
cPicker.style.display = 'none';
};

// ইমোজি সিলেক্ট
ePicker.onclick = function(e) {
if(e.target.tagName === 'SPAN') { postText.value += e.target.textContent; postText.focus(); }
};

// বাইরে ক্লিক করলে বন্ধ
document.addEventListener('pointerdown', function(e) {
if (!e.target.closest('#nxColorPicker') && !e.target.closest('#cpColorBtn') && !e.target.closest('#cpColorBtn2')) cPicker.style.display = 'none';
if (!e.target.closest('#nxEmojiPicker') && !e.target.closest('#cpFeelingBtn')) ePicker.style.display = 'none';
});
});

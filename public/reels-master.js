document.addEventListener('DOMContentLoaded', function() {
// ১. মডাল বন্ধ করা
const closeBtn = document.getElementById('closeReelUpload');
if(closeBtn) closeBtn.onclick = () => document.getElementById('reelUploadModal').classList.add('hidden');

// ২. ভিডিও সিলেক্ট করা
const fileInput = document.getElementById('reelMediaInput');
const dropZone = document.getElementById('reelDropZone');
const previewWrapper = document.getElementById('reelPreviewWrapper');
const previewVideo = document.getElementById('reelPreviewVideo');
const publishBtn = document.getElementById('publishReelBtn');

if(fileInput) {
fileInput.onchange = function(e) {
const file = e.target.files[0];
if(!file) return;
if(!file.type.startsWith('video/')) {
if(window.showToast) window.showToast('Only videos allowed', 'error');
return;
}
if(dropZone) dropZone.style.display = 'none';
if(previewWrapper) previewWrapper.style.display = 'block';
if(previewVideo) { previewVideo.src = URL.createObjectURL(file); previewVideo.load(); }
if(publishBtn) publishBtn.disabled = false;
};
}

// ৩. রিলস পাবলিশ করা
if(publishBtn) {
publishBtn.onclick = function() {
const file = fileInput.files[0];
if(!file) return;
const caption = document.getElementById('reelCaption').value.trim();

publishBtn.disabled = true;
publishBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Publishing...';

const fd = new FormData();
fd.append('media', file);
fd.append('text', caption);
fd.append('privacy', 'public');

fetch('/api/posts', {
method: 'POST',
headers: {'Authorization': 'Bearer ' + (localStorage.getItem('qevon_token') || '')},
body: fd
}).then(r => r.json()).then(data => {
if(data.error) throw new Error(data.error);
if(window.showToast) window.showToast('🎬 Reel Published!');
document.getElementById('reelUploadModal').classList.add('hidden');
publishBtn.innerHTML = '<i class="fa-solid fa-upload"></i> Publish Reel';

// ফিডে নতুন রিলস দেখানোর জন্য ট্যাব সুইচ করা
var reelsTab = document.getElementById('nxReelsTab');
if(reelsTab) reelsTab.click();
}).catch(err => {
if(window.showToast) window.showToast(err.message, 'error');
publishBtn.disabled = false;
publishBtn.innerHTML = '<i class="fa-solid fa-upload"></i> Publish Reel';
});
};
}

// ৪. রিলস ফিড লোড করা (যখন Reels ট্যাবে ক্লিক করা হবে)
window.loadReelsFeed = function() {
const feed = document.getElementById('feed');
feed.innerHTML = '<div style="text-align:center; padding:40px;"><i class="fa-solid fa-spinner fa-spin" style="font-size:30px; color:var(--primary);"></i></div>';

fetch('/api/posts?filter=all', {
headers: {'Authorization': 'Bearer ' + (localStorage.getItem('qevon_token') || '')}
}).then(r => r.json()).then(posts => {
const videos = posts.filter(p => p.media && p.mediaType === 'video');

if(videos.length === 0) {
feed.innerHTML = `
<div style="text-align:center; padding:60px 20px; color:var(--text-secondary);">
<i class="fa-solid fa-film" style="font-size:50px; opacity:0.3; margin-bottom:16px; color:var(--primary);"></i>
<h3 style="color:var(--text); font-weight:800; margin-bottom:8px;">No reels yet</h3>
<p style="font-size:14px; margin-bottom:20px;">Be the first to share a reel!</p>
<button id="uploadFirstReelBtn" style="background:var(--gradient); color:#000; padding:10px 20px; border-radius:20px; font-weight:700; border:none;">
<i class="fa-solid fa-video"></i> Upload First Reel
</button>
</div>`;
document.getElementById('uploadFirstReelBtn').onclick = () => {
document.getElementById('reelUploadModal').classList.remove('hidden');
};
return;
}

feed.innerHTML = '';
videos.forEach(v => {
const d = document.createElement('div');
d.style.cssText = 'position:relative; width:100%; max-width:400px; margin:0 auto 20px; background:#000; border-radius:16px; overflow:hidden; aspect-ratio:9/16; box-shadow:0 8px 24px rgba(0,0,0,0.2);';
d.innerHTML = `
<video src="${v.media}" controls playsinline autoplay loop muted style="width:100%; height:100%; object-fit:cover;"></video>
<div style="position:absolute; bottom:0; left:0; right:0; padding:16px; background:linear-gradient(0deg, rgba(0,0,0,0.8), transparent); color:#fff;">
<div style="display:flex; align-items:center; gap:10px;">
<img src="${v.userAvatar}" style="width:36px; height:36px; border-radius:50%; object-fit:cover;">
<div><h4 style="font-size:14px; font-weight:700;">${v.userName}</h4></div>
</div>
<p style="font-size:13px; margin-top:8px;">${v.text || ''}</p>
</div>
`;
feed.appendChild(d);
});
});
};
});

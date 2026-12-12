document.addEventListener('DOMContentLoaded', function() {
const btn = document.getElementById('changeCoverBtn');
const input = document.getElementById('profileCoverFile');

if (btn && input) {
btn.onclick = function(e) {
e.preventDefault();
e.stopPropagation();
input.click();
};

input.onchange = function(e) {
const file = e.target.files[0];
if (!file) return;

if (file.size > 20 * 1024 * 1024) {
if (window.showToast) window.showToast('File is too large (Max 20MB)', 'error');
input.value = '';
return;
}

const origHtml = btn.innerHTML;
btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
btn.style.pointerEvents = 'none';

const fd = new FormData();
fd.append('cover', file);

fetch('/api/me/cover', {
method: 'PUT',
headers: { 'Authorization': 'Bearer ' + (localStorage.getItem('qevon_token') || '') },
body: fd
})
.then(res => res.json())
.then(data => {
if (data.error) throw new Error(data.error);
const coverDiv = document.getElementById('profileCover');
if (coverDiv) coverDiv.style.backgroundImage = `url(${data.coverImage})`;

if (window.currentUser) {
window.currentUser.coverImage = data.coverImage;
localStorage.setItem('qevon_user', JSON.stringify(window.currentUser));
}
if (window.showToast) window.showToast('Cover updated successfully!', 'success');
})
.catch(err => {
if (window.showToast) window.showToast(err.message || 'Upload failed', 'error');
})
.finally(() => {
input.value = '';
btn.innerHTML = origHtml;
btn.style.pointerEvents = 'auto';
});
};
}
});

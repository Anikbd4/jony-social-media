document.addEventListener('DOMContentLoaded', function() {
// View Profile
const btnView = document.getElementById('menuViewProfile');
if(btnView) btnView.onclick = (e) => {
e.preventDefault(); e.stopPropagation();
document.getElementById('userMenuDropdown').classList.add('hidden');
document.getElementById('profileModal').classList.remove('hidden');
if (window.loadProfile) window.loadProfile();
};

// Saved Posts
const btnSaved = document.getElementById('menuSavedPosts');
if(btnSaved) btnSaved.onclick = (e) => {
e.preventDefault(); e.stopPropagation();
document.getElementById('userMenuDropdown').classList.add('hidden');
document.getElementById('savedPostsModal').classList.remove('hidden');
if (window.loadSavedPosts) window.loadSavedPosts();
};

// Settings
const btnSettings = document.getElementById('menuSettings');
if(btnSettings) btnSettings.onclick = (e) => {
e.preventDefault(); e.stopPropagation();
document.getElementById('userMenuDropdown').classList.add('hidden');
document.getElementById('settingsModal').classList.remove('hidden');
};

// Logout
const btnLogout = document.getElementById('menuLogout');
if(btnLogout) btnLogout.onclick = (e) => {
e.preventDefault(); e.stopPropagation();
localStorage.clear();
window.location.reload();
};
});

document.addEventListener('DOMContentLoaded', function() {
const soundToggle = document.getElementById('settingsSoundToggle');
if (soundToggle) {
const isSoundOn = localStorage.getItem('nx_sfx') !== '0';
soundToggle.checked = isSoundOn;

soundToggle.addEventListener('change', function(e) {
const isChecked = e.target.checked;
localStorage.setItem('nx_sfx', isChecked ? '1' : '0');
if (isChecked && window.__nxPlaySound) window.__nxPlaySound('pop');
});
}
});

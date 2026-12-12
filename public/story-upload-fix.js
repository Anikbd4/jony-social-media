document.addEventListener('DOMContentLoaded', function() {
const input = document.getElementById('storyMedia');
const dropZone = document.getElementById('storyDropZone');

if (input) {
input.onchange = function(e) {
const file = e.target.files[0];
if (file && dropZone) {
dropZone.innerHTML = `
<i class="fa-solid fa-check-circle" style="font-size:40px; color:#22c55e; margin-bottom:10px;"></i>
<span style="font-size:16px; font-weight:700; color:var(--text);">${file.name}</span>
<small style="font-size:12px; color:var(--text-secondary); margin-top:4px;">Ready to upload</small>
`;
}
};
}

const closeStoryBtn = document.getElementById('closeStory');
if(closeStoryBtn) {
closeStoryBtn.onclick = () => {
document.getElementById('storyModal').classList.add('hidden');
if(input) input.value = '';
if(dropZone) {
dropZone.innerHTML = `
<i class="fa-solid fa-cloud-arrow-up" style="font-size:30px; color:var(--primary); margin-bottom:10px;"></i>
<span>Choose photo/video</span>
`;
}
};
}
});

(function(){
'use strict';
var stories=[],idx=0;
function $(id){return document.getElementById(id);}

document.addEventListener('click',function(e){
var card=e.target.closest('.story-card');
if(!card||card.textContent.includes('Create'))return;
e.preventDefault();e.stopImmediatePropagation();
var parent=card.parentNode;
var kids=Array.prototype.slice.call(parent.children);
var ci=kids.indexOf(card);
loadAndOpen(Math.max(0,ci-1)); // -1 because first child is "Create Story"
},true);

function loadAndOpen(startIdx){
var modal=$('viewStoryModal');if(!modal)return;
modal.classList.remove('hidden');
fetch('/api/stories').then(r=>r.json()).then(list=>{
if(!list.length)return;
stories=list;idx=startIdx;
render();
});
}

function render(){
var s=stories[idx];if(!s){closeViewer();return;}
var container=$('storyMediaContainer');
var prog=document.querySelector('.story-progress');

if(prog){
prog.innerHTML=stories.map((_,i)=>`<div style="flex:1;height:3px;background:rgba(255,255,255,0.3);border-radius:3px;overflow:hidden;"><div style="height:100%;background:var(--primary);width:${i<idx?'100%':'0%'};transition:width 5s linear;" class="${i===idx?'active-prog':''}"></div></div>`).join('');
setTimeout(()=>{ var active=prog.querySelector('.active-prog'); if(active) active.style.width='100%'; }, 50);
}

if(s.mediaType==='video'){
container.innerHTML=`<video src="${s.media}" autoplay playsinline style="width:100%;height:100%;object-fit:contain;background:#000;"></video>`;
container.querySelector('video').onended=goNext;
setTimeout(goNext, 15000); // Fallback
} else {
container.innerHTML=`<img src="${s.media}" style="width:100%;height:100%;object-fit:contain;background:#000;">`;
setTimeout(goNext, 5000);
}
}

function goNext(){ if(idx<stories.length-1){idx++;render();}else closeViewer(); }
function closeViewer(){ $('viewStoryModal').classList.add('hidden'); $('storyMediaContainer').innerHTML=''; }

$('closeViewStory').onclick=closeViewer;
})();

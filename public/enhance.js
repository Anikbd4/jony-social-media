(function(){
'use strict';
function $(id){return document.getElementById(id);}
function esc(s){return String(s||'').replace(/[&<>"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];});}

// ১. Socket Connection
function initSocket(){
if(!window.io){setTimeout(initSocket,500);return;}
var token=localStorage.getItem('qevon_token');if(!token)return;
try{window.__nxSocket=io({auth:{token:token}});}catch(e){return;}

window.__nxSocket.on('chat:new',function(m){
if(!window.currentUser) return;
if(currentChatFriendId === m.senderId){
var body=$('chatMessages');
if(body){
var d=document.createElement('div');d.className='message-bubble received';
d.innerHTML='<div>'+esc(m.text)+'</div>';
body.appendChild(d);body.scrollTop=body.scrollHeight;
window.__nxSocket.emit('chat:read',{friendId:m.senderId});
}
}
if(window.showToast) window.showToast('💬 New message');
});
}

// ২. Voice Recorder
var recorder=null,chunks=[],isRecording=false;
function injectMic(){
var footer=document.querySelector('.messenger-footer');
if(!footer||$('nxMicBtn'))return;
var btn=document.createElement('button');btn.id='nxMicBtn';btn.type='button';
btn.innerHTML='<i class="fa-solid fa-microphone"></i>';
btn.style.cssText='width:40px;height:40px;border-radius:50%;background:var(--bg);border:1px solid var(--border);color:var(--text-secondary);display:flex;align-items:center;justify-content:center;';
footer.insertBefore(btn,footer.firstChild);
btn.addEventListener('touchstart',function(e){e.preventDefault();startRec();},{passive:false});
btn.addEventListener('touchend',function(e){e.preventDefault();stopRec();},{passive:false});
btn.addEventListener('mousedown',startRec);btn.addEventListener('mouseup',stopRec);btn.addEventListener('mouseleave',stopRec);
}

function startRec(){
if(!window.currentUser){return;}
var chatId = document.getElementById('messengerModal').classList.contains('hidden') ? null : window.currentChatFriendId;
if(!chatId){ if(window.showToast) window.showToast('Open a chat first', 'error'); return; }
if(!navigator.mediaDevices) return;
if(isRecording) return;

navigator.mediaDevices.getUserMedia({audio:true}).then(function(stream){
chunks=[];recorder=new MediaRecorder(stream);
recorder.ondataavailable=function(e){if(e.data.size>0)chunks.push(e.data);};
recorder.onstop=function(){
stream.getTracks().forEach(t=>t.stop());
if(!chunks.length) return;
var blob=new Blob(chunks,{type:'audio/webm'});
if(blob.size<800) return;
var fd=new FormData();fd.append('media',blob,'voice.webm');fd.append('text','');
fetch('/api/messages/'+chatId,{method:'POST',headers:{'Authorization':'Bearer '+(localStorage.getItem('qevon_token')||'')},body:fd})
.then(r=>r.json()).then(m=>{ if(window.appendMsg) window.appendMsg(m); });
};
recorder.start();isRecording=true;
var b=$('nxMicBtn');if(b){b.style.background='#ef4444';b.style.color='#fff';b.innerHTML='<i class="fa-solid fa-square"></i>';}
}).catch(err=>{ if(window.showToast) window.showToast('Mic error','error'); });
}

function stopRec(){
if(!isRecording||!recorder)return;
try{recorder.stop();}catch(e){}
isRecording=false;
var b=$('nxMicBtn');if(b){b.style.background='var(--bg)';b.style.color='var(--text-secondary)';b.innerHTML='<i class="fa-solid fa-microphone"></i>';}
}

// ৩. Caption Suggest
function injectCapBtn(){
if($('nxCapBtn'))return;
var target=document.querySelector('.cp-footer-left');
if(!target)return;
var b=document.createElement('button');b.type='button';b.id='nxCapBtn';
b.className='cp-footer-btn';b.innerHTML='<i class="fa-solid fa-wand-magic-sparkles" style="color:#f7b928"></i>';
target.appendChild(b);
b.onclick=function(e){
e.preventDefault();
var ta=$('postText');if(!ta)return;
var prompts=['Just another day being awesome ✨','Life update: still figuring it out 😅','New chapter begins 📖','Weekend vibes 🌞','Sometimes you just gotta vibe 🎶'];
ta.value += ' ' + prompts[Math.floor(Math.random()*prompts.length)];
ta.focus();
};
}

document.addEventListener('DOMContentLoaded', function(){
initSocket();
setInterval(function(){
if(document.body.classList.contains('app-mode')){
injectMic();injectCapBtn();
}
}, 1000);
});
})();

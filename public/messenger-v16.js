(function(){'use strict';
var menu=null,activeMsgId=null,activeMsgEl=null;
function $(id){return document.getElementById(id);}

function showMenu(el,x,y){
var msgId=el.dataset.id;if(!msgId)return;
var isSent=el.classList.contains('sent');
var hasMedia=!!el.querySelector('audio,video,img');
var textEl=el.querySelector('.msg-text');var text=textEl?textEl.textContent.trim():'';

activeMsgId=msgId;activeMsgEl=el;

let items=[{i:'fa-copy',l:'Copy',a:'copy'}];
if(isSent && text && !hasMedia) items.push({i:'fa-pen',l:'Edit',a:'edit'});
items.push({i:'fa-trash',l:'Delete',a:'delete',c:'color:var(--danger);'});

if(menu) menu.remove();
menu=document.createElement('div');
menu.style.cssText='position:fixed;background:var(--card-solid);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,0.2);z-index:999999;padding:6px;width:140px;border:1px solid var(--border);';
menu.innerHTML=items.map(it=>`<button data-a="${it.a}" style="width:100%;padding:10px;text-align:left;display:flex;gap:10px;align-items:center;border-radius:8px;font-size:14px;${it.c||''}"><i class="fa-solid ${it.i}"></i> ${it.l}</button>`).join('');

document.body.appendChild(menu);
menu.style.left=Math.min(x,window.innerWidth-150)+'px';
menu.style.top=(y-100)+'px';

menu.querySelectorAll('button').forEach(b=>{
b.onclick=()=>{
var act=b.dataset.a;
menu.remove();
if(act==='copy') { navigator.clipboard.writeText(text); if(window.showToast)window.showToast('Copied'); }
if(act==='edit') {
if(window.__nxMsgModals) window.__nxMsgModals.openEdit(text,(newT)=>{
el.querySelector('.msg-text').textContent=newT;
fetch('/api/messages/'+msgId+'/edit',{method:'PUT',headers:{'Content-Type':'application/json','Authorization':'Bearer '+(localStorage.getItem('qevon_token')||'')},body:JSON.stringify({text:newT})});
});
}
if(act==='delete') {
if(window.__nxMsgModals) window.__nxMsgModals.openDelete('Are you sure?',()=>{
el.remove();
fetch('/api/messages/'+msgId,{method:'DELETE',headers:{'Authorization':'Bearer '+(localStorage.getItem('qevon_token')||'')}});
});
}
};
});
}

document.addEventListener('touchstart',function(e){
var el=e.target.closest('.message-bubble');
if(!el) return;
var t=e.touches[0];
var timer=setTimeout(()=>{ showMenu(el,t.clientX,t.clientY); if(navigator.vibrate)navigator.vibrate(20); },400);
var cancel=()=>clearTimeout(timer);
el.addEventListener('touchmove',cancel,{once:true});
el.addEventListener('touchend',cancel,{once:true});
},{passive:true});

document.addEventListener('click',function(e){ if(menu && !e.target.closest(menu)) { menu.remove(); menu=null; } });
})();

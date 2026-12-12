(function(){
'use strict';
var currentPostId=null;
function $(id){return document.getElementById(id);}
function esc(s){return String(s||'').replace(/[&<>"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];});}

function openSheet(postId){
currentPostId=postId;
closeSheet();
var bd=document.createElement('div');bd.className='nx-cmt-backdrop';
bd.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:2147483640';
bd.addEventListener('click',function(e){if(e.target===bd)closeSheet();});
document.body.appendChild(bd);

var sheet=document.createElement('div');sheet.className='nx-cmt-sheet';
sheet.style.cssText='position:fixed;left:0;right:0;bottom:0;background:var(--card-solid);border-radius:22px 22px 0 0;z-index:2147483641;display:flex;flex-direction:column;max-height:75vh;color:var(--text);overflow:hidden;';

sheet.innerHTML=`
<div style="display:flex;justify-content:center;padding:10px 0 4px;"><div style="width:38px;height:4px;border-radius:2px;background:var(--border);"></div></div>
<div style="display:flex;justify-content:space-between;padding:8px 16px 12px;border-bottom:1px solid var(--border);">
<strong style="font-size:16px;">Comments</strong>
<button class="nx-cmt-close" style="font-size:20px;">✕</button>
</div>
<div class="nx-cmt-list" style="flex:1;overflow-y:auto;padding:14px 16px;display:flex;flex-direction:column;gap:14px;"></div>
<div style="display:flex;gap:8px;padding:12px 14px calc(14px + env(safe-area-inset-bottom));border-top:1px solid var(--border);">
<input type="text" class="nx-cmt-input" placeholder="Write a comment..." style="flex:1;height:44px;padding:0 16px;border:1px solid var(--border);border-radius:22px;outline:none;background:var(--bg);color:var(--text);">
<button class="nx-cmt-send" style="height:44px;padding:0 20px;background:var(--gradient);color:#000;border-radius:22px;font-weight:700;">Send</button>
</div>
`;

document.body.appendChild(sheet);
sheet.querySelector('.nx-cmt-close').onclick=closeSheet;

var input=sheet.querySelector('.nx-cmt-input');
var listEl=sheet.querySelector('.nx-cmt-list');
var sendBtn=sheet.querySelector('.nx-cmt-send');

function doSend(){
var text=input.value.trim();if(!text)return;
input.disabled=true;
fetch('/api/posts/'+postId+'/comment',{
method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+(localStorage.getItem('qevon_token')||'')},
body:JSON.stringify({text})
}).then(r=>r.json()).then(c=>{
input.value='';input.disabled=false;
var row=document.createElement('div');
row.innerHTML=`<div style="background:var(--bg);padding:10px 14px;border-radius:14px;"><h5 style="font-size:12px;font-weight:700;">${esc(c.userName)}</h5><p style="font-size:14px;margin-top:2px;">${esc(c.text)}</p></div>`;
listEl.appendChild(row);
listEl.scrollTop=listEl.scrollHeight;
// Update count instantly
var card=document.querySelector('.post-card[data-id="'+postId+'"]');
if(card){
var stats=card.querySelector('.post-stats span:last-child');
if(stats){ var m=stats.textContent.match(/(\d+)\s+comments?/); if(m) stats.textContent=stats.textContent.replace(m[0], (parseInt(m[1])+1)+' comments'); }
}
}).catch(()=>input.disabled=false);
}

sendBtn.onclick=doSend;
input.onkeydown=(e)=>{if(e.key==='Enter')doSend();};

fetch('/api/posts/'+postId,{headers:{'Authorization':'Bearer '+(localStorage.getItem('qevon_token')||'')}})
.then(r=>r.json()).then(post=>{
listEl.innerHTML='';
if(!post.comments||!post.comments.length){
listEl.innerHTML='<div style="text-align:center;padding:40px;color:var(--text-light);">No comments yet</div>';
return;
}
post.comments.forEach(c=>{
var row=document.createElement('div');
row.innerHTML=`<div style="background:var(--bg);padding:10px 14px;border-radius:14px;"><h5 style="font-size:12px;font-weight:700;">${esc(c.userName)}</h5><p style="font-size:14px;margin-top:2px;">${esc(c.text)}</p></div>`;
listEl.appendChild(row);
});
listEl.scrollTop=listEl.scrollHeight;
});
}

function closeSheet(){
var s=document.querySelector('.nx-cmt-sheet');if(s)s.remove();
var b=document.querySelector('.nx-cmt-backdrop');if(b)b.remove();
currentPostId=null;
}

document.addEventListener('click',function(e){
var btn=e.target.closest('.comment-btn');
if(btn){
e.preventDefault();e.stopPropagation();
var card=btn.closest('.post-card');if(!card)return;
openSheet(card.dataset.id);
}
},true);
})();

(function(){
function $(id){return document.getElementById(id);}

// ১. View As ফাংশন
window.toggleViewAs = function(enable){
var actions=document.querySelector('.fb-actions');
var coverEdit=document.querySelector('.fb-cover-edit-btn');
var avatarEdit=document.querySelector('.fb-avatar-edit-btn');
var btnMore=$('btnMoreProfile');
var visitor=$('nxVisitorActions');
var banner=$('viewAsBanner');

if(enable){
if(actions) actions.style.display='none';
if(coverEdit) coverEdit.style.display='none';
if(avatarEdit) avatarEdit.style.display='none';
if(btnMore) btnMore.style.display='none';

if(!visitor && actions){
var va=document.createElement('div');
va.id='nxVisitorActions';
va.style.cssText='display:flex;gap:8px;padding:0 16px 16px;';
va.innerHTML='<button class="fb-btn-primary" style="flex:1;padding:10px;border-radius:8px;font-weight:700;background:var(--primary);border:none;"><i class="fa-solid fa-user-plus"></i> Add Friend</button><button class="fb-btn-secondary" style="flex:1;padding:10px;border-radius:8px;font-weight:700;background:#e4e6eb;border:none;"><i class="fa-brands fa-facebook-messenger"></i> Message</button>';
actions.parentNode.insertBefore(va,actions.nextSibling);
} else if(visitor) visitor.style.display='flex';

if(!banner){
var b=document.createElement('div');
b.id='viewAsBanner';
b.style.cssText='position:sticky;top:0;z-index:1000;background:var(--primary);color:#000;padding:10px 16px;display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:14px;';
b.innerHTML='<span><i class="fa-solid fa-eye"></i> Viewing as Public</span><button onclick="window.toggleViewAs(false)" style="background:#000;color:#fff;border:none;padding:6px 14px;border-radius:6px;font-size:12px;">Exit</button>';
document.querySelector('#profileModal .modal-card').prepend(b);
}
} else {
if(actions) actions.style.display='flex';
if(coverEdit) coverEdit.style.display='flex';
if(avatarEdit) avatarEdit.style.display='flex';
if(btnMore) btnMore.style.display='flex';
if(visitor) visitor.style.display='none';
if(banner) banner.remove();
}
};

// ২. মেনুতে অপশন যুক্ত করা
document.addEventListener('DOMContentLoaded',()=>{
var btnMore=$('btnMoreProfile');
if(btnMore){
var orig=btnMore.onclick;
btnMore.onclick=(e)=>{
e.stopPropagation();
if(orig) orig(e);
var menu=$('nxMoreMenu');
if(menu && !menu.querySelector('#viewAsBtn')){
var b=document.createElement('button');
b.id='viewAsBtn';
b.innerHTML='<i class="fa-solid fa-eye"></i> View As';
b.style.cssText='width:100%;padding:10px;text-align:left;font-size:14px;font-weight:600;border-radius:8px;cursor:pointer;';
b.onclick=()=>{ window.toggleViewAs(true); menu.remove(); };
menu.prepend(b);
}
};
}
});
})();

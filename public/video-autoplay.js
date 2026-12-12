(function(){
if(window.__nxVA21)return; window.__nxVA21=true;
var currentPlaying=null;

function enhanceVideo(video){
if(video.dataset.nxEnhanced)return;
video.dataset.nxEnhanced='1';
video.setAttribute('playsinline',''); video.setAttribute('webkit-playsinline','');
video.setAttribute('preload','metadata'); video.loop=true;
video.muted=true; // ব্রাউজার পলিসির জন্য শুরুতে মিউট

var parent=video.parentNode;
if(parent && !parent.classList.contains('nx-video-wrap')){
parent.classList.add('nx-video-wrap'); parent.style.position='relative';
var btn=document.createElement('button');
btn.className='nx-unmute-btn';
btn.innerHTML='<i class="fa-solid fa-volume-xmark"></i>';
btn.style.cssText='position:absolute;top:10px;right:10px;width:36px;height:36px;border-radius:50%;background:rgba(0,0,0,0.6);color:#fff;z-index:10;border:none;display:flex;align-items:center;justify-content:center;cursor:pointer;';
btn.onclick=(e)=>{
e.preventDefault();e.stopPropagation();
video.muted=!video.muted;
btn.innerHTML=video.muted?'<i class="fa-solid fa-volume-xmark"></i>':'<i class="fa-solid fa-volume-high"></i>';
if(!video.muted) video.play();
};
parent.appendChild(btn);
}
}

function scan(){ document.querySelectorAll('video').forEach(enhanceVideo); }

var observer=new IntersectionObserver((entries)=>{
entries.forEach(e=>{
var v=e.target;
if(e.isIntersecting && e.intersectionRatio>=0.5){
if(currentPlaying && currentPlaying!==v) currentPlaying.pause();
v.play().then(()=>{currentPlaying=v;}).catch(()=>{});
} else {
v.pause();
}
});
},{threshold:0.5});

function setupObserver(){ document.querySelectorAll('video').forEach(v=>{ enhanceVideo(v); observer.observe(v); }); }
setTimeout(setupObserver,1000); setTimeout(setupObserver,3000);
new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});
})();

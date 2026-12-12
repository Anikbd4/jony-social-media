(function(){
if(window.__nxSM18)return; window.__nxSM18=true;
var THRESHOLD=180;

function makeBtn(el){
var b=document.createElement('button');
b.type='button';b.className='nx-smx';b.textContent='See more';
b.style.cssText='background:none;border:none;color:var(--text-secondary);font-weight:700;cursor:pointer;padding:4px 0;font-size:13px;';
b.onclick=function(e){
e.preventDefault();e.stopPropagation();
var expanded=el.classList.toggle('nx-expanded');
b.textContent=expanded?'See less':'See more';
};
return b;
}

function process(el){
if(!el || el.classList.contains('nx-expanded')) return;
var hadClass=el.classList.contains('nx-truncate');
if(hadClass) el.classList.remove('nx-truncate');
void el.offsetHeight;
var natural=el.scrollHeight;

if(natural>THRESHOLD){
el.classList.add('nx-truncate');
if(!el.nextElementSibling || !el.nextElementSibling.classList.contains('nx-smx')){
el.parentNode.insertBefore(makeBtn(el),el.nextSibling);
}
} else {
if(hadClass) el.classList.add('nx-truncate');
else el.classList.remove('nx-truncate');
if(el.nextElementSibling && el.nextElementSibling.classList.contains('nx-smx')) el.nextElementSibling.remove();
}
}

function scan(){ document.querySelectorAll('.post-text').forEach(process); }
setTimeout(scan,500); setTimeout(scan,1500);
new MutationObserver(()=>setTimeout(scan,200)).observe(document.getElementById('feed'),{childList:true,subtree:true});
})();

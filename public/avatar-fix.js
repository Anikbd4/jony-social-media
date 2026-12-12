(function () {
'use strict';
var GRADIENTS = ['linear-gradient(135deg,#facc15,#eab308)','linear-gradient(135deg,#fde047,#facc15)','linear-gradient(135deg,#eab308,#ca8a04)','linear-gradient(135deg,#ca8a04,#a16207)','linear-gradient(135deg,#1f1f1f,#0a0a0a)'];
function hashName(n) { var h=0,s=String(n||'U'); for(var i=0;i<s.length;i++){h=((h<<5)-h)+s.charCodeAt(i);h=h&h;} return Math.abs(h)%GRADIENTS.length; }
function firstLetter(n) { var s=String(n||'User').trim(); for(var i=0;i<s.length;i++){var c=s.charAt(i);if(/[A-Za-z\u0980-\u09FF\u0600-\u06FF]/.test(c)) return c.toUpperCase();} return 'U'; }

function attachToImg(img) {
if (!img || img.dataset.nxAvh) return;
if (!img.src || img.src.indexOf('data:') === 0) return;
img.dataset.nxAvh = '1';
img.addEventListener('error', function () {
var name = 'User';
var ctx = img.closest('.post-header, .friend-card, .inbox-item, .user-menu-header');
if (ctx) { var h = ctx.querySelector('h4, h3'); if (h && h.textContent.trim()) name = h.textContent.trim(); }
var grad = GRADIENTS[hashName(name)];
var letter = firstLetter(name);
var parent = img.parentNode;
if (parent) {
parent.style.background = grad;
parent.innerHTML = '<span style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#000;font-weight:800;font-size:16px;border-radius:50%;">'+letter+'</span>';
}
}, { once: true });
}
function scan() { document.querySelectorAll('img').forEach(attachToImg); }
scan();
setTimeout(scan, 1000);
setTimeout(scan, 3000);
new MutationObserver(scan).observe(document.body, {childList:true, subtree:true});
})();

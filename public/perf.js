(function(){
'use strict';
if(window.__qevonPerf) return;
window.__qevonPerf = true;

// ১. লেজি লোডিং (ছবি ধীরে লোড হবে, যা ডাটা বাঁচায়)
function addLazyLoad(root) {
try {
var imgs = (root || document).querySelectorAll('img:not([loading])');
imgs.forEach(function(img) {
if (!img.src || img.src.indexOf('data:') === 0) return;
img.loading = 'lazy'; img.decoding = 'async';
});
} catch(e){}
}

// ২. ভিডিও প্লে/পজ ট্র্যাকিং এরর হ্যান্ডলিং
function optimize() { addLazyLoad(); }

// ৩. পেজ লোড হলে অপ্টিমাইজ করা
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', function(){
requestAnimationFrame(optimize);
setTimeout(optimize, 500); setTimeout(optimize, 1500);
});
} else {
requestAnimationFrame(optimize);
setTimeout(optimize, 500); setTimeout(optimize, 1500);
}

// ৪. নতুন পোস্ট আসলে আবার অপ্টিমাইজ করা
var observer = new MutationObserver(function(){
setTimeout(optimize, 400);
});
setTimeout(function(){
var feed = document.getElementById('feed');
if(feed) observer.observe(feed, {childList: true, subtree: false});
}, 1500);

// ৫. মোবাইলের নিচের নেভিগেশন বারের সঠিক উচ্চতা সেট করা
function syncBottomPadding(){
var nav = document.querySelector('.bottom-nav');
if (!nav) return;
var navH = nav.offsetHeight;
if (navH < 20) return;
document.body.style.setProperty('padding-bottom', navH + 'px', 'important');
}
syncBottomPadding();
setTimeout(syncBottomPadding, 1000);
window.addEventListener('resize', syncBottomPadding);
})();

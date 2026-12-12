(function(){'use strict';
var editContext=null,deleteContext=null,bound=false;
function $(id){return document.getElementById(id);}

function inject(){
if($('nxMsgModalsRoot'))return;
var root=document.createElement('div');root.id='nxMsgModalsRoot';
root.innerHTML=`
<div id="nxEditModal" class="nx-modal hidden" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;">
<div style="background:var(--card-solid);border-radius:16px;padding:20px;width:90%;max-width:400px;">
<h3 style="margin-bottom:12px;font-size:16px;">Edit message</h3>
<textarea id="nxEditText" style="width:100%;height:80px;border-radius:10px;border:1px solid var(--border);background:var(--bg);padding:10px;outline:none;color:var(--text);resize:none;"></textarea>
<div style="display:flex;gap:10px;margin-top:16px;">
<button id="nxEditCancel" style="flex:1;padding:10px;background:var(--bg);border-radius:8px;font-weight:700;">Cancel</button>
<button id="nxEditSave" style="flex:1;padding:10px;background:var(--primary);border-radius:8px;font-weight:700;">Save</button>
</div>
</div>
</div>
<div id="nxDeleteModal" class="nx-modal hidden" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;">
<div style="background:var(--card-solid);border-radius:16px;padding:20px;width:90%;max-width:400px;text-align:center;">
<h3 style="margin-bottom:12px;font-size:16px;color:var(--danger);">Delete message?</h3>
<p style="font-size:14px;color:var(--text-secondary);margin-bottom:16px;">This cannot be undone.</p>
<div style="display:flex;gap:10px;">
<button id="nxDeleteCancel" style="flex:1;padding:10px;background:var(--bg);border-radius:8px;font-weight:700;">Cancel</button>
<button id="nxDeleteConfirm" style="flex:1;padding:10px;background:var(--danger);color:#fff;border-radius:8px;font-weight:700;">Delete</button>
</div>
</div>
</div>`;
document.body.appendChild(root);
bind();
}

function bind(){
if(bound)return;bound=true;
$('nxEditCancel').onclick=closeEdit;
$('nxEditSave').onclick=performSaveEdit;
$('nxDeleteCancel').onclick=closeDelete;
$('nxDeleteConfirm').onclick=performDelete;
}

function openEditModal(t,onSave){inject();var m=$('nxEditModal'),ta=$('nxEditText');if(!m||!ta)return;ta.value=t||'';editContext=onSave;m.classList.remove('hidden');setTimeout(()=>ta.focus(),100);}
function closeEdit(){var m=$('nxEditModal');if(m)m.classList.add('hidden');editContext=null;}
function performSaveEdit(){var ta=$('nxEditText');if(!ta)return;var v=ta.value.trim();if(!v)return;var ctx=editContext;closeEdit();if(typeof ctx==='function')ctx(v);}

function openDeleteModal(html,onConfirm){inject();var m=$('nxDeleteModal');if(!m)return;deleteContext=onConfirm;m.classList.remove('hidden');}
function closeDelete(){var m=$('nxDeleteModal');if(m)m.classList.add('hidden');deleteContext=null;}
function performDelete(){var ctx=deleteContext;closeDelete();if(typeof ctx==='function')ctx();}

window.__nxMsgModals={openEdit:openEditModal,openDelete:openDeleteModal};
})();

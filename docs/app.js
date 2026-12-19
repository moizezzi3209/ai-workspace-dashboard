const $ = id => document.getElementById(id);
let state = {profiles:[],projects:[],chats:[],agents:[]}, selected = 'personal', firstLoad=true;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const profile = () => state.profiles.find(p=>p.id===selected);
const matchesQuery = (fields,q) => {
  const text=fields.join(' ').toLocaleLowerCase();
  return q.split(/\s+/).every(word=>text.includes(word));
};
let toastTimer;
function toast(message){$('toast').textContent=message;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',4200)}
async function api(route, data){
  if(window.pagesApi)return window.pagesApi(route,data===undefined?undefined:{profile:selected,...data});
  const response=await fetch('/api/'+route,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:selected,...data})});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Action failed.');
  return result;
}
async function refresh(){
  state=await api('state');
  if(!profile())selected=state.profiles[0].id;
  if(firstLoad&&state.profiles.some(p=>p.id==='inbox')&&state.chats.some(c=>c.profile==='inbox'))selected='inbox';
  firstLoad=false;
  render();
}
function modal(title,html){
  $('modalTitle').textContent=title;$('modalBody').innerHTML=html;
  if(!$('modal').open)$('modal').showModal();
}
function close(){ $('modal').close(); }
$('closeModal').onclick=close;
function submit(handler){
  $('modalBody').querySelector('form').onsubmit=async e=>{
    e.preventDefault();
    const form=e.currentTarget, button=form.querySelector('[type=submit]');
    if(button)button.disabled=true;
    try{await handler(Object.fromEntries(new FormData(form)),form)}catch(err){toast(err.message)}finally{if(button)button.disabled=false}
  };
}
const buttons = (label='Save') => '<div class="modal-buttons"><button type="submit" class="primary">'+label+'</button></div>';
const option = (v,selectedValue) => '<option value="'+esc(v)+'" '+(v===selectedValue?'selected':'')+'>'+esc(v)+'</option>';
const providers=['ChatGPT','Claude','Gemini'];
function render(){
  if(window.pagesApi){
    $('scan').hidden=true;
    $('subtitle').textContent='Your browser-based workspace. Entries are stored in this browser.';
    document.querySelector('footer').textContent='GitHub Pages · Browser storage · Folder scanning and agent launches require the Windows app.';
  }
  if($('syncStatus'))$('syncStatus').textContent=state.sync?.message||(window.pagesApi?'Link a snapshot from the Windows app to refresh this workspace.':'');
  $('profiles').innerHTML=state.profiles.map(p=>'<button class="profile '+(p.id===selected?'active':'')+'" data-id="'+esc(p.id)+'"><span class="dot '+(p.id==='work'?'work':'')+'"></span>'+esc(p.name)+'</button>').join('');
  $('profiles').querySelectorAll('button').forEach(b=>b.onclick=()=>{selected=b.dataset.id;$('search').value='';render()});
  $('heading').textContent=profile().name+' workspace';
  $('subtitle').textContent='Your conversations and coding projects, in one place.';
  const icons=['G','C','✦'];
  $('providers').innerHTML=providers.map((p,i)=>'<button class="provider" data-provider="'+p+'"><span class="badge '+['gpt','claude','gemini'][i]+'">'+icons[i]+'</span><span><strong>'+p+'</strong><small>Open in browser</small></span><span class="arrow">↗</span></button>').join('');
  $('providers').querySelectorAll('button').forEach(b=>b.onclick=()=>act(async()=>{await api('launch',{provider:b.dataset.provider});toast(profile().executable?'Opening configured browser.':'Opening default browser. Configure a browser profile in settings for account selection.')}));
  renderLists();
}
async function act(fn){try{await fn()}catch(err){toast(err.message)}}
function renderLists(){
  const q=$('search').value.trim().toLowerCase();
  renderCrossResults(q);
  const projects=state.projects.filter(p=>p.profile===selected);
  const chats=state.chats.filter(c=>c.profile===selected);
  $('projectCount').textContent=projects.length;$('chatCount').textContent=chats.length;
  const ps=projects.filter(p=>matchesQuery([p.name,p.path,p.agent,p.notes],q));
  const cs=chats.filter(c=>matchesQuery([c.title,c.body,c.provider],q));
  $('projects').innerHTML=ps.length?'<div class="cards">'+ps.map(p=>'<div class="card"><div class="card-info"><strong>'+esc(p.name)+'</strong><small>'+esc(p.path)+'</small><span class="tag">'+esc(p.agent)+'</span></div><div class="card-actions"><button class="secondary" data-action="agent" data-id="'+p.id+'">Open agent</button><button class="secondary" data-action="folder" data-id="'+p.id+'">Folder</button><button class="icon" data-action="edit" data-id="'+p.id+'">Edit</button><button class="icon" data-action="delete" data-id="'+p.id+'">×</button></div></div>').join('')+'</div>':'<div class="empty"><strong>'+(q?'No matching projects':'No projects added yet')+'</strong>Find Git projects in a folder or add an existing project manually.</div>';
  $('chats').innerHTML=cs.length?'<div class="cards">'+cs.map(c=>'<div class="card"><div class="card-info"><strong>'+esc(c.title)+'</strong><small>'+esc(c.updated?.slice(0,10))+'</small><span class="tag">'+esc(c.provider)+'</span></div><div class="card-actions"><button class="secondary" data-action="read" data-id="'+c.id+'">Read</button><button class="icon" data-action="delete" data-id="'+c.id+'">×</button></div></div>').join('')+'</div>':'<div class="empty"><strong>'+(q?'No matching conversations':'Your library is ready')+'</strong>Import a chat export or add a conversation manually to make it searchable.</div>';
  $('projects').querySelectorAll('.card').forEach(card=>{
    const id=card.querySelector('[data-id]')?.dataset.id;
    if(id)card.querySelector('.card-actions').insertAdjacentHTML('beforeend','<button class="icon" data-action="move" data-id="'+id+'">Move</button>');
  });
  $('projects').querySelectorAll('button').forEach(b=>b.onclick=()=>act(async()=>{
    const p=projects.find(x=>x.id===b.dataset.id);
    if(b.dataset.action==='folder')await api('open-folder',{path:p.path});
    if(b.dataset.action==='agent')await api('open-agent',{path:p.path,agent:p.agent});
    if(b.dataset.action==='edit')projectForm(p);
    if(b.dataset.action==='move')moveItem('project',p.id);
    if(b.dataset.action==='delete')await remove('project',p.id,p.name);
  }));
  $('chats').querySelectorAll('.card').forEach(card=>{
    const id=card.querySelector('[data-id]')?.dataset.id;
    if(id)card.querySelector('.card-actions').insertAdjacentHTML('beforeend','<button class="icon" data-action="move" data-id="'+id+'">Move</button>');
  });
  $('chats').querySelectorAll('button').forEach(b=>b.onclick=()=>act(async()=>{
    const c=chats.find(x=>x.id===b.dataset.id);
    if(b.dataset.action==='read')readChat(c);
    else if(b.dataset.action==='move')moveItem('chat',c.id);
    else await remove('chat',c.id,c.title);
  }));
}
function moveItem(type,id){
  modal('Move to workspace','<form><label>Destination<select name="target">'+state.profiles.filter(p=>p.id!==selected).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label>'+buttons('Move')+'</form>');
  submit(async data=>{await api('move',{type,id,target:data.target});close();await refresh();toast('Moved to workspace.')});
}
function exportWorkspace(){
  const snapshot={format:'ai-workspace-v1',name:profile().name,projects:state.projects.filter(p=>p.profile===selected),chats:state.chats.filter(c=>c.profile===selected)};
  const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='ai-workspace-'+selected+'.json';a.click();URL.revokeObjectURL(url);
}
$('transfer').onclick=exportWorkspace;
$('syncLocal').onclick=()=>act(async()=>{
  $('syncLocal').disabled=true;
  try{const r=await api('sync',{});await refresh();toast(r.message+(r.added!==undefined?' · '+r.added+' added, '+r.updated+' updated':''));}
  finally{$('syncLocal').disabled=false}
});
document.getElementById('importWorkspace').onclick=()=>{
  const input=document.createElement('input');input.type='file';input.accept='.json';
  input.onchange=()=>act(async()=>{
    const file=input.files[0];if(!file)return;
    const snapshot=JSON.parse(await file.text());
    if(snapshot.format!=='ai-workspace-v1')throw Error('Choose an AI Workspace export.');
    const result=await api('snapshot',{snapshot});await refresh();toast(result.count+' entries imported into '+profile().name+'.');
  });
  input.click();
};
function renderCrossResults(q){
  const el=$('crossResults');
  el.hidden=!q||!$('allSearch').checked;
  if(el.hidden)return;
  const matches=[
    ...state.projects.filter(p=>matchesQuery([p.name,p.path,p.agent,p.notes],q)).map(p=>({profile:p.profile,title:p.name,kind:'Project'})),
    ...state.chats.filter(c=>matchesQuery([c.title,c.body,c.provider],q)).map(c=>({profile:c.profile,title:c.title,kind:c.provider}))
  ];
  el.innerHTML='<div class="section-title"><div><div class="eyebrow">ALL WORKSPACES</div><h2>Search results</h2></div></div>'+
    (matches.length?'<div class="cards">'+matches.slice(0,100).map(m=>'<div class="card"><div class="card-info"><strong>'+esc(m.title)+'</strong><small>'+esc(state.profiles.find(p=>p.id===m.profile)?.name)+' · '+esc(m.kind)+'</small></div><button class="secondary" data-profile="'+esc(m.profile)+'">Open workspace</button></div>').join('')+'</div>':'<div class="empty">No matching records.</div>');
  el.querySelectorAll('button').forEach(b=>b.onclick=()=>{selected=b.dataset.profile;$('allSearch').checked=false;render()});
}
async function remove(type,id,name){
  if(!confirm('Remove "'+name+'" from this dashboard? The original file or chat will remain.'))return;
  await api('delete',{type,id});await refresh();toast('Removed from dashboard.');
}
function readChat(c){
  modal(c.title,'<p class="hint">'+esc(c.provider)+' · '+esc(c.updated)+'</p><div class="body-text">'+esc(c.body)+'</div>'+(c.url?'<div class="modal-buttons"><a class="secondary" href="'+esc(c.url)+'" target="_blank" rel="noopener">Original chat ↗</a></div>':''));
}
function profileForm(p){
  if(window.pagesApi){
    modal(p?'Workspace settings':'Add workspace','<form><label>Name<input name="name" required value="'+esc(p?.name||'')+'"></label><p class="hint">Website sign-ins are managed by your browser.</p>'+buttons()+'</form>');
    submit(async data=>{await api('profile',{...data,profile:p?.id||''});close();await refresh();toast('Workspace saved.')});
    return;
  }
  modal(p?'Workspace settings':'Add workspace','<form><label>Name<input name="name" required value="'+esc(p?.name||'')+'"></label><label>Browser<select name="browser">'+['Default','Chrome','Edge','Firefox','Other'].map(v=>option(v,p?.browser||'Default')).join('')+'</select></label><label>Browser executable path<input name="executable" placeholder="C:\\Program Files\\...\\firefox.exe" value="'+esc(p?.executable||'')+'"></label><label>Browser profile identifier<input name="directory" placeholder="Firefox profile name or Chrome Profile 1" value="'+esc(p?.directory||'')+'"></label><p class="hint">Enter your existing browser executable and profile identifier to launch that identity. Leave the executable blank to use the default browser. Desktop agent logins remain independent.</p>'+buttons()+'</form>');
  submit(async data=>{await api('profile',{...data,profile:p?.id||''});close();await refresh();toast('Workspace saved.')});
}
$('settings').onclick=()=>profileForm(profile());
$('newProfile').onclick=()=>profileForm(null);
function projectForm(p){
  modal(p?'Edit project':'Add project','<form><label>Project name<input name="name" required value="'+esc(p?.name||'')+'"></label><label>Local folder path<input name="path" required value="'+esc(p?.path||'')+'" '+(p?'readonly':'')+'></label><label>Agent<select name="agent">'+state.agents.map(v=>option(v,p?.agent||'Codex')).join('')+'</select></label><label>Notes / next steps<textarea name="notes">'+esc(p?.notes||'')+'</textarea></label>'+buttons()+'</form>');
  submit(async data=>{await api('project',{...data,id:p?.id});close();await refresh();toast('Project saved.')});
}
$('addProject').onclick=()=>projectForm();
$('scan').onclick=()=>{
  modal('Find Git projects','<form><label>Folder to scan<input name="path" required placeholder="C:\\Users\\Admin\\Documents\\GitHub"></label><p class="hint">Scans up to three folder levels for Git repositories. Choose a folder belonging to the current workspace.</p>'+buttons('Scan folder')+'</form>');
  submit(async data=>{
    const result=await api('scan',data);
    if(!result.paths.length){toast('No Git repositories found in this folder.');return}
    modal('Choose projects','<form><div class="result-list">'+result.paths.map((path,i)=>'<label><input type="checkbox" name="p'+i+'" checked>'+esc(path)+'</label>').join('')+'</div><label>Default agent<select name="agent">'+state.agents.map(v=>option(v,'Other')).join('')+'</select></label>'+buttons('Add selected')+'</form>');
    submit(async values=>{let n=0;for(let i=0;i<result.paths.length;i++){if(values['p'+i]){const path=result.paths[i];if(!state.projects.some(p=>p.profile===selected&&p.path===path)){await api('project',{path,agent:values.agent});n++}}}close();await refresh();toast(n+' projects added.')});
  });
};
function providerSelect(){return '<label>Source<select name="provider">'+[...providers,'Codex','Claude Code','Antigravity','Other'].map(v=>option(v,'ChatGPT')).join('')+'</select></label>'}
$('addChat').onclick=()=>{
  modal('Add conversation','<form><label>Title<input name="title" required></label>'+providerSelect()+'<label>Original chat link (optional)<input name="url" type="url" placeholder="https://"></label><label>Conversation text<textarea name="body" required rows="7"></textarea></label>'+buttons()+'</form>');
  submit(async data=>{await api('chat',data);close();await refresh();toast('Conversation saved.')});
};
$('importChat').onclick=()=>{
  modal('Import conversations','<form>'+providerSelect()+'<label>Export file<input type="file" name="file" accept=".json,.txt,.md" required></label><p class="hint">Supports common ChatGPT and Claude JSON exports and plain text or Markdown. For other formats, paste text using Add chat. Import into the correct workspace.</p>'+buttons('Import')+'</form>');
  submit(async(data,form)=>{
    const file=form.elements.file.files[0];
    if(file.size>60*1024*1024)throw new Error('Choose a file smaller than 60 MB.');
    const result=await api('import',{provider:data.provider,filename:file.name,content:await file.text()});
    close();await refresh();toast(result.count+' conversations imported.');
  });
};
$('search').oninput=renderLists;
$('allSearch').onchange=renderLists;
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!$('modal').open)$('search').focus()}});
if(location.protocol==='file:'){
  $('startupNotice').hidden=false;
  $('heading').textContent='Start the dashboard';
  $('subtitle').textContent='The local server is needed to load your workspaces.';
  document.querySelectorAll('button,input').forEach(el=>el.disabled=true);
}else{
  refresh().catch(err=>toast(err.message));
  if(!window.pagesApi)setInterval(()=>refresh().catch(()=>{}),30000);
}

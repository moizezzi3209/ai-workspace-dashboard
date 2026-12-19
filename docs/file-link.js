// Optional one-way refresh from files explicitly selected in this browser.
(() => {
  const status = () => document.getElementById('syncStatus');
  const linkButton = document.getElementById('linkSnapshot');
  const reconnect = document.createElement('button');
  reconnect.className='secondary';reconnect.textContent='Reconnect files';reconnect.hidden=true;
  linkButton.after(reconnect);
  let database, links=[];
  function openDatabase(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('ai-workspace-file-links',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('links',{keyPath:'profile'});
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  }
  function store(method,value){
    return new Promise((resolve,reject)=>{
      const tx=database.transaction('links',method==='getAll'?'readonly':'readwrite');
      const req=tx.objectStore('links')[method](...(value===undefined?[]:[value]));
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function update(link,ask=false){
    let permission=await link.handle.queryPermission({mode:'read'});
    if(permission!=='granted'&&ask)permission=await link.handle.requestPermission({mode:'read'});
    if(permission!=='granted'){reconnect.hidden=false;return false}
    const file=await link.handle.getFile();
    if(file.lastModified===link.modified&&file.size===link.size)return true;
    const snapshot=JSON.parse(await file.text());
    if(snapshot.format!=='ai-workspace-v1')throw Error('Choose a snapshot created by the Windows app.');
    await api('snapshot',{profile:link.profile,snapshot,linked:true});
    link.modified=file.lastModified;link.size=file.size;
    await store('put',link);
    await refresh();
    status().textContent='Linked local snapshots · Last refreshed '+new Date().toLocaleTimeString();
    return true;
  }
  async function poll(){
    for(const link of links){
      try{await update(link)}catch(err){status().textContent='Snapshot refresh failed: '+err.message}
    }
  }
  linkButton.onclick=async()=>{
    try{
      if(!window.showOpenFilePicker)throw Error('File linking requires Chrome or Edge. Use Import workspace instead.');
      const [handle]=await window.showOpenFilePicker({types:[{description:'Workspace snapshot',accept:{'application/json':['.json']}}]});
      const snapshot=JSON.parse(await (await handle.getFile()).text());
      if(snapshot.format!=='ai-workspace-v1'||!snapshot.workspaceId)throw Error('Choose a file from the Windows app’s data/snapshots folder.');
      if(!database)database=await openDatabase();
      let target=state.profiles.find(p=>p.id===snapshot.workspaceId||p.name===snapshot.name);
      if(!target){
        await api('profile',{profile:'',name:snapshot.name||'Local inbox'});
        await refresh();
        target=state.profiles.find(p=>p.name===snapshot.name);
      }
      if(!target)throw Error('Could not create the matching workspace.');
      const link={profile:target.id,handle};
      await update(link,true);
      links=links.filter(x=>x.profile!==target.id);links.push(link);
      selected=target.id;render();
      status().textContent='Linked to '+target.name+' · Refreshes while this page is open.';
      toast('Local snapshot linked.');
    }catch(err){if(err.name!=='AbortError')toast(err.message)}
  };
  reconnect.onclick=async()=>{
    reconnect.hidden=true;
    for(const link of links){try{await update(link,true)}catch(err){toast(err.message)}}
  };
  (async()=>{
    try{
      database=await openDatabase();links=await store('getAll');
      await poll();setInterval(poll,30000);
    }catch{ /* Manual import remains available. */ }
  })();
})();

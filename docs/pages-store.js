// GitHub Pages mode stores only entries made in this browser.
(() => {
  const key='ai-workspace-pages-v1';
  const agents=['Codex','Claude Code','Antigravity','Gemini CLI','VS Code','Other'];
  const urls={ChatGPT:'https://chatgpt.com/',Claude:'https://claude.ai/',Gemini:'https://gemini.google.com/'};
  const initial=()=>({profiles:[{id:'personal',name:'Personal'},{id:'work',name:'Work'}],projects:[],chats:[],agents});
  const id=()=>crypto.randomUUID().replaceAll('-','');
  const stamp=()=>new Date().toISOString();
  function imported(filename,content){
    if(!filename.toLowerCase().endsWith('.json'))return [{title:filename.replace(/\.[^.]+$/,''),body:content,updated:stamp()}];
    let data=JSON.parse(content);
    if(!Array.isArray(data))data=data.conversations||data.chats||[data];
    const result=[];
    for(const item of data){
      if(!item||typeof item!=='object')continue;
      let messages=[];
      if(item.mapping){
        const nodes=Object.values(item.mapping).map(n=>n.message).filter(Boolean).sort((a,b)=>(a.create_time||0)-(b.create_time||0));
        messages=nodes.map(m=>(m.author?.role||'message')+': '+(m.content?.parts||[]).map(p=>typeof p==='string'?p:JSON.stringify(p)).join('\n'));
      }else{
        messages=(item.chat_messages||item.messages||[]).map(m=>(m.sender||m.role||'message')+': '+(typeof (m.text||m.content)==='string'?(m.text||m.content):JSON.stringify(m.text||m.content||'')));
      }
      if(messages.length)result.push({title:item.title||item.name||filename,body:messages.join('\n\n'),updated:typeof item.update_time==='number'?new Date(item.update_time*1000).toISOString():(item.updated_at||item.created_at||stamp())});
    }
    if(!result.length)throw Error('No supported messages found. Use a text export or add a chat manually.');
    return result;
  }
  window.pagesApi=async(route,data)=>{
    let state;
    try{state=JSON.parse(localStorage.getItem(key))||initial()}catch{state=initial()}
    if(route==='state')return state;
    let result={ok:true};
    const p=data?.profile;
    if(route==='profile'){
      if(!data.name?.trim())throw Error('Enter a workspace name.');
      if(p){const row=state.profiles.find(x=>x.id===p);if(!row)throw Error('Workspace not found.');row.name=data.name.trim()}
      else state.profiles.push({id:id(),name:data.name.trim()});
    }else{
      if(!state.profiles.some(x=>x.id===p))throw Error('Workspace not found.');
      if(route==='launch'){
        if(!urls[data.provider])throw Error('Unknown service.');
        window.open(urls[data.provider],'_blank','noopener');
        return result;
      }else if(route==='project'){
        if(!data.path?.trim())throw Error('Enter a project folder path.');
        const row={id:data.id||id(),profile:p,name:data.name||data.path.split(/[\\/]/).pop(),path:data.path,agent:data.agent||'Other',notes:data.notes||'',updated:stamp()};
        const index=state.projects.findIndex(x=>x.id===row.id||(x.profile===p&&x.path===row.path));
        if(index<0)state.projects.unshift(row);else state.projects[index]=row;
      }else if(route==='chat'){
        if(!data.title?.trim()||!data.body?.trim())throw Error('Enter a title and conversation text.');
        if(data.url&&!/^https?:\/\//i.test(data.url))throw Error('Use an http or https link.');
        state.chats.unshift({id:id(),profile:p,provider:data.provider,title:data.title,body:data.body,url:data.url||'',updated:stamp()});
      }else if(route==='import'){
        const items=imported(data.filename,data.content);
        state.chats.unshift(...items.map(x=>({...x,id:id(),profile:p,provider:data.provider,url:''})));
        result={count:items.length};
      }else if(route==='delete'){
        const table=data.type==='chat'?'chats':'projects';
        state[table]=state[table].filter(x=>x.id!==data.id||x.profile!==p);
      }else if(route==='move'){
        if(!state.profiles.some(x=>x.id===data.target))throw Error('Workspace not found.');
        const table=data.type==='chat'?'chats':'projects';
        const row=state[table].find(x=>x.id===data.id&&x.profile===p);
        if(row)row.profile=data.target;
      }else if(route==='snapshot'){
        const snap=data.snapshot;
        if(snap?.format!=='ai-workspace-v1'||!Array.isArray(snap.chats)||!Array.isArray(snap.projects))throw Error('Invalid workspace export.');
        const source=data.linked?(snap.workspaceId||snap.name||'local'):null;
        if(source){
          for(const table of ['chats','projects'])state[table]=state[table].filter(x=>!(x.profile===p&&x.linkedSource===source));
        }
        let count=0;
        for(const table of ['chats','projects']){
          for(const item of snap[table]){
            if(!item||typeof item.id!=='string')continue;
            const row={...item,id:p+'-'+item.id,profile:p,...(source?{linkedSource:source}:{})};
            const index=state[table].findIndex(x=>x.id===row.id);
            if(index<0)state[table].push(row);else state[table][index]=row;
            count++;
          }
        }
        result={count};
      }else throw Error('This action requires the Windows app.');
    }
    try{localStorage.setItem(key,JSON.stringify(state))}catch{throw Error('Browser storage is full. Import a smaller file.')}
    return result;
  };
})();

(() => {
  'use strict';
  const cfg = window.LINKORA_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const DB_NAME = 'linkora-db', STORE = 'links', HEADERS = ['id','url','title','domain','category','note','favorite','createdAt','updatedAt','deleted'];
  let db, links = [], tokenClient, accessToken = null, filter = 'all', toastTimer;
  const toast = (msg) => { const el=$('toast'); el.textContent=msg; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2600); };
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const openDB = () => new Promise((resolve,reject)=>{ const req=indexedDB.open(DB_NAME,1); req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'id'}); req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); });
  const allLocal = () => new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const putLocal = (item) => new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readwrite').objectStore(STORE).put(item);r.onsuccess=resolve;r.onerror=()=>reject(r.error);});
  const escapeHTML = (s='') => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalizeUrl = (raw) => { const u=new URL(raw); if(!['http:','https:'].includes(u.protocol)) throw Error('শুধু HTTP/HTTPS URL ব্যবহার করুন'); return u.href; };
  const getMeta = async (url) => { const u=new URL(url); return {domain:u.hostname.replace(/^www\./,''),title:u.hostname.replace(/^www\./,'')}; };
  const setStatus = (online) => { $('connection').classList.toggle('online',online); $('connection').innerHTML=`<i></i> ${online?'Online':'Offline-ready'}`; };
  const render = () => {
    const q=$('searchInput').value.trim().toLowerCase(), cat=$('categoryFilter').value;
    const active=links.filter(x=>!x.deleted).filter(x=>filter!=='favorites'||x.favorite).filter(x=>!cat||x.category===cat).filter(x=>!q||[x.title,x.url,x.domain,x.category,x.note].join(' ').toLowerCase().includes(q)).sort((a,b)=>b.updatedAt-a.updatedAt);
    $('totalCount').textContent=links.filter(x=>!x.deleted).length;
    const cats=[...new Set(links.filter(x=>!x.deleted).map(x=>x.category).filter(Boolean))].sort(); const old=$('categoryFilter').value;
    $('categoryFilter').innerHTML='<option value="">All categories</option>'+cats.map(c=>`<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join(''); $('categoryFilter').value=cats.includes(old)?old:'';
    $('linksGrid').innerHTML=active.length?active.map(x=>`<article class="link-card"><div class="card-top"><div class="favicon"><img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(x.domain)}&sz=64" alt="" onerror="this.remove();this.parentElement.textContent='${escapeHTML((x.domain||'L').charAt(0).toUpperCase())}'" /></div><div style="min-width:0;flex:1"><div class="card-title" title="${escapeHTML(x.title)}">${escapeHTML(x.title||x.domain)}</div><div class="domain">${escapeHTML(x.domain)}</div></div></div><p class="card-note">${escapeHTML(x.note||'No note added yet.')}</p><div class="card-bottom"><span class="category">${escapeHTML(x.category||'Uncategorized')}</span><div class="card-actions"><button class="icon-btn ${x.favorite?'fav':''}" data-act="fav" data-id="${x.id}" title="Favorite">★</button><button class="icon-btn" data-act="edit" data-id="${x.id}" title="Edit">✎</button><button class="icon-btn" data-act="open" data-id="${x.id}" title="Open">↗</button><button class="icon-btn" data-act="delete" data-id="${x.id}" title="Delete">⌫</button></div></div></article>`).join(''):'<div class="empty glass"><div>✧</div><h3>কোনো লিংক পাওয়া যায়নি</h3><p>Search বা filter পরিবর্তন করে দেখুন।</p></div>';
  };
  const connectGoogle = () => {
    if(!cfg.GOOGLE_CLIENT_ID||cfg.GOOGLE_CLIENT_ID.includes('PASTE_')) return toast('প্রথমে config.js-এ Google OAuth Client ID বসান।');
    if(!window.google?.accounts?.oauth2) return toast('Google sign-in library লোড হয়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
    tokenClient=google.accounts.oauth2.initTokenClient({client_id:cfg.GOOGLE_CLIENT_ID,scope:'https://www.googleapis.com/auth/spreadsheets',callback:async (r)=>{if(r.error)return toast('Google connection failed: '+r.error);accessToken=r.access_token; $('connectBtn').textContent='Google connected';$('syncInfo').textContent='Google Sheet connected';toast('Google account connected');await sync();}});
    tokenClient.requestAccessToken({prompt:'consent'});
  };
  const api = async (path,options={}) => { if(!accessToken) throw Error('Google account connect করুন'); if(!cfg.SPREADSHEET_ID) throw Error('config.js-এ SPREADSHEET_ID পাওয়া যায়নি'); const r=await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cfg.SPREADSHEET_ID}${path}`,{...options,headers:{Authorization:`Bearer ${accessToken}`,'Content-Type':'application/json',...(options.headers||{})}}); let data={}; try{data=await r.json();}catch{} if(!r.ok){const msg=data.error?.message||`Google Sheets API error (${r.status})`;console.error('LINKORA Sheets API failure',{status:r.status,path,details:data});throw Error(`${msg} [HTTP ${r.status}]`);} return data; };
  const ensureSheet = async () => { const meta=await api('?fields=sheets.properties'); let sheet=meta.sheets?.find(s=>s.properties.title===cfg.SHEET_TAB); if(!sheet){await api(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{addSheet:{properties:{title:cfg.SHEET_TAB}}}]})});}
    const r=await api(`/values/${encodeURIComponent(cfg.SHEET_TAB)}!A1:J1`); if(!r.values?.length){await api(`/values/${encodeURIComponent(cfg.SHEET_TAB)}!A1:J1?valueInputOption=RAW`,{method:'PUT',body:JSON.stringify({values:[HEADERS]})});}
  };
  const rowToObj = r => ({id:r[0],url:r[1],title:r[2],domain:r[3],category:r[4],note:r[5],favorite:r[6]==='TRUE'||r[6]===true,createdAt:Number(r[7])||Date.now(),updatedAt:Number(r[8])||Date.now(),deleted:r[9]==='TRUE'||r[9]===true});
  const objToRow = x => [x.id,x.url,x.title,x.domain,x.category,x.note,x.favorite?'TRUE':'FALSE',String(x.createdAt),String(x.updatedAt),x.deleted?'TRUE':'FALSE'];
  const sync = async () => {
    if(!accessToken) return toast('আগে Google account connect করুন।');
    if(!navigator.onLine) return toast('ইন্টারনেট সংযোগ নেই। পরে Sync করুন।');
    $('syncBtn').disabled=true; $('syncBtn').textContent='Syncing…';
    $('syncInfo').textContent='Google Sheet-এর সঙ্গে সংযোগ পরীক্ষা হচ্ছে…';
    try {
      if(!cfg.SPREADSHEET_ID || !/^[a-zA-Z0-9_-]{20,}$/.test(cfg.SPREADSHEET_ID)) throw Error('config.js-এর SPREADSHEET_ID ভুল বা খালি।');
      links=await allLocal();
      await ensureSheet();
      const remote=await api(`/values/${encodeURIComponent(cfg.SHEET_TAB)}!A2:J`);
      const remoteItems=(remote.values||[]).filter(r=>r[0]).map(rowToObj);
      const map=new Map(remoteItems.map(x=>[x.id,x]));
      for(const local of links){
        const remoteItem=map.get(local.id);
        if(!remoteItem || local.updatedAt>remoteItem.updatedAt) map.set(local.id,local);
        else if(remoteItem.updatedAt>local.updatedAt) await putLocal(remoteItem);
      }
      const merged=[...map.values()];
      if(merged.length){
        await api(`/values/${encodeURIComponent(cfg.SHEET_TAB)}!A2:J?valueInputOption=RAW`,{method:'PUT',body:JSON.stringify({majorDimension:'ROWS',values:merged.map(objToRow)})});
      }
      const verify=await api(`/values/${encodeURIComponent(cfg.SHEET_TAB)}!A2:J`);
      const verifiedRows=(verify.values||[]).filter(r=>r[0]);
      const verifiedIds=new Set(verifiedRows.map(r=>r[0]));
      const missing=merged.filter(x=>!verifiedIds.has(x.id));
      if(missing.length) throw Error(`Sync verify failed: ${missing.length}টি লিংক Sheet-এ পাওয়া যায়নি। সঠিক Spreadsheet/Tab পরীক্ষা করুন।`);
      links=await allLocal();
      for(const x of merged){const found=links.find(y=>y.id===x.id);if(!found||x.updatedAt>found.updatedAt)await putLocal(x);}
      links=await allLocal(); render();
      const count=merged.length;
      $('syncInfo').textContent=`Synced ${count} link(s) → ${cfg.SHEET_TAB}`;
      console.info('LINKORA sync success',{spreadsheetId:cfg.SPREADSHEET_ID,tab:cfg.SHEET_TAB,localCount:links.filter(x=>!x.deleted).length,remoteCount:verifiedRows.length});
      toast(`Google Sheet Sync complete: ${count}টি row যাচাই হয়েছে`);
    } catch(e){
      $('syncInfo').textContent='Sync failed: '+e.message;
      console.error('LINKORA sync failed',e);
      toast(e.message);
    } finally{$('syncBtn').disabled=false;$('syncBtn').textContent='↻ Sync';}
  };
  const saveLink = async (e) => {e.preventDefault();try{const url=normalizeUrl($('urlInput').value);const meta=await getMeta(url);if(links.some(x=>!x.deleted&&x.url===url)){throw Error('এই URL আগে থেকেই আপনার লাইব্রেরিতে আছে।');}const item={id:uid(),url,title:$('titleInput').value.trim()||meta.title,domain:meta.domain,category:$('categoryInput').value.trim()||'Other',note:$('noteInput').value.trim(),favorite:false,createdAt:Date.now(),updatedAt:Date.now(),deleted:false};await putLocal(item);links=await allLocal();$('linkForm').reset();render();toast('লিংকটি ডিভাইসে সংরক্ষিত হয়েছে');if(accessToken&&navigator.onLine)sync();}catch(err){toast(err.message||'URL সঠিক নয়');}};
  $('linkForm').addEventListener('submit',saveLink); $('connectBtn').addEventListener('click',connectGoogle); $('syncBtn').addEventListener('click',sync); $('searchInput').addEventListener('input',render); $('categoryFilter').addEventListener('change',render);
  document.querySelectorAll('.chip').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;document.querySelectorAll('.chip').forEach(x=>x.classList.toggle('active',x===b));render();}));
  $('linksGrid').addEventListener('click',async e=>{const b=e.target.closest('button[data-act]');if(!b)return;const item=links.find(x=>x.id===b.dataset.id);if(!item)return;const act=b.dataset.act;if(act==='open')window.open(item.url,'_blank','noopener');if(act==='fav'){item.favorite=!item.favorite;item.updatedAt=Date.now();await putLocal(item);}if(act==='delete'){if(!confirm('এই লিংকটি মুছে ফেলবেন?'))return;item.deleted=true;item.updatedAt=Date.now();await putLocal(item);}if(act==='edit'){ $('editId').value=item.id;$('editTitle').value=item.title;$('editUrl').value=item.url;$('editCategory').value=item.category;$('editNote').value=item.note;$('editDialog').showModal();return;}links=await allLocal();render();if(accessToken&&navigator.onLine)sync();});
  $('closeDialog').addEventListener('click',()=>$('editDialog').close()); $('editForm').addEventListener('submit',async e=>{e.preventDefault();try{const item=links.find(x=>x.id===$('editId').value);item.title=$('editTitle').value.trim();item.url=normalizeUrl($('editUrl').value);item.domain=new URL(item.url).hostname.replace(/^www\./,'');item.category=$('editCategory').value.trim()||'Other';item.note=$('editNote').value.trim();item.updatedAt=Date.now();await putLocal(item);links=await allLocal();render();$('editDialog').close();if(accessToken&&navigator.onLine)sync();toast('পরিবর্তন সংরক্ষিত হয়েছে');}catch(err){toast(err.message);}});
  window.addEventListener('online',()=>{setStatus(true);if(accessToken)sync();});window.addEventListener('offline',()=>setStatus(false));
  (async()=>{db=await openDB();links=await allLocal();render();setStatus(navigator.onLine);if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});})();
})();

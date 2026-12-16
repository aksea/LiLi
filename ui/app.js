// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
(()=>{
const $=id=>document.getElementById(id), P=Plan;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
 more:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7.5 12h.05m4.45 0h.05m4.45 0h.05',
 sort:'M4 7h3m4 0h9M4 17h9m4 0h3M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 phone:'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2M10 19h4',
 arrange:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zm10 3h7m-3-3 3 3-3 3',
  refresh:'M21 4v6h-6M3 20v-6h6M5 8a8 8 0 0 1 15-1l1 3M3 14l1 3a8 8 0 0 0 15-1',
  chart:'M4 19V9M12 19V4M20 19v-6',diff:'M4 7h16l-4-4M20 17H4l4 4',down:'m6 9 6 6 6-6',up:'m6 15 6-6 6 6',
  library:'M3 4v16M8 4v16M13 4l6 16M16 3l6 16',back:'M10 5 4 11l6 6M4 11h10q6 0 6 7',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17v.1',
  send:'M6 9V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-4M2 12h12m-4-4 4 4-4 4M11 19h2',
  undo:'M9 5 3 11l6 6M3 11h11q6 0 6 7',redo:'M15 5l6 6-6 6M21 11H10q-6 0-6 7',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0m-2 6 6 6',plus:'M12 5v14M5 12h14',minus:'M5 12h14',
  pin:'m14 3 7 7-3 1-4 4v4l-9-9h4l4-4 1-3ZM3 21l6.5-6.5',close:'M5 5l14 14M5 19 19 5',
  next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',web:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2Q3 12 12 22Q21 12 12 2',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  check:'M4 13l5 5L20 6', folder:'M2 6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z'
};
const svg=(k,n=16)=>'<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
const btn=(op,label,cls='',attrs='')=>'<button class="'+cls+'" data-do="'+op+'" '+attrs+'>'+label+'</button>';
const act=(op,id)=>'data-do="'+op+'" data-id="'+esc(id)+'"';
const fmt=n=>n.toLocaleString('en-US');
const dates=u=>u?.dates?.length?u.dates[0].slice(5).replace('-','/')+' – '+u.dates.at(-1).slice(5).replace('-','/'):'暂无统计';

const standalone=!window.webkit?.messageHandlers?.bridge;
let demo=standalone;
const rpc=async(action,params={})=>{
  if(demo)throw Error('演示模式下无法访问设备。');
  const res=await window.webkit.messageHandlers.bridge.postMessage({action,...params});
  if(res.error)throw Error(res.error);
  return res;
};

let snap,prefs={},pref,draft,online=false,reading=false,history=[],future=[],dragged,toastTimer,candidate=null,waiting=false,readHint='',busy=false;
let mode='draft',tab='all',sort='count',trial=null,options={},tray=new Set();
const keepOnce=new Set();
const view={freq:false,numbers:false,actions:false,swap:true};
let scores={}, iconMemo=new Map();
const shown=()=>snap;
const layout=()=>mode==='current'?snap.layout:trial||draft;
const editable=()=>mode==='draft'&&!trial;
const changed=()=>snap&&draft&&!P.same(snap.layout,draft);
const query=()=>$('query').value.trim().toLowerCase();
const match=id=>!query()||(snap.items[id].name+' '+snap.items[id].bundle).toLowerCase().includes(query());
const tags=['几乎每天','每周','偶尔','无记录'];
const tiers=['daily','weekly','rare','never'];
function grade(id){
 const s=scores[id];if(!s?.days)return 3;
 const n=pref.usage.dates.length;
 if(s.days>n/2)return 0;
 let weeks=0;
 for(let end=n;end>0;end-=7)if(s.data.slice(Math.max(0,end-7),end).some(v=>v>0))weeks++;
 return weeks>Math.ceil(n/7)/2?1:2;
}
const stale=()=>pref.usage&&Date.now()-Date.parse(pref.usage.last.replace(' ','T')+':00+08:00')>3*86400000;
const knownIds=items=>Object.keys(items).filter(i=>items[i].kind==='app'&&items[i].bundle===i);
function toast(msg,ms=3400){
  clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').className='show';
  toastTimer=setTimeout(()=>$('toast').className='',ms);
}
function close(){if($('modal').open)$('modal').close();}
function modal(title,body){
  $('modal').innerHTML='<div class="between title"><h2>'+esc(title)+'</h2>'+btn('close',svg('close'),'plain','aria-label="关闭"')+'</div>'+body;
  if(!$('modal').open)$('modal').showModal();
  $('modal').scrollTop=0;
}
function problem(e){modal('操作提示','<p>'+esc(e.message||e)+'</p><div class="end">'+btn('close','知道了','primary')+'</div>');}
async function during(message,task){
  if(busy)return;
  busy=true;close();$('wait').textContent=message;$('busy').hidden=false;
  try{await task();}catch(e){problem(e);}finally{busy=false;$('busy').hidden=true;render();}
}
function persist(){if(demo)return;rpc('save',{value:prefs}).catch(e=>{if(e.message!=='离线测试')toast('偏好未保存。'+e.message);});}
function tile(id){
  const {items}=snap, it=items[id]; if(!it)return '';
  const url=iconMemo.get(it.bundle);
  const child=url?'<img alt="" draggable="false" src="'+url+'">':it.kind==='webclip'?svg('web'):'<span>'+esc(it.name.slice(0,1))+'</span>';
  return '<i class="tile '+(it.kind==='webclip'?'web':'')+'">'+child+'</i>';
}
function loadIcons(){
  iconMemo.forEach(url=>URL.revokeObjectURL(url));iconMemo.clear();
  for(const [id,b64] of Object.entries(shown().icons||{})){
    try{
      const bytes=Uint8Array.from(atob(b64),s=>s.charCodeAt(0));
      iconMemo.set(id,URL.createObjectURL(new Blob([bytes],{type:'image/png'})));
    }catch{}
  }
}
function diff(l=layout()){
  const now=P.home(snap.layout,snap.items),next=P.home(l,shown().items);
  return {out:now.filter(id=>!next.includes(id)),into:next.filter(id=>!now.includes(id))};
}
function configure(data){
 snap=data.snapshot;if(!snap)return;
 prefs.byDevice??={};pref=prefs.byDevice[snap.device]??={};
 for(const k of ['pin','omit'])pref[k]=(pref[k]||[]).filter(i=>snap.items[i]?.kind==='app');
 mode='draft';history=[];future=[];trial=null;tray.clear();keepOnce.clear();candidate=null;waiting=false;
 draft=P.clone(snap.layout);
 if(pref.custom?.base===snap.base){
   try{draft=P.check(pref.custom.layout,snap.items);}catch{delete pref.custom;}
 }else delete pref.custom;
 if(P.folders(draft))mode='current';
 loadIcons();resetOptions();render();
}
function resetOptions(){
 options=P.policy(pref);
}
function control(op,icon,title,attrs='',off=false){
 return btn(op,svg(icon,14),'iconBtn','title="'+esc(title)+'" aria-label="'+esc(title)+'" '+attrs+(off?' disabled':''));
}
function widgetMoves(id){
 const l=layout(),p=l.pages.findIndex(row=>row.includes(id)),row=l.pages[p],i=row.indexOf(id);
 const {r,c}=P.positions(row,snap.items)[i],out={};
 for(let k=0;k<row.length;k++){
  if(k===i)continue;
  const next=row.slice();next.splice(i,1);next.splice(k,0,id);
  let t;try{t=P.positions(next,snap.items)[k];}catch{continue;}
  const key=t.r===r?(t.c>c?'next':t.c<c?'prev':null):t.c===c?(t.r>r?'down':'up'):null;
  if(key&&(!out[key]||Math.abs(i-k)<Math.abs(i-out[key].k)))out[key]={k,next,p};
 }
 return out;
}
function widgetFace(id,it){
 const mark=iconMemo.has(it.bundle)?tile(id):svg('grid',24);
 const size=it.w+' × '+it.h;
 return '<div class="wdFace"><div class="widgetTitle">'+mark+'<strong>'+esc(it.name)+'</strong></div>'+
   '<small>'+size+' · 占 '+it.w*it.h+' 格</small></div>';
}

function item(id,pos='',folderPosition=''){
 const folder=typeof id!=='string',it=folder?id:snap.items[id];
 const score=scores[id],level=score&&pref.usage?tiers[grade(id)]:'',allowed=editable()&&!folder;
 const title=it.name+(score&&pref.usage?' · '+fmt(score.count)+' 次 · '+score.days+' 天':'');
 const dim=!(folder?id.items.some(match):match(id));
 const klass=(dim?' dim':'')+(trial&&!folder&&mode==='draft'&&P.location(snap.layout,id)!==P.location(trial,id)?' changed':'');
 const attrs=(folder?'data-do="folder" data-pos="'+folderPosition+'"':act('detail',id))+' tabindex="0" role="button" title="'+esc(title)+'" aria-label="'+esc(title)+'" '+(allowed?'draggable="true" ':'')+pos;
 if(it.kind==='widget'){
   const arrows=allowed?Object.keys(widgetMoves(id)).map(k=>control('nudge',k,({next:'右移',prev:'左移',up:'上移',down:'下移'})[k],'data-id="'+esc(id)+'" data-dir="'+k+'"')).join(''):'';
   return '<div class="wd '+(it.w<4?'smallWd':'')+klass+'" '+attrs+'>'+widgetFace(id,it)+arrows+'</div>';
 }
 const face=folder?'<i class="tile folder">'+id.items.slice(0,9).map(tile).join('')+'</i>':tile(id);
 const lib=layout().library.includes(id),pin=pref.pin.includes(id);
 const buttons=allowed&&score&&it.bundle===id?control('toggle',lib?'back':'minus',lib?'放回桌面':'移至资源库','data-id="'+esc(id)+'"'):'';
 return '<div class="app '+level+klass+(lib?' offhome':'')+'" '+attrs+'><div class="face">'+face+buttons+
  (score&&pref.usage?'<b class="num">'+fmt(score.count)+'</b>':'')+
  (pin?'<span class="fixed">'+svg('pin',11)+'</span>':'')+'</div><span class="appname">'+esc(it.name)+'</span></div>';
}
function pageCard(pg,n){
 const where=P.positions(pg,snap.items),can=editable();
 const buttons=[['first','up','设为首页',n===0],['left','prev','前移一页',n===0],['right','next','后移一页',n===layout().pages.length-1]]
 .filter(row=>!row[3]).map(([op,k,label])=>control(op,k,label,'data-page="'+n+'"',!can)).join('');
 const words=['首页','第二页','第三页','第四页','第五页'];
 return '<section class="sheet"><div class="sheetHead"><h3>'+(words[n]||'第 '+(n+1)+' 页')+'</h3><span class="flex"></span>'+buttons+'</div><div class="grid" data-to="'+n+'">'+pg.map((id,i)=>{
  const {r,c,h,w}=where[i];
  return item(id,'style="grid-area:'+r+'/'+c+'/span '+h+'/span '+w+'"',n+','+i);
 }).join('')+'</div></section>';
}
// Animate only the visible tiles that changed position between two layouts.
function rearrange(draw){
 const stage=$('stage');
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){draw();return;}
 const area=$('scroll').getBoundingClientRect();
 const positions=new Map();
 function visible(visit){
   for(const el of stage.querySelectorAll('.app[data-id]')){
     const rect=el.getBoundingClientRect();
     if(rect.bottom>area.top&&rect.top<area.bottom)visit(el,rect);
   }
 }
 visible((el,rect)=>positions.set(el.dataset.id,rect));
 draw();
 visible((el,rect)=>{
   const old=positions.get(el.dataset.id);
   const x=old?old.left-rect.left:0,y=old?old.top-rect.top:0;
   if(old&&!x&&!y)return;
   const from=old?{transform:'translate('+x+'px,'+y+'px)'}:{transform:'scale(.84)',opacity:0};
   el.animate([from,{transform:'none',opacity:1}],{duration:old?320:240,easing:'cubic-bezier(.22,.8,.26,1)'});
 });
}
function renderStage(){
 const l=layout(),usage=pref.usage;
 const classes=(view.freq&&usage?'frequency ':'')+(view.numbers?'numbers ':'')+(view.actions?'actions':'');
 $('stage').className=classes;
 $('stage').innerHTML=l.pages.map(pageCard).join('');
 $('dock').className=classes;
 $('dock').innerHTML='<div class="dockGrid" data-to="dock">'+l.dock.map(i=>item(i)).join('')+'</div>';
 $('heading').textContent=trial?'整理预览':mode==='current'?'手机桌面':changed()?'编辑桌面':'我的桌面';
 $('comparison').hidden=!trial;
 for(const b of $('comparison').children)b.setAttribute('aria-pressed',String((b.dataset.do==='before')===(mode==='current')));
 $('lower').classList.toggle('preview',!!trial);
 const locked=mode==='current';
 $('canvasFoot').innerHTML=trial?(locked?'<span class="dockName">Dock</span>':btn('tweak','手动微调','text spice')):
  locked?btn('compare',P.folders(draft)?'展开文件夹':'返回编辑','tint'):
  changed()?btn('compare','对照原布局','text','id="compare"')+(demo?btn('review','查看变更','tint'):btn('apply',online?'应用到 iPhone':'等待连接','primary','id="apply" '+(online?'':'disabled'))):
  '<span class="dockName">Dock</span>';
}
function appList(reset=false){
 const l=layout(),ids=knownIds(snap.items),library=new Set(l.library);
 const sets={all:ids,home:ids.filter(i=>!library.has(i)),lib:ids.filter(i=>library.has(i)),rare:ids.filter(i=>!library.has(i)&&grade(i)>=2)};
 const prev=$('items')?.scrollTop||0;
 const visible=sets[tab].filter(match).sort((a,b)=>{
   const ca=scores[a],cb=scores[b],byName=snap.items[a].name.localeCompare(snap.items[b].name,'zh-Hans');
   return sort==='name'?byName:(sort==='days'?cb.days-ca.days:sort==='last'?cb.last.localeCompare(ca.last):0)||cb.count-ca.count||cb.days-ca.days||byName;
 });
 const filters=Object.entries({all:'全部',home:'桌面',lib:'资源库'}).map(([k,name])=>btn('tab',name,tab===k?'active':'','data-tab="'+k+'" '+(k==='lib'?'data-to="library"':''))).join('');
 $('side').innerHTML='<div class="filters">'+filters+'<span class="flex"></span>'+(tab==='rare'?btn('tab','低频 ×','active','data-tab="all"'):'')+'</div><div id="items">'+
 visible.map(id=>{
   const it=snap.items[id],s=scores[id],pin=pref.pin.includes(id),lib=library.has(id);
   return '<div class="row" '+act('detail',id)+' role="button" tabindex="0" '+(editable()?'draggable="true"':'')+'>'+tile(id)+'<div class="flex"><strong>'+esc(it.name)+(pin?' '+svg('pin',12):'')+'</strong><small>'+P.location(l,id)+(pref.usage?' · '+s.days+' 天活跃':'')+'</small></div><span class="amount">'+(pref.usage?(s.count?fmt(s.count)+' <i>次</i>':'<i>无记录</i>'):'')+'</span>'+
    (editable()?'<div class="rowControls">'+control('pin','pin',pin?'取消固定':'固定在桌面','data-id="'+esc(id)+'" aria-pressed="'+pin+'"',l.dock.includes(id))+control('toggle',lib?'plus':'minus',lib?'放回桌面':'移入资源库','data-id="'+esc(id)+'"')+'</div>':'')+'</div>';
 }).join('')+(visible.length?'':'<div class="empty">暂无匹配的 App</div>')+'</div>';
 $('items').scrollTop=reset?0:prev;
}
function rank(l,pages=[0]){
 const copy=P.clone(l);
 for(const i of pages){
  const list=copy.pages[i].filter(id=>scores[id]).sort((a,b)=>scores[b].count-scores[a].count);
  copy.pages[i]=copy.pages[i].map(id=>scores[id]?list.shift():id);
 }
 return copy;
}
function suggest(){
 let next=P.recommend({...snap,layout:draft},{...pref,...options,pin:[...pref.pin,...keepOnce]});
 if(!options.keep)next=rank(next,next.pages.map((_,i)=>i));
 return P.check(next,snap.items);
}
function updatePlan(){
 const slider=$('days'),days=options.days;
 $('daysText').textContent=days;
 slider.style.setProperty('--fill',100*(days-1)/(slider.max-1)+'%');
 $('threshold').hidden=!options.filter;
 slider.setAttribute('aria-valuetext',days+' 天');
 $('daysNote').hidden=!P.canFilter(pref.usage,days);
 const hint=$('daysHint');
 hint.hidden=P.canFilter(pref.usage,days);
 hint.textContent=hint.hidden?'':'只有 '+pref.usage.dates.length+' 天记录，暂不移出 App。';
 const home=P.flatten(snap.layout.pages[0]);
 const add=trial.pages[0].filter(id=>scores[id]&&!home.includes(id));
 $('newHome').innerHTML=add.length?'<div class="mini">'+add.slice(0,6).map(id=>
  btn('detail',tile(id),'','data-id="'+esc(id)+'" aria-label="'+esc(snap.items[id].name)+'" title="'+esc(snap.items[id].name)+'"')
 ).join('')+'<small>移入 '+add.length+' 个</small></div>':'';
 const before=mode==='current',same=P.same(snap.layout,trial),offline=!demo&&!online;
 const changes=diff(trial),out=changes.out.length,into=changes.into.length;
 const summary=[out?'收起 '+out+' 个':'',into?'放回 '+into+' 个':''].filter(Boolean).join(' · ');
 const note=before?'切回「整理后」可继续':same?'已经整理好了':demo?'只更改示例桌面':offline?'连接 iPhone 后才能应用':'仅调整布局，应用后无法撤销';
 const action=demo?'整理示例桌面':'应用到 iPhone';
 $('sideFoot').innerHTML=(!before&&(!same||keepOnce.size)?btn('review',(summary||'查看变更')+svg('next',13),'text spice changes'):'')+
  '<small>'+note+'</small>'+
  (before?'<button class="primary" disabled>'+action+'</button>':btn('pear',action,'primary','id="pear" '+(same||offline?'disabled':'')));
 if(!before&&!same&&!offline&&!demo)$('pear').dataset.plan=JSON.stringify({action:'apply',base:snap.base,layout:trial});
}
function suggestionPanel(){
 const before=$('side').scrollTop,max=Math.max(P.policy().days,options.days,pref.usage.dates.length);
 const option=(k,title)=>'<label class="option"><span>'+title+'</span><input type="checkbox" role="switch" data-option="'+k+'" '+(options[k]?'checked':'')+'></label>';
 const folders=P.folders(draft);
 $('side').innerHTML='<div class="suggestions"><p>按最近 '+pref.usage.dates.length+' 天的使用次数挑选。'+(folders?'展开 '+folders+' 个文件夹。':'')+'保留 Dock、小组件和网页入口。</p><div id="newHome"></div>'+
  (stale()?'<div class="warn">记录已超过 3 天，请核对预览。</div>':'')+
  option('keep','保留同页顺序')+
  option('include','从资源库补入常用 App')+
  option('filter','收起其他页不常用的 App')+
  '<div id="threshold"><label for="days">至少用过 <b id="daysText"></b> 天就留下</label><input type="range" min="1" max="'+max+'" id="days" value="'+options.days+'" aria-describedby="daysHint">'+
  '<small id="daysNote">其余的移入资源库，随时可以搜到。</small>'+
  '<small id="daysHint" aria-live="polite" hidden></small></div></div>';
 updatePlan();
 $('side').scrollTop=before;
}
function render(){
 const visible=!!snap,ready=online&&visible;
 document.body.classList.toggle('emptyDesk',!visible);
 $('device').innerHTML=demo?(standalone?'演示数据 · 重置':'退出示例')+svg('refresh',14):svg('phone',18)+(reading?'正在读取…':ready?'iPhone 已连接':visible?'离线预览':'连接 iPhone')+svg('refresh',14);
 $('device').title=demo?(standalone?'重置示例桌面':'退出示例并重新读取 iPhone'):readHint||'从 iPhone 重新读取';
 for(const k of ['undo','redo'])document.querySelector('[data-do="'+k+'"]').disabled=!visible||(!editable()&&!P.folders(draft))||!!trial||!(k==='undo'?history:future).length;
 for(const b of document.querySelectorAll('.headline .round'))b.hidden=!!trial||!(history.length||future.length);
 $('aside').hidden=!visible;
 $('smart').disabled=!visible||!pref.usage;
 $('smart').title=visible&&!pref.usage?'读取使用记录后即可预览':'按使用频率预览桌面，确认后再应用';
 if(!snap){
  $('stage').innerHTML='<div class="starter"><img alt="" src="icon.png" width="108" height="108"><h2>给 iPhone 理一理</h2><p>用数据线连接 iPhone，解锁后轻点「信任」。</p>'+
    btn('read','重新读取','tint')+btn('example','先试试示例桌面','flat')+'</div>';return;
 }
 scores=P.stats(snap.items,pref.usage);
 const smart=!!trial;
 $('sideFoot').classList.toggle('planFoot',smart);
 $('smart').hidden=smart;
 $('backToUsage').hidden=!smart;
 document.querySelector('header [data-do=quick]').hidden=smart;
 const retry=smart&&!demo&&!online;
 if(smart){
   $('device').innerHTML=demo?'示例桌面':online?'iPhone 已连接':'重新连接'+svg('refresh',14);
   $('device').title=retry?'核对桌面并保留预览':'';
 }
 $('device').disabled=reading||(smart&&!retry);
 $('search').hidden=smart;
 $('sideHead').innerHTML=smart?'<h2>常用 App 放首页</h2>':
 '<h2>使用频率</h2><span class="flex"></span>'+(pref.usage?'<small>'+esc(dates(pref.usage))+'</small>':'');
 if(!smart){
   $('sideFoot').replaceChildren();
   if(!pref.usage&&!reading){
     $('sideFoot').innerHTML=!online?'<small>连接 iPhone 后读取使用记录</small>':
       waiting?'<small>等待同步更多使用记录</small>':
       candidate?'<small>发现一份同步记录</small><span class="flex"></span>'+btn('bind','确认使用','tint'):
       '<small>还没有使用记录</small><span class="flex"></span>'+btn('manual','选择记录','tint');
   }
 }
 renderStage();
 if(smart)suggestionPanel();else appList();
}
function state(){return P.clone({draft,...P.policy(pref),pin:pref.pin,omit:pref.omit});}
function commit(next={}){
  const prev=state(),p={...pref,...next};delete p.draft;
  const l=P.check(next.draft||P.recommend(snap,p),snap.items);
  if(!P.same(l,snap.layout))p.custom={base:snap.base,layout:l};else delete p.custom;
  history.push(prev);if(history.length>60)history.shift();future=[];
  draft=l;pref=prefs.byDevice[snap.device]=p;mode='draft';trial=null;
  resetOptions();persist();render();
}
function replay(from,to){
  if(!from.length||trial||mode!=='draft'&&!P.folders(draft))return;
  to.push(state());const {draft:l,...settings}=from.pop();draft=l;
  Object.assign(pref,settings);delete pref.custom;if(!P.same(l,snap.layout))pref.custom={base:snap.base,layout:l};
  mode=P.folders(draft)?'current':'draft';resetOptions();persist();render();
}
function change(id,target){
  if(!editable())return;
  const l=P.move(draft,snap.items,id,target);
  const from=new Set(draft.library),inLib=new Set(l.library);
  const pin=new Set(pref.pin),omit=new Set(pref.omit);
  for(const b of [id,target.id].filter(Boolean)){
    if(!from.has(b)&&inLib.has(b)){pin.delete(b);omit.add(b);}
    if(from.has(b)&&!inLib.has(b))omit.delete(b);
  }
  commit({draft:l,pin:[...pin],omit:[...omit]});
}
function toggle(id){
  if(!draft.library.includes(id)){change(id,{to:'library'});return;}
  const tail=draft.pages.findIndex(pg=>pg.reduce((c,b)=>c+snap.items[b].w*snap.items[b].h,0)<24);
  change(id,{to:tail===-1?'new':tail});

}
function pinApp(id){
  const pin=new Set(pref.pin),omit=new Set(pref.omit);
  if(pin.has(id)){pin.delete(id);commit({pin:[...pin],draft});toast('已取消固定，重新排列时按使用频率筛选');return;}
  if(draft.library.includes(id)){
    const n=draft.pages.findIndex(pg=>pg.reduce((c,b)=>c+snap.items[b].w*snap.items[b].h,0)<24);
    const l=P.move(draft,snap.items,id,{to:n<0?'new':n});
    pin.add(id);omit.delete(id);commit({pin:[...pin],omit:[...omit],draft:l});
  }else{pin.add(id);commit({pin:[...pin],draft});}
  toast('已固定，低于活跃天数也会保留');
}
function pills(ids,op='detail',to=''){
  return ids.map(i=>btn(op,tile(i)+esc(shown().items[i].name),'tiny','data-id="'+esc(i)+'" data-to="'+to+'"')).join('');
}
function detail(id){
  const it=shown().items[id],s=scores[id],l=layout(),lib=l.library.includes(id),pin=pref.pin.includes(id);
  let body='<div class="detail">'+tile(id)+'<div><h2>'+esc(it.name)+'</h2><p style="margin:4px 0">'+P.location(l,id)+' · '+({app:'App',webclip:'网页快捷方式',widget:'小组件'})[it.kind]+'</p></div></div>';
  if(s&&pref.usage){
    const u=pref.usage,m=Math.max(...s.data,1);
    body+='<h3>'+fmt(s.count)+' 次前台记录 · 活跃 '+s.days+' 天</h3><div class="chart">'+u.dates.map((d,i)=>'<b class="'+(s.data[i]?'':'emptybar')+'" style="height:'+Math.max(3,100*(s.data[i]||0)/m)+'%" title="'+d+' · '+(s.data[i]||0)+' 次"></b>').join('')+'</div><p>'+dates(u)+'　'+(s.last?'最后活跃于 '+s.last:'这段时间没有可用记录')+(u.signals?.includes(it.bundle)?' · 末尾不完整日也有记录':'')+'</p>';
  }else if(!s)body+='<p>整理时保留这个入口，不参与 App 活跃度筛选。</p>';
  if(editable()){
    const here=draft.pages.findIndex(pg=>pg.includes(id)),dock=draft.dock.includes(id),eligible=it.kind==='app'&&id===it.bundle;
    body+='<div class="shelf">'+btn('saveIcon',tray.has(id)?'取消暂存':'加入暂存区','text','data-id="'+esc(id)+'"')+'</div><h3>移到</h3><div class="wrap">'+l.pages.map((p,i)=>btn('move','第 '+(i+1)+' 页','','data-id="'+esc(id)+'" data-to="'+i+'" '+(here===i?'disabled':''))).join('')+btn('move','新页面','','data-id="'+esc(id)+'" data-to="new"')+
      (it.kind!=='widget'&&!dock&&l.dock.length<4?btn('move','Dock','','data-id="'+esc(id)+'" data-to="dock"'):'')+'</div>';
    if(!lib)body+='<p>页面放满时，可以直接把一个图标拖到另一个图标上交换位置。</p>';
    if(eligible)body+='<div class="end">'+(!dock?btn('pin',svg('pin')+(pin?'取消固定':'固定在桌面'),'','data-id="'+esc(id)+'"'):'')+
      btn('toggle',lib?'放到桌面':'移入资源库','primary','data-id="'+esc(id)+'"')+'</div>';
  }
  modal('图标详情',body);
}
function otherTags(){
 return Object.entries(prefs.byDevice).filter(([id])=>id!==snap.device).map(([,p])=>p.tag).filter(Boolean);
}
async function updateStats(action='sync'){
  const source=action==='bind'?candidate:pref;
  const r=await rpc('focus',{manual:action==='manual',tag:source.tag||'',folder:source.folder||'',exclude:otherTags()});
  if(r.cancelled)return false;
  if(r.candidate){candidate=r.candidate;return false;}
  if(!r.tag||otherTags().includes(r.tag)||(pref.tag&&pref.tag!==r.tag))throw Error('记录与当前 iPhone 不符。');
  const entries=new Map(),now=Date.now(),known=new Set(knownIds(snap.items));
  for(const b64 of r.files)Focus.parse(Uint8Array.from(atob(b64),s=>s.charCodeAt(0)),known,entries,now);
  let usage;
  try{usage=Focus.summarize(entries,now);}catch(e){
    waiting=entries.size>0;
    if(waiting&&!pref.usage&&!pref.tag&&action!=='sync'){
      pref.tag=r.tag;pref.folder=r.folder;candidate=null;persist();
    }
    throw e;
  }
  if(pref.usage&&usage.last<pref.usage.last)throw Error('已保留较新的使用记录。');
  candidate=null;waiting=false;
  if(pref.tag!==r.tag||pref.folder!==r.folder||JSON.stringify(usage)!==JSON.stringify(pref.usage)){
    pref.tag=r.tag;pref.folder=r.folder;pref.usage=usage;delete pref.hint;
    persist();
  }
  return true;
}
async function readDevice(auto=false){
  reading=true;render();
  try{
    const data=await rpc('read');
    online=true;readHint='';configure(data);
    try{
      await updateStats();
      if(!auto)toast('已更新桌面');
    }catch(e){
      if(!auto)toast(pref.usage?'桌面已更新，使用频率沿用上次记录。':e.message);
    }
  }catch(e){
    online=false;readHint=e.message;
    if(!auto&&snap)problem(e);else if(!auto)toast('请检查数据线，解锁 iPhone 后再试。');
  }finally{reading=false;render();}
}
// Exceptions live only for this preview. Persistent pins are a separate, explicit choice.
function inspectPlan(search=false){
 const changes=diff(trial),original=P.all(snap.layout);
 const moved=original.filter(id=>!changes.out.includes(id)&&P.location(snap.layout,id)!==P.location(trial,id));
 const ids=[...new Set([...changes.out,...keepOnce,...changes.into,...moved])];
 modal('整理后的位置','<label class="search">'+svg('search')+'<input type="search" id="findPlan" aria-label="查找 App" placeholder="查找 App"></label>'+
  '<div id="changes"></div>');
 const field=$('findPlan');
 function list(){
   const q=field.value.trim().toLowerCase();
   const rows=q?knownIds(snap.items).filter(id=>snap.items[id].name.toLowerCase().includes(q)):ids;
   $('changes').innerHTML=rows.map(id=>{
     const kept=keepOnce.has(id),where=P.location(trial,id);
     const canKeep=kept||changes.out.includes(id)&&!draft.library.includes(id);
     const choice=canKeep?btn('exception',kept?'已保留':'本次保留',kept?'tint':'flat',
      'data-id="'+esc(id)+'" aria-pressed="'+kept+'"'):'';
     return '<div class="line" data-item="'+esc(id)+'">'+tile(id)+'<strong class="flex">'+esc(snap.items[id].name)+'</strong><small>'+where+'</small><span class="choice">'+choice+'</span></div>';
   }).join('')||'<p>'+(q?'没有找到这个 App':'这次只调整了图标顺序或文件夹。')+'</p>';
 }
 field.oninput=list;
 field.onkeydown=e=>{
   if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();close();}
 };
 list();
 if(search)field.focus();
 $('changes').onclick=e=>{
   const button=e.target.closest('[data-do=exception]');if(!button)return;
   const id=button.dataset.id,was=keepOnce.has(id);
   if(was)keepOnce.delete(id);else keepOnce.add(id);
   try{trial=suggest();}catch(err){
     if(was)keepOnce.add(id);else keepOnce.delete(id);
     problem(err);return;
   }
   mode='draft';renderStage();updatePlan();
   button.textContent=was?'本次保留':'已保留';
   button.setAttribute('aria-pressed',String(!was));button.className=was?'flat':'tint';
   for(const row of $('changes').querySelectorAll('[data-item]'))row.querySelector('small').textContent=P.location(trial,row.dataset.item);
 };
}
function review(confirm=false){
 const f=diff(),l=layout();
 let body='';
 if(stale())body+='<div class="warn">使用记录超过 3 天未更新，请核对变更。</div>';
 body+='<div class="history">';
 for(const [name,list] of [['移入资源库',f.out],['放回桌面',f.into]])if(list.length)body+='<h3>'+name+' · '+list.length+'</h3><p>'+list.map(i=>esc(snap.items[i].name)).join('、')+'</p>';
 const location=(l,id)=>P.location(l,id);
 const moved=P.all(l).filter(i=>!f.into.includes(i)&&location(snap.layout,i)!==location(l,i));
 if(moved.length)body+='<h3>跨页移动 · '+moved.length+'</h3><p>'+moved.map(i=>esc(snap.items[i].name)+' → '+location(l,i)).join('、')+'</p>';
 if(!f.out.length&&!f.into.length&&!moved.length)body+='<p>'+(P.same(snap.layout,l)?'当前布局与读取时一致。':'图标顺序或文件夹结构有变化。')+'</p>';
 body+='</div><p>'+(demo?'仅演示桌面变化，刷新页面即可重置。':'只调整桌面位置，移到资源库的 App 仍然安装在手机上。写入后会重新读取布局核对。')+'</p><div class="end">'+btn('close','返回编辑')+(confirm?btn('confirm','继续','primary'):'')+'</div>';
 modal('核对桌面变更',body);
}
function setPanel(name){
 if(name==='suggest'){
  if(!pref.usage?.dates?.length)return;
  keepOnce.clear();resetOptions();trial=suggest();mode='draft';$('query').value='';
 }else if(trial){
  trial=null;mode=P.folders(draft)?'current':'draft';resetOptions();
 }
 rearrange(render);$('side').scrollTop=0;
 if(name==='suggest')$('backToUsage').focus({preventScroll:true});
 else if(name==='apps')$('smart').focus({preventScroll:true});
}
async function applyLayout(plan,policy){
 const payload={base:snap.base,layout:P.check(plan,snap.items)};
 await during('正在整理并核对 iPhone 桌面…',async()=>{
  try{
   const data=await rpc('apply',payload);if(data.cancelled)return;
   Object.assign(pref,policy);delete pref.custom;persist();configure(data);toast('整理好了，iPhone 桌面已更新。');
  }catch(e){online=false;throw e;}
 });
}
function sorting(){
 modal('排序与筛选','<div class="quick">'+Object.entries({count:'按前台次数',days:'按活跃天数',last:'按最近使用',name:'按 App 名称'}).map(([key,label])=>btn('sortBy',label+'<span class="flex"></span>'+(sort===key?svg('check',18):''),'','data-key="'+key+'"')).join('')+btn('tab','只看桌面低频 App','spice','data-tab="rare"')+'</div>');
}
function quick(){
 const tools=Object.entries({freq:'频率标记',numbers:'前台次数',actions:'常显移动按钮',swap:'拖动交换位置'});
 modal('更多操作','<div class="quick">'+(demo||trial?'':btn('read',svg('refresh')+'从 iPhone 读取')+(online&&(pref.usage||waiting||candidate)?btn('manual',svg('chart')+'重新选择使用记录'):''))+
 btn('pins',svg('pin')+'固定项目　'+pref.pin.length)+btn('tray',svg('grid')+'暂存区　'+tray.size)+
 (!trial&&P.folders(draft)?btn('unfold',svg('folder')+'展开所有文件夹'):'')+
 (editable()&&pref.usage?btn('rank',svg('sort')+'仅按频率重排首页'):'')+
 tools.map(([key,label])=>btn(key,label+'<span class="flex"></span><i class="switch"></i>','','role="switch" aria-checked="'+view[key]+'"')).join('')+
 btn('help',svg('help')+'使用说明')+'</div>'+(view.freq?'<div class="legend">'+tags.map((t,i)=>'<span class="'+tiers[i]+'">'+t+'</span>').join('')+'</div>':''));
}
async function run(el){
 if(busy)return;
 const {do:op,id,to,pos}=el.dataset;
 if(op==='close'){close();return;}
 if(op==='help'){
  modal('使用梨梨 LiLi!','<h3>读取和排列</h3><p>用 USB 连接并解锁 iPhone。启动时读取当前布局。拖到图标上可交换位置，关闭「交换」后可插入排序。点图标查看详细记录，⌘Z 撤销编辑。</p><h3>按频率整理</h3><p>点「梨一下！」即可预览。调整选项，切换「整理前」和「整理后」对照，确认后点「应用到 iPhone」。其他页面按活跃天数筛选。图钉可让低频 App 留在桌面，手动移出的 App 不会自动补回。</p><h3>暂存和资源库</h3><p>打开「使用频率」里的资源库，或点击图标查看详情，即可移出桌面。小组件和网页入口需留在桌面。</p><h3>写入手机</h3><p>只有点「应用到 iPhone」才会写入手机。请先核对变更，写入后不能用撤销键还原。iOS 可能改变手动留白、隐藏页和专注模式关联。</p><div class="end">'+btn('close','完成','primary')+'</div>');return;
 }
 if(op==='example'&&!snap){demo=true;const data=demoData();prefs=data.prefs;configure(data);return;}
 if(op==='read'){
   if(demo){location.reload();return;}
   if(trial){
     await during('正在核对 iPhone 桌面…',async()=>{
       const {snapshot}=await rpc('read');
       if(snapshot?.device!==snap.device||snapshot.base!==snap.base){
         online=false;toast('手机或桌面已变化，请退出预览后重新读取。');return;
       }
       online=true;readHint='';
     });
   }else await during('正在读取 iPhone…',()=>readDevice());
   return;
 }
 if(!snap){toast('请先连接并读取 iPhone。');return;}
 if(Object.hasOwn(view,op)){view[op]=!view[op];prefs.display=view;persist();render();quick();return;}
 if(['toggle','pin','move','rank','unfold','library','pins','dismiss','pinClear','confirm'].includes(op))close();
 switch(op){
  case 'apps':case 'suggest':close();setPanel(op);break;
  case 'sortMenu':sorting();break;
  case 'sortBy':sort=el.dataset.key;close();appList(true);break;

  case 'quick':quick();break;
  case 'manual':case 'bind':
   if(!online||trial||(op==='bind'&&!candidate))return;
   await during('正在读取使用记录…',async()=>{
     try{await updateStats(op);}catch(e){candidate=null;toast(e.message);}
   });break;
  case 'compare':if(P.folders(draft)){runOp('unfold');return;}mode=mode==='current'?'draft':'current';render();break;
  case 'unfold':commit({draft:P.recommend({items:snap.items,layout:draft},{pin:[],omit:[]})});break;
  case 'undo':replay(history,future);break;
  case 'redo':replay(future,history);break;
  case 'before':case 'after':
   if(!trial)return;
   mode=op==='before'?'current':'draft';rearrange(renderStage);updatePlan();break;
  case 'tweak':
   if(!trial||mode==='current')return;
   commit({draft:trial,...options});toast('可继续拖动微调，尚未写入手机。');break;
  case 'pear':
   if(!trial||mode==='current'||P.same(snap.layout,trial))return;
   if(demo){commit({draft:trial,...options});toast('示例桌面整理好了。');return;}
   if(online)await applyLayout(trial,options);
   break;
  case 'rank':if(editable()){const l=rank(draft);if(P.same(draft,l)){toast('首页已按次数排列');return;}commit({draft:l});}break;
  case 'tab':tab=el.dataset.tab;close();appList(true);break;
  case 'library':tab='lib';setPanel('apps');break;

  case 'detail':detail(id);break;
  case 'folder':{const [i,j]=pos.split(','),f=layout().pages[i][j];modal(f.name,'<div class="wrap">'+pills(f.items)+'</div>');break;}
  case 'first':case 'left':case 'right':{
   const l=P.clone(draft),i=Number(el.dataset.page),j=op==='first'?0:i+(op==='left'?-1:1);
   if(!editable()||j<0||j>=l.pages.length)return;
   l.pages.splice(j,0,...l.pages.splice(i,1));commit({draft:l});break;
  }
  case 'tray':modal('暂存区','<p>可以在图标详情中暂存项目，点击下方图标来选择新位置。</p><div class="wrap">'+pills([...tray])+'</div><div class="end">'+btn('dismiss','清空暂存','',tray.size?'':'disabled')+btn('close','完成','primary')+'</div>');break;
  case 'dismiss':tray.clear();break;
  case 'saveIcon':if(tray.has(id))tray.delete(id);else tray.add(id);close();toast('暂存区有 '+tray.size+' 项');break;
  case 'move':change(id,{to});tray.delete(id);break;
  case 'nudge':{
   const move=widgetMoves(id)[el.dataset.dir];if(!move||!editable())return;
   const l=P.clone(draft);l.pages[move.p]=move.next;commit({draft:l});break;
  }
  case 'toggle':toggle(id);break;
  case 'pin':pinApp(id);break;
  case 'pins':modal('固定项目','<p>固定的 App 不受活跃天数限制。点开 App 可单独取消固定。</p><div class="wrap">'+(pills(pref.pin)||'暂无固定项目')+'</div><h3>手动移入资源库</h3><div class="wrap">'+(pills(pref.omit)||'暂无手动移出项目')+'</div><div class="end">'+(editable()?btn('pinClear','清空偏好','',pref.pin.length+pref.omit.length?'':'disabled'):'')+btn('close','完成','primary')+'</div>');break;
  case 'pinClear':commit({pin:[],omit:[],draft});break;
  case 'review':if(trial)inspectPlan();else review(false);break;
  case 'apply':if(online&&editable()&&changed())review(true);break;
  case 'confirm':{
   if(!online||!editable()||!changed())return;
   await applyLayout(draft,{});break;
  }
 }
}
function runOp(op){run({dataset:{do:op}}).catch(problem);}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-do]');
 if(!el||el.disabled||(!e.isTrusted&&el.dataset.do==='pear'))return;
 run(el).catch(problem);
});
document.addEventListener('keydown',e=>{
 if(busy||$('modal').open||!snap)return;
 if(trial&&e.key==='Escape'){setPanel('apps');return;}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'&&trial){e.preventDefault();inspectPlan(true);return;}
 if(e.target.closest('input,select'))return;
 if(e.key==='Enter'&&e.target.matches('[role=button]')){e.preventDefault();e.target.click();}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();runOp(e.shiftKey?'redo':'undo');}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'){e.preventDefault();setPanel('apps');$('query').focus();}
});
$('query').oninput=()=>{if(!snap||trial)return;if(query())tab='all';render();};
$('side').oninput=e=>{
 const el=e.target;
 if(!trial||busy||(!el.dataset.option&&el.id!=='days'))return;
 const prev={...options};
 try{
  if(el.id==='days')options.days=Number(el.value);
  else options[el.dataset.option]=el.checked;
  trial=suggest();mode='draft';rearrange(renderStage);updatePlan();
 }catch(err){options=prev;render();problem(err);}
};
function leave(){document.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));}
document.addEventListener('dragstart',e=>{
 const src=e.target.closest('[draggable=true]');if(!src||!editable()){e.preventDefault();return;}
 dragged=src.dataset.id;e.dataTransfer.setData('text/plain','LiLi!');e.dataTransfer.effectAllowed='move';
});
const dropTarget=e=>e.target.closest('[draggable=true],[data-to]');
document.addEventListener('dragover',e=>{
 if(!dragged)return;e.preventDefault();leave();
 const t=dropTarget(e);if(t){t.classList.add('over');e.dataTransfer.dropEffect='move';}
});
document.addEventListener('drop',e=>{
 e.preventDefault();const src=dragged;dragged=null;leave();if(!src||!editable())return;
 const t=dropTarget(e);if(!t||t.dataset.id===src)return;
 try{
  if(!view.swap&&t.dataset.id){
   const l=P.clone(draft),groups=[l.dock,...l.pages,l.library];
   const from=groups.find(g=>g.includes(src)),dest=groups.find(g=>g.includes(t.dataset.id));
   if(dest===l.library){change(src,{to:'library'});return;}
   from.splice(from.indexOf(src),1);dest.splice(dest.indexOf(t.dataset.id),0,src);l.pages=l.pages.filter(p=>p.length);
   commit({draft:P.check(l,snap.items),omit:pref.omit.filter(i=>i!==src)});
  }else change(src,t.dataset);
 }catch(err){toast(err.message);}
});
document.addEventListener('dragend',()=>{dragged=null;leave();});
window.exercise=()=>{
 if(!snap||!draft||!$('stage').querySelector('.sheet'))throw Error('编辑器未加载');
 const original=P.clone(draft),[a,b]=draft.pages.flat().filter(id=>snap.items[id]?.kind==='app');
 change(a,{id:b});if(P.same(original,draft))throw Error('换位失败');
 replay(history,future);if(!P.same(original,draft))throw Error('撤销失败');
 toggle(a);if(!draft.library.includes(a))throw Error('移出失败');replay(history,future);
 if(pref.usage){
  setPanel('suggest');P.check(trial,snap.items);
  if(!$('pear')||layout()!==trial)throw Error('未显示整理预览');
  $('comparison').firstElementChild.click();
  if($('pear')||$('sideFoot').querySelector('button:enabled')||layout()!==snap.layout)throw Error('对照原桌面失败');
  $('comparison').lastElementChild.click();
  if(!$('pear')||layout()!==trial)throw Error('返回预览失败');
  setPanel('apps');
  if(trial||!P.same(original,draft))throw Error('预览改变了原草稿');
 }

 future=[];render();$('toast').className='';
};
async function start(){
 document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',svg(b.dataset.icon,b.dataset.icon==='more'?25:20)));
 $('searchIcon').innerHTML=svg('search',15);
 try{
  if(demo){
    const data=demoData();prefs=data.prefs;configure(data);return;
  }
  prefs=await rpc('prefs');for(const k in view)if(typeof prefs.display?.[k]==='boolean')view[k]=prefs.display[k];
  configure(await rpc('load'));await during('正在读取 iPhone…',()=>readDevice(true));
  window.addEventListener('iphone-connected',()=>{
    if(demo||busy||reading||trial||changed()||history.length||future.length||tray.size||dragged||$('modal').open)return;
    during('正在读取 iPhone…',()=>readDevice(true));
  });
 }catch(e){problem(e);}
 finally{render();setTimeout(()=>window.smokeReady=true,300);}
}
start();
})();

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
  spark:'m10 3 2.5 7L19 12l-6.5 2.5L10 21l-2.5-6.5L1 12l6.5-2L10 3ZM19 2v5m-2.5-2.5h5',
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

const demo=!window.webkit?.messageHandlers?.bridge;
const rpc=async(action,params={})=>{
  if(demo)throw Error('演示模式下无法访问设备。');
  const res=await window.webkit.messageHandlers.bridge.postMessage({action,...params});
  if(res.error)throw Error(res.error);
  return res;
};

let snap,prefs={},pref,draft,online=false,reading=false,history=[],future=[],dragged,toastTimer,focusHint='',readHint='',busy=false;
let mode='draft',panel='apps',tab='all',sort='count',trial=null,options={},tray=new Set();
const view={freq:false,numbers:false,actions:false,swap:true};
let scores={}, iconMemo=new Map();
const shown=()=>snap;
const layout=()=>mode==='current'?snap.layout:trial||draft;
const editable=()=>mode==='draft'&&!trial;
const changed=()=>snap&&draft&&!P.same(snap.layout,draft);
const query=()=>$('query').value.trim().toLowerCase();
const match=id=>!query()||(snap.items[id].name+' '+snap.items[id].bundle).toLowerCase().includes(query());
const appIds=(l)=>P.home(l,snap.items);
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
function diff(){
  const l=layout(),now=P.home(snap.layout,snap.items),next=P.home(l,shown().items);
  return {out:now.filter(id=>!next.includes(id)),into:next.filter(id=>!now.includes(id))};
}
function breakdown(){
  const l=layout(), seen=new Set(), data=[l.dock,...l.pages].map((part,i)=>{
    const ids=[],fixed=[];
    for(const id of P.flatten(part)){
      const item=shown().items[id],b=item.bundle;
      if(item.kind!=='app'){fixed.push(item.name);continue;}
      if(!seen.has(b))ids.push(b);
      seen.add(b);
    }
    ids.sort((a,b)=>scores[b].count-scores[a].count);
    return {name:i===0?'Dock':i===1?'首页':'第 '+i+' 页',ids,fixed,sum:ids.reduce((t,b)=>t+scores[b].count,0)};
  });
  const total=P.summary(l,shown().items,scores).total;
  return {data,total};
}
function showUsage(){
  const {data,total}=breakdown();
  const body='<p>'+dates(pref.usage)+' · 共 '+fmt(total)+' 次前台记录。Dock 单独计算，重复图标只算一次。</p><div class="history">'+data.map(({name,ids,fixed,sum})=>'<div class="record"><div class="between"><strong>'+name+' · '+ids.length+' 个 App</strong><strong>'+fmt(sum)+' 次　'+(100*sum/(total||1)).toFixed(1)+'%</strong></div><div class="sub">'+ids.map(id=>esc(shown().items[id].name)+' '+fmt(scores[id].count)).join('、')+'</div>'+(fixed.length?'<div class="sub">不参与统计　'+fixed.map(esc).join('、')+'</div>':'')+'</div>').join('')+'</div><p>整理时，首页优先放前台次数最多的 App。保留原来的相对位置，其他页再按活跃天数筛选。</p><div class="end">'+(editable()?btn('rank','首页按次数从高到低排'):'')+btn('close','完成','primary')+'</div>';
  modal('逐页看使用频率',body);
}
function configure(data){
 snap=data.snapshot;if(!snap)return;
 prefs.byDevice??={};pref=prefs.byDevice[snap.device]??={};
 for(const k of ['pin','omit'])pref[k]=(pref[k]||[]).filter(i=>snap.items[i]?.kind==='app');
 mode='draft';history=[];future=[];trial=null;tray.clear();focusHint='';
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
 const klass=(dim?' dim':'')+(trial&&!folder&&P.location(draft,id)!==P.location(trial,id)?' changed':'');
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
 const where=P.positions(pg,snap.items),can=editable(),ids=P.flatten(pg).filter(i=>scores[i]);
 const buttons=[['first','up','设为首页',n===0],['left','prev','前移一页',n===0],['right','next','后移一页',n===layout().pages.length-1]]
 .filter(row=>!row[3]).map(([op,k,label])=>control(op,k,label,'data-page="'+n+'"',!can)).join('');
 const links=P.flatten(pg).filter(i=>snap.items[i].kind==='webclip').length;
 const words=['首页','第二页','第三页','第四页','第五页'];
 return '<section class="sheet"><div class="sheetHead"><h3>'+(words[n]||'第 '+(n+1)+' 页')+'</h3><small>'+(ids.length?ids.length+' 个 App':'')+(links?(ids.length?' · ':'')+links+' 个网页':'')+'</small><span class="flex"></span>'+buttons+'</div><div class="grid" data-to="'+n+'">'+pg.map((id,i)=>{
  const {r,c,h,w}=where[i];
  return item(id,'style="grid-area:'+r+'/'+c+'/span '+h+'/span '+w+'"',n+','+i);
 }).join('')+'</div></section>';
}
function renderStage(){
 const l=layout(),usage=pref.usage;
 const classes=(view.freq&&usage?'frequency ':'')+(view.numbers?'numbers ':'')+(view.actions?'actions':'');
 $('stage').className=classes;
 $('stage').innerHTML=l.pages.map(pageCard).join('');
 $('dock').className=classes;
 $('dock').innerHTML='<div class="dockGrid" data-to="dock">'+l.dock.map(i=>item(i)).join('')+'</div>';
 $('heading').textContent=trial?'整理预览':mode==='current'?'手机桌面':changed()?'编辑桌面':'我的桌面';
 $('summary').innerHTML='<span>'+l.pages.length+' 页 · '+appIds(l).length+' 个 App</span>'+svg('down',14);
 const f=diff(),locked=mode==='current';
 const across=trial?P.all(l).filter(i=>!draft.library.includes(i)&&P.location(draft,i)!==P.location(l,i)).length:0;
 $('canvasFoot').innerHTML=trial?'<span class="trialText">跨页 '+across+' 项 · 移出 '+f.out.length+' 个 · 放回 '+f.into.length+' 个</span>'+btn('cancelTrial','撤回预览','text')+btn('keep','保留更改','primary'):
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
 $('side').innerHTML='<div class="filters">'+filters+'<span class="flex"></span>'+(tab==='rare'?btn('tab','低频 ×','active','data-tab="all"'):'<small>'+visible.length+' 个</small>')+'</div><div id="items">'+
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
 let next=P.recommend({...snap,layout:draft},{...pref,...options});
 if(!options.keep)next=rank(next,next.pages.map((_,i)=>i));
 return P.check(next,snap.items);
}
function updateThreshold(){
 const slider=$('days'),days=Number(slider.value);
 $('daysText').textContent=days;
 slider.style.setProperty('--fill',100*(days-1)/(slider.max-1)+'%');
 const hint=$('daysHint');
 hint.hidden=!pref.usage||P.canFilter(pref.usage,days);
 hint.textContent=hint.hidden?'':'当前有 '+pref.usage.dates.length+' 天记录，暂不按天数移出 App。';
}
function suggestionPanel(){
 const before=$('side').scrollTop,max=Math.max(P.policy().days,options.days,pref.usage?.dates.length||30);
 const current=P.flatten(draft.pages[0]),n=current.filter(i=>scores[i]).length;
 let proposed;
 try{proposed=trial||suggest();}catch{proposed=draft;}
 const add=P.flatten(proposed.pages[0]).filter(i=>scores[i]&&!current.includes(i));
 const count=add.length;
 const check=(k,title,detail='',disabled=false)=>'<label class="option"><input type="checkbox" data-option="'+k+'" '+(options[k]?'checked ':'')+(disabled?'disabled':'')+'><span>'+title+(detail?'<small>'+detail+'</small>':'')+'</span></label>';
 const top=add.slice(0,5).map(id=>'<button '+act('detail',id)+' title="'+esc(snap.items[id].name)+'">'+tile(id)+'</button>').join('');
 $('side').innerHTML='<div class="suggestions"><div class="card '+(trial?'lit':'')+'"><h3>优化首页</h3><p>'+(pref.usage?(count?'将 '+count+' 个更常用的 App 放到首页。':'首页已包含当前范围内最高频的 '+n+' 个 App。'):'导入使用记录后可按频率整理首页。')+'</p>'+
 (count?'<div class="mini">'+top+'</div><p class="names">'+add.slice(0,5).map(id=>esc(snap.items[id].name)).join('、')+(count>5?' 等':'')+'</p>':'')+
 '<button class="wide" data-do="rank" '+(!editable()||!pref.usage?'disabled':'')+'>仅重排首页现有 App</button></div>'+
 '<div class="card '+(trial?'lit':'')+'"><h3>按使用频率整理所有页面</h3><p>首页优先放高频 App，其他页按活跃天数筛选。保留 Dock、小组件和网页入口。</p>'+
 '<label class="option togglePlan"><input type="checkbox" id="preview" '+(trial?'checked':'')+'><span>在桌面上预览方案<small>确认应用之前，手机布局保持原样。</small></span></label>'+
 check('keep','尽量保留现有位置','同一页内保留图标的相对顺序')+check('include','从资源库补入常用 App','手动移出的 App 会留在资源库',!pref.usage)+
 '<div class="threshold"><label for="days">其他页至少活跃 <b id="daysText"></b> 天</label><input type="range" min="1" max="'+max+'" id="days" value="'+options.days+'" aria-describedby="daysHint" '+(pref.usage?'':'disabled')+'>'+
 '<small id="daysHint" aria-live="polite" hidden></small></div>'+
 (trial?'':btn('trial','预览整理效果','wide outline'))+'</div></div>';
 updateThreshold();
 $('side').scrollTop=before;
}
function render(){
 const visible=!!snap,ready=online&&visible;
 $('device').innerHTML=demo?'演示数据 · 重置'+svg('refresh',14):svg('phone',18)+(reading?'正在读取…':ready?'iPhone 已连接':visible?'离线预览':'连接 iPhone')+svg('refresh',14);
 $('device').title=demo?'仅使用模拟数据，点击重置演示':readHint||'从 iPhone 重新读取';
 $('device').disabled=reading;
 for(const k of ['undo','redo'])document.querySelector('[data-do="'+k+'"]').disabled=!visible||(!editable()&&!P.folders(draft))||!!trial||!(k==='undo'?history:future).length;
 $('aside').hidden=!visible;
 $('smart').disabled=!visible;
 if(!snap){
  $('stage').innerHTML='<div class="starter"><i>'+svg('phone',36)+'</i><h2>连接你的 iPhone</h2><p>插入数据线，解锁手机并信任这台 Mac。</p>'+btn('read','从 iPhone 读取','primary')+'</div>';return;
 }
 scores=P.stats(snap.items,pref.usage);
 const s=P.summary(layout(),snap.items,scores);
 const smart=panel==='suggest';
 $('smart').innerHTML=smart?svg('chart',17)+'使用频率':svg('spark',17)+'智能整理';
 $('smart').dataset.do=smart?'apps':'suggest';
 $('search').hidden=smart;
 $('sideHead').innerHTML=smart?'<h2>智能整理</h2><span class="flex"></span>'+btn('apps',svg('close',16),'round close','aria-label="关闭智能整理"'):
 '<h2>使用频率</h2><span class="flex"></span>'+btn('usage',(pref.usage?dates(pref.usage):'导入统计')+svg('down',13),'text','title="查看和更新统计"');
 $('sideFoot').innerHTML=smart?'':btn('usage',(pref.usage?(demo?'模拟记录':stale()?'更新统计':focusHint?'本机缓存':'最近记录')+' · '+esc(pref.usage.last.slice(5)):'导入使用记录'),'text')+'<span class="flex"></span>'+btn('breakdown',s.total?'覆盖 '+s.cover+'%':'逐页统计','text spice');
 $('sideFoot').hidden=smart;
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
async function updateStats(manual){
  const r=await rpc('focus',{manual,tag:pref.tag||'',folder:pref.folder||''});
  if(r.cancelled)return false;
  const entries=new Map(),now=Date.now(),known=new Set(knownIds(snap.items));
  for(const b64 of r.files)Focus.parse(Uint8Array.from(atob(b64),s=>s.charCodeAt(0)),known,entries,now);
  const usage=Focus.summarize(entries,now);
  if(pref.usage&&usage.last<pref.usage.last)throw Error('所选的记录比本机缓存更早，已保留原统计。');
  const differs=JSON.stringify(usage.stats)!==JSON.stringify(pref.usage?.stats)||usage.last!==pref.usage?.last;
  if(!manual&&!differs){focusHint='';return true;}
  pref.tag=r.tag;pref.folder=r.folder;pref.hint=r.folder?.slice(0,4);pref.usage=usage;focusHint='';
  persist();return true;
}
function statsHelp(){
  modal('更新使用频率','<p>USB 读取桌面。使用频率来自这台 Mac 已同步的 iPhone 前台记录，和桌面分开更新。</p>'+
    (pref.usage?'<div class="box">当前统计 '+dates(pref.usage)+' · '+pref.usage.dates.length+' 天<br><span class="sub">最后一条记录 '+esc(pref.usage.last)+'，不完整日不计入统计。</span></div>':'')+
    (focusHint?'<div class="warn">'+esc(focusHint)+'</div>':'')+
    '<h3>手动选择记录文件夹</h3><p>在文件选择窗口选取这台 iPhone 的单个设备文件夹。'+(pref.hint?'文件夹名以 <b>'+esc(pref.hint)+'</b> 开头。':'请确认来源正确。')+'若受限，可在访达中前往下面的目录，将对应文件夹复制到临时位置，保留原名，导入后删除副本。</p><code>~/Library/Biome/streams/restricted/App.InFocus/remote/</code><p>只保存按日汇总，不会自动写入手机。更新后可按新统计预览智能整理。</p><div class="end">'+btn('reveal',svg('folder')+' 在访达中显示','plain')+btn('sync','自动读取','',pref.tag?'':'disabled')+btn('manual','手动选择','primary')+'</div>');
}
async function readDevice(auto=false){
  reading=true;render();
  try{
    const data=await rpc('read');
    online=true;readHint='';configure(data);
    if(pref.tag){
      try{await updateStats(false);}catch(e){focusHint=e.message;}
    }
    if(!auto)toast('已读取最新桌面'+(focusHint?'，使用统计沿用本机缓存':''));
  }catch(e){
    online=false;readHint=e.message;
    if(!auto)problem(e);else if(snap)focusHint='离线时使用上次汇总。';
  }finally{reading=false;render();}
}
function usageWindow(){
 if(!pref.usage){statsHelp();return;}
 const u=pref.usage,ids=appIds(layout()),buckets=[0,0,0,0],total=P.summary(layout(),snap.items,scores).total;
 ids.forEach(i=>buckets[grade(i)]++);
 modal('App 使用情况','<div class="box"><h3>'+(demo?'模拟使用记录':'已读取这台 iPhone 的使用记录')+'</h3><p>'+dates(u)+' · '+u.dates.length+' 天 · '+fmt(total)+' 次前台记录</p><div class="sub">最近记录 '+esc(u.last)+(focusHint?' · 来自本机缓存':'')+'</div></div>'+
 '<div class="card"><h3>桌面上的 '+ids.length+' 个 App</h3><div class="meter">'+buckets.map((n,i)=>n?'<span class="'+tiers[i]+'" style="flex:'+n+'"></span>':'').join('')+'</div>'+
 tags.map((name,i)=>'<div class="usageLine '+tiers[i]+'"><i></i>'+name+' <span class="flex">'+['超过一半天数有记录','超过一半的周有记录','统计期内有少量记录','未观察到前台记录'][i]+'</span><b>'+buckets[i]+'</b></div>').join('')+
 '</div><p>前台次数包括切回 App，不等于点击图标的次数。去掉首尾不完整日，按北京时间统计最多 30 天。网页和小组件不计入。</p><div class="end">'+btn('breakdown','逐页统计')+(demo?'':btn('stats','更新统计'))+btn('close','完成','primary')+'</div>');
}
function review(confirm=false){
 const f=diff(),l=layout(),s=P.summary(l,snap.items,scores);
 let body='<div class="box">'+s.pages+' 页 · '+s.apps+' 个 App · '+s.folders+' 个文件夹 · '+l.library.length+' 个 App 仅在资源库</div>';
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
 panel=name;render();$('side').scrollTop=0;
}
function preview(){
 trial=suggest();mode='draft';render();
}
function sorting(){
 modal('排序与筛选','<div class="quick">'+Object.entries({count:'按前台次数',days:'按活跃天数',last:'按最近使用',name:'按 App 名称'}).map(([key,label])=>btn('sortBy',label+'<span class="flex"></span>'+(sort===key?svg('check',18):''),'','data-key="'+key+'"')).join('')+btn('tab','只看桌面低频 App','spice','data-tab="rare"')+'</div>');
}
function quick(){
 const tools=Object.entries({freq:'频率标记',numbers:'前台次数',actions:'常显移动按钮',swap:'拖动交换位置'});
 modal('更多操作','<div class="quick">'+(demo?'':btn('read',svg('refresh')+'从 iPhone 读取')+btn('stats',svg('chart')+'更新使用统计'))+
 btn('pins',svg('pin')+'固定项目　'+pref.pin.length)+btn('tray',svg('grid')+'暂存区　'+tray.size)+
 (P.folders(draft)?btn('unfold',svg('folder')+'展开所有文件夹'):'')+
 tools.map(([key,label])=>btn(key,label+'<span class="flex"></span><i class="switch"></i>','','role="switch" aria-checked="'+view[key]+'"')).join('')+
 btn('help',svg('help')+'使用说明')+'</div>'+(view.freq?'<div class="legend">'+tags.map((t,i)=>'<span class="'+tiers[i]+'">'+t+'</span>').join('')+'</div>':''));
}
function resetTrial(){trial=null;mode=P.folders(draft)?'current':'draft';resetOptions();render();}
async function run(el){
 if(busy)return;
 const {do:op,id,to,pos}=el.dataset;
 if(op==='close'){close();return;}
 if(op==='help'){
  modal('使用 APPseat','<h3>读取和排列</h3><p>用 USB 连接并解锁 iPhone。启动时读取当前布局。拖到图标上可交换位置，关闭「交换」后可插入排序。点图标查看详细记录，⌘Z 撤销编辑。</p><h3>按频率整理</h3><p>在「智能整理」中预览高频首页，选好后点「保留更改」。其他页面按活跃天数筛选。图钉可让低频 App 留在桌面，手动移出的 App 不会自动补回。</p><h3>暂存和资源库</h3><p>打开「使用频率」里的资源库，或点击图标查看详情，即可移出桌面。小组件和网页入口需留在桌面。</p><h3>写入手机</h3><p>仅「应用到 iPhone」会写入手机。确认前请核对变更，写入后不能用撤销键还原。iOS 可能改变手动留白、隐藏页和专注模式关联。</p><div class="end">'+btn('close','完成','primary')+'</div>');return;
 }
 if(op==='read'){if(demo){location.reload();return;}close();await during('正在读取 iPhone…',()=>readDevice());return;}
 if(!snap){toast('请先连接并读取 iPhone。');return;}
 if(Object.hasOwn(view,op)){view[op]=!view[op];prefs.display=view;persist();render();quick();return;}
 if(['toggle','pin','move','rank','trial','unfold','library','pins','dismiss','pinClear','confirm','reveal'].includes(op))close();
 switch(op){
  case 'apps':case 'suggest':close();setPanel(op);break;
  case 'sortMenu':sorting();break;
  case 'sortBy':sort=el.dataset.key;close();appList(true);break;

  case 'quick':quick();break;
  case 'usage':usageWindow();break;
  case 'stats':statsHelp();break;
  case 'manual':case 'sync':await during('正在统计这台 iPhone 的使用情况…',async()=>{
    try{if(await updateStats(op==='manual')){trial=null;resetOptions();toast('统计已更新，点击智能整理可重新排列。');}}catch(e){focusHint=e.message;statsHelp();}
  });break;
  case 'reveal':await rpc('reveal',{tag:pref.tag||'',folder:pref.folder||''});break;
  case 'breakdown':showUsage();break;
  case 'compare':if(P.folders(draft)){runOp('unfold');return;}mode=mode==='current'?'draft':'current';render();break;
  case 'unfold':commit({draft:P.recommend({items:snap.items,layout:draft},{pin:[],omit:[]})});break;
  case 'undo':replay(history,future);break;
  case 'redo':replay(future,history);break;
  case 'trial':panel='suggest';preview();break;
  case 'cancelTrial':resetTrial();break;
  case 'keep':if(!trial)return;panel='apps';commit({draft:trial,days:options.days,include:options.include,keep:options.keep});toast(demo?'演示草稿仅在本页有效。':'已保留到草稿，手机布局未改变。');break;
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
  case 'review':review(false);break;
  case 'apply':if(online&&editable()&&changed())review(true);break;
  case 'confirm':{
   if(!online||!editable()||!changed())return;
   const payload={base:snap.base,layout:P.check(draft,snap.items)};
   await during('正在写入并回读核对，请保持手机连接…',async()=>{
    try{
     const data=await rpc('apply',payload);if(data.cancelled)return;
     delete pref.custom;persist();configure(data);toast('手机桌面已更新并核对。');
    }catch(e){online=false;throw e;}
   });break;
  }
 }
}
function runOp(op){run({dataset:{do:op}}).catch(problem);}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-do]');if(el&&!el.disabled)run(el).catch(problem);
});
document.addEventListener('keydown',e=>{
 if(busy||$('modal').open)return;
 if(e.target.closest('input,select'))return;
 if(e.key==='Enter'&&e.target.matches('[role=button]')){e.preventDefault();e.target.click();}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();runOp(e.shiftKey?'redo':'undo');}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'){e.preventDefault();setPanel('apps');$('query').focus();}
});
$('query').oninput=()=>{if(!snap)return;if(query()){panel='apps';tab='all';}render();};
$('side').oninput=e=>{if(e.target.id==='days')updateThreshold();};
$('side').onchange=e=>{
 const el=e.target;
 try{

  if(el.id==='preview'){el.checked?preview():resetTrial();return;}
  if(el.id==='days')options.days=Number(el.value);
  if(el.dataset.option)options[el.dataset.option]=el.checked;
  preview();
 }catch(err){resetTrial();problem(err);}
};
function leave(){document.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));}
document.addEventListener('dragstart',e=>{
 const src=e.target.closest('[draggable=true]');if(!src||!editable()){e.preventDefault();return;}
 dragged=src.dataset.id;e.dataTransfer.setData('text/plain','APPseat');e.dataTransfer.effectAllowed='move';
});
const dropTarget=e=>e.target.closest('[draggable=true],[data-to]');
document.addEventListener('dragover',e=>{
 if(!dragged)return;e.preventDefault();leave();
 const t=dropTarget(e);if(t){t.classList.add('over');e.dataTransfer.dropEffect='move';}
});
document.addEventListener('drop',e=>{
 e.preventDefault();const src=dragged;dragged=null;leave();if(!src)return;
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
 preview();P.check(trial,snap.items);resetTrial();usageWindow();close();setPanel('suggest');setPanel('apps');
 future=[];render();$('toast').className='';
};
async function start(){
 document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',svg(b.dataset.icon,b.dataset.icon==='more'?25:b.dataset.icon==='spark'?17:20)));
 $('searchIcon').innerHTML=svg('search',15);
 try{
  if(demo){
    const data=demoData();prefs=data.prefs;configure(data);return;
  }
  prefs=await rpc('prefs');for(const k in view)if(typeof prefs.display?.[k]==='boolean')view[k]=prefs.display[k];
  configure(await rpc('load'));await during('正在读取 iPhone…',()=>readDevice(true));
 }catch(e){problem(e);}
 finally{render();setTimeout(()=>window.smokeReady=true,300);}
}
start();
})();

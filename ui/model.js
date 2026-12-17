// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const Plan = (() => {
  function policy(p = {}) {
    return {days:Math.max(1,Math.min(p.days ?? 10,30)),include:p.include ?? true,filter:p.filter ?? true};
  }
  const clone = a => JSON.parse(JSON.stringify(a));
  const canFilter = (usage,days) => (usage?.dates?.length ?? 0) >= days;
  const flatten = page => page.flatMap(t => typeof t === 'string' ? [t] : t.items);
  const all = l => [l.dock,...l.pages].flatMap(flatten);
  const folders = l => [l.dock,...l.pages].flat().filter(t=>typeof t!=='string').length;
  const same = (l,r) => JSON.stringify([l.dock,l.pages,[...l.library].sort()])===JSON.stringify([r.dock,r.pages,[...r.library].sort()]);
  function stats(items, usage) {
    const result = {};
    for(const [id,it] of Object.entries(items)){
      if(it.kind!=='app')continue;
      const data=(usage?.stats?.[it.bundle]||[]).map(a=>a[0]);
      const days=data.filter(Boolean).length;
      result[id]={count:data.reduce((n,x)=>n+x,0),days,last:days?usage.dates[data.findLastIndex(x=>x>0)]:'',data};
    }
    return result;
  }
  function positions(page,items){
    const cells=Array(24).fill(false);
    return page.map(id=>{
      const {w=1,h=1}=items[id]||{};
      for(let r=0;r<=6-h;r++)for(let c=0;c<=4-w;c+=w){
        const box=Array.from({length:w*h},(_,i)=>(r+Math.floor(i/w))*4+c+i%w);
        if(box.every(i=>!cells[i])){
          box.forEach(i=>cells[i]=true);
          return {r:r+1,c:c+1,w,h};
        }
      }
      throw Error('这一页没有足够的空间，请先移出一个 App。');
    });
  }
  function check(layout,items){
    const ids=[...all(layout),...layout.library];
    if(folders(layout)||ids.length!==new Set(ids).size||ids.length!==Object.keys(items).length||ids.some(id=>!items[id]))
      throw Error('图标清单不一致，请重新读取手机。');
    if(layout.dock.length>4||layout.dock.some(id=>items[id].kind==='widget'))throw Error('Dock 最多放 4 个图标。');
    if(layout.library.some(id=>items[id].kind!=='app'||items[id].bundle!==id))throw Error('仅 App 主图标可移入资源库。');
    if(!layout.pages.length||layout.pages.length>15||layout.pages.some(p=>!p.length))throw Error('请保留 1 至 15 个非空页面。');
    layout.pages.forEach(p=>positions(p,items));
    return layout;
  }
  // Frequent switches within one day have diminishing weight. The newest
  // complete day contributes up to 40% more than the oldest.
  function priority(data,windowDays){
    const span=Math.max(1,windowDays-1);
    return data.reduce((sum,n,i)=>sum+n**0.75*(1+0.4*i/span),0);
  }
  function fillSlots(prior,chosen,items){
    const incoming=chosen.filter(id=>!prior.includes(id));
    const page=[];
    for(const id of prior){
      if(chosen.includes(id))page.push(id);
      else if(incoming.length)page.push(incoming.shift());
    }
    page.push(...incoming);
    // Expanding a folder can fragment the grid even when the total area fits.
    try{positions(page,items);}
    catch{
      const widget=id=>items[id].kind==='widget';
      return [...page.filter(widget),...page.filter(id=>!widget(id))];
    }
    return page;
  }
  function recommend(snap, pref, manual=new Set()){
    const {layout:l,items}=snap, scores=stats(items,pref.usage);
    const {days,include,filter}=policy(pref);
    const filterByDays=filter&&canFilter(pref.usage,days);
    const pin=new Set(pref.pin), omit=new Set(pref.omit);
    const dock=flatten(l.dock), on=all(l);
    if(dock.length>4)throw Error('Dock 含有文件夹，请先在 iPhone 上将其展开。');

    // Protect widgets, web shortcuts and this session's explicit placements.
    const overflow=[],fixed=new Set();
    const rows=l.pages.map(flatten).map(prior=>{
      const chosen=prior.filter(id=>items[id].kind==='widget');
      let space=24-chosen.reduce((n,id)=>n+items[id].w*items[id].h,0);
      for(const id of prior){
        if(items[id].kind==='webclip'||(items[id].kind==='app'&&manual.has(id))){
          if(space>0){chosen.push(id);space--;}
          else overflow.push(id);
          fixed.add(id);
        }
      }
      return {prior,chosen,space};
    });
    const front=rows[0],home=new Set(front.prior);
    const rank=id=>priority(scores[id].data,pref.usage?.dates.length||0)*(home.has(id)?1.12:1);
    const pool=[...on,...l.library].filter(id=>!dock.includes(id)&&!fixed.has(id)&&items[id].kind==='app');
    // The 12% head start prevents near ties from constantly swapping pages.
    const weights=new Map(pool.map(id=>[id,rank(id)]));
    const ranked=pool.sort((a,b)=>weights.get(b)-weights.get(a));
    const first=ranked.filter(id=>(include||on.includes(id))&&!omit.has(id)&&scores[id].count>0&&items[id].bundle===id)
      .slice(0,front.space);
    front.chosen.push(...first);
    front.space-=first.length;
    const remaining=new Set(ranked.filter(id=>{
      if(first.includes(id))return false;
      if(items[id].bundle!==id||pin.has(id))return true;
      if(!filterByDays)return on.includes(id);
      return !omit.has(id)&&(on.includes(id)||include)&&scores[id].days>=days;
    }));
    // Keep enough pages for all survivors and for the last anchored item.
    let left=remaining.size+overflow.length;
    const lastAnchor=rows.findLastIndex(row=>row.chosen.length);
    for(let n=0;n<rows.length||left>0;n++){
      if(n>=15)throw Error('图标无法平铺在 15 页内，请提高活跃天数。');
      if(!rows[n])rows.push({prior:[],chosen:[],space:24});
      const row=rows[n];
      if(left<=0&&n>lastAnchor){rows.length=n;break;}
      left-=row.space;
      const staying=row.prior.filter(id=>remaining.has(id)).slice(0,row.space);
      for(const id of staying)remaining.delete(id);
      row.chosen.push(...staying);
      row.space-=staying.length;
    }
    const arrivals=[...remaining,...overflow];
    // Empty pages cannot be written. Avoid shifting a later widget page if
    // a spare app can fill the gap without displacing a home-screen pick.
    for(const row of rows){
      if(row.chosen.length)continue;
      if(!arrivals.length){
        const donor=rows.slice(1).find(r=>r.chosen.length>1&&r.chosen.some(id=>scores[id]&&!fixed.has(id)));
        if(!donor)break;
        const index=donor.chosen.findLastIndex(id=>scores[id]&&!fixed.has(id));
        arrivals.push(...donor.chosen.splice(index,1));
      }
      row.chosen.push(arrivals.shift());
      row.space--;
    }
    const pages=[];
    for(const {prior,chosen,space} of rows){
      chosen.push(...arrivals.splice(0,space));
      if(chosen.length)pages.push(fillSlots(prior,chosen,items));
    }
    if(!pages.length){
      const id=on.find(id=>!dock.includes(id));
      if(!id)throw Error('至少需要一个页面图标。');
      pages.push([id]);
    }
    const placed=new Set([...dock,...pages.flat()]);
    const library=[...l.library,...on].filter(id=>!placed.has(id));
    return check({dock,pages,library},items);
  }
  function move(l,items,from,target){
    const copy=clone(l);
    let groups=[copy.dock,...copy.pages,copy.library];
    const find=id=>groups.find(g=>g.includes(id));
    const origin=find(from);
    if(!origin)throw Error('找不到这个图标。');
    const i=origin.indexOf(from);
    if(target.id){
      const dest=find(target.id);
      if(!dest)throw Error('请选择可用的目标。');
      const j=dest.indexOf(target.id);
      origin[i]=target.id; dest[j]=from;
    }else{
      let dest=target.to==='library'?copy.library:target.to==='dock'?copy.dock:copy.pages[Number(target.to)];
      if(target.to==='new'){dest=[];copy.pages.push(dest);}
      if(!dest)throw Error('找不到目标页。');
      origin.splice(i,1);dest.push(from);
    }
    copy.pages=copy.pages.filter(p=>p.length);
    return check(copy,items);
  }
  const home=(l,items)=>[...new Set(all(l).filter(id=>items[id].kind==='app').map(id=>items[id].bundle))];
  const location=(l,id)=>l.library.includes(id)?'资源库':flatten(l.dock).includes(id)?'Dock':'第 '+(1+l.pages.findIndex(p=>flatten(p).includes(id)))+' 页';
  return {policy,canFilter,all,flatten,folders,stats,positions,same,check,recommend,move,location,home,clone};
})();
if(typeof module!=='undefined')module.exports=Plan;

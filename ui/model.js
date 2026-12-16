// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const Plan = (() => {
  function policy(p = {}) {
    return {days:Math.max(1,Math.min(p.days ?? 10,30)),include:p.include ?? true,keep:p.keep ?? true,filter:p.filter ?? true};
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
  function recommend(snap, pref){
    const {layout:l,items}=snap, scores=stats(items,pref.usage);
    const {days,include,filter}=policy(pref);
    const filterByDays=filter&&canFilter(pref.usage,days);
    const pin=new Set(pref.pin), omit=new Set(pref.omit);
    const dock=flatten(l.dock), on=all(l);
    if(dock.length>4)throw Error('Dock 含有文件夹，请先在 iPhone 上将其展开。');
    const byCount=(a,b)=>scores[b].count-scores[a].count||scores[b].days-scores[a].days;
    const space=24-flatten(l.pages[0]).filter(id=>items[id].kind!=='app').reduce((n,id)=>n+items[id].w*items[id].h,0);
    const first=new Set([...on,...(include?l.library:[])].filter(id=>
      !dock.includes(id)&&!omit.has(id)&&scores[id]?.count>0&&items[id].bundle===id
    ).sort(byCount).slice(0,space));
    const candidates=[...on,...l.library].filter(id=>{
      if(dock.includes(id)||items[id].kind!=='app')return false;
      if(items[id].bundle!==id||pin.has(id)||first.has(id))return true;
      if(!filterByDays)return on.includes(id);
      return !omit.has(id)&&(on.includes(id)||include)&&scores[id].days>=days;
    });
    const sorted=candidates.slice().sort((a,b)=>Number(first.has(b))-Number(first.has(a))||byCount(a,b));
    // Keep widgets on their original pages. Fill available cells with the most used
    // apps, preserving the previous relative order within each page where possible.
    const clips=on.filter(id=>items[id].kind==='webclip');
    const pages=[];
    for(let n=0;n<l.pages.length||sorted.length||clips.length;n++){
      if(n>14)throw Error('图标无法平铺在 15 页内，请提高活跃天数。');
      const prior=flatten(l.pages[n]||[]);
      const widgets=prior.filter(id=>items[id].kind==='widget');
      const space=24-widgets.reduce((a,id)=>a+items[id].w*items[id].h,0);
      const reserved=clips.filter(id=>prior.includes(id)).slice(0,space);
      reserved.forEach(id=>clips.splice(clips.indexOf(id),1));
      const chosen=sorted.splice(0,space-reserved.length);
      if(n>=l.pages.length-1)reserved.push(...clips.splice(0,space-reserved.length-chosen.length));
      const page=prior.filter(id=>widgets.includes(id)||chosen.includes(id)||reserved.includes(id));
      page.push(...chosen.filter(id=>!page.includes(id)),...reserved.filter(id=>!page.includes(id)));
      if(page.length)pages.push(page);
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
  function summary(l,items,scores){
    const ids=home(l,items);
    const total=Object.keys(scores).reduce((sum,id)=>sum+(items[id].bundle===id?scores[id].count:0),0);
    const count=ids.reduce((sum,id)=>sum+(scores[id]?.count||0),0);
    return {apps:ids.length,pages:l.pages.length,folders:folders(l),count,total,cover:total?(100*count/total).toFixed(1):'—'};
  }
  const location=(l,id)=>l.library.includes(id)?'资源库':flatten(l.dock).includes(id)?'Dock':'第 '+(1+l.pages.findIndex(p=>flatten(p).includes(id)))+' 页';
  return {policy,canFilter,all,flatten,folders,stats,positions,same,check,recommend,move,summary,location,home,clone};
})();
if(typeof module!=='undefined')module.exports=Plan;

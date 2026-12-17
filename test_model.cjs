// SPDX-License-Identifier: GPL-3.0-or-later
const P=require('./ui/model.js'),assert=require('node:assert/strict');
const ids=Array.from({length:41},(_,i)=>'app'+i);
const items=Object.fromEntries(ids.map(id=>[id,{kind:'app',name:id,bundle:id,w:1,h:1}]));
items.widget={kind:'widget',name:'widget',bundle:'x',w:4,h:2};
items.link={kind:'webclip',name:'link',bundle:'link',w:1,h:1};
const layout={dock:ids.slice(0,4),pages:[['widget',...ids.slice(4,17)],['link',{name:'folder',items:ids.slice(17,40)}]],library:['app40']};
const snap={items,layout},dates=Array.from({length:27},(_,i)=>String(i+1));
const stats=Object.fromEntries(ids.map((b,i)=>[b,dates.map((_,j)=>[j<10?i:0,0,0,0])]));
stats.app4=dates.map((_,j)=>[j===1?800:0,0,0,0]);
const pref={days:15,include:false,pin:[],omit:[],usage:{stats,dates}};
assert.deepEqual(P.policy(),{days:10,include:true,filter:true});
assert.deepEqual(P.policy({days:14,keep:false,include:false,filter:false}),{days:14,include:false,filter:false});
const defaults=P.recommend(snap,{usage:pref.usage});
assert(defaults.pages[0].includes('app40'));
assert.deepEqual(defaults.pages[0].slice(0,2),['widget','app4']);
assert.deepEqual(defaults.dock,layout.dock);
assert(defaults.pages[1].includes('link'));
assert(P.recommend(snap,{usage:pref.usage,omit:['app40']}).library.includes('app40'));
const boundary={...stats,app5:stats.app5.slice(0,9)};
const filtered=P.recommend(snap,{usage:{stats:boundary,dates}});
assert(filtered.library.includes('app5'));
assert(filtered.pages[1].includes('app6'));
const unfiltered=P.recommend(snap,{usage:{stats:boundary,dates},filter:false});
assert.deepEqual(unfiltered.library,[]);
assert(unfiltered.pages[0].includes('app40')&&unfiltered.pages[1].includes('app5'));
assert.deepEqual(P.recommend(snap,{...pref,filter:false}).library,layout.library);
assert.equal(P.policy({usage:{dates:dates.slice(0,7)}}).days,10);
function historyFor(n){
  return {dates:dates.slice(0,n),stats:Object.fromEntries(ids.map(id=>[id,boundary[id].slice(0,n)]))};
}
for(const n of [7,8,9]){
  const usage=historyFor(n);
  const short=P.recommend(snap,{usage});
  assert.deepEqual(short.library,[]);
  assert(short.pages[0].includes('app40'));
  assert(short.pages[1].includes('app5'));
  assert.deepEqual(P.recommend(snap,{usage,omit:['app40']}).library,['app40']);
  assert.deepEqual(P.recommend(snap,{usage,include:false,omit:['app5']}).library,layout.library);
}
assert.deepEqual(P.recommend(snap,{usage:historyFor(10)}).library,['app5']);
assert.deepEqual(P.recommend(snap,{usage:historyFor(10),days:15}).library,[]);
const manual=historyFor(7);
delete manual.stats.app5;
assert.deepEqual(P.recommend(snap,{usage:manual}).library,[]);
assert.deepEqual(P.recommend(snap,{usage:manual,days:7}).library,['app5']);
assert.deepEqual(P.recommend(snap,{usage:manual,days:7,pin:['app5']}).library,[]);
const a=P.recommend(snap,pref);
assert.equal(P.folders(a),0);
assert.deepEqual(a.dock,layout.dock);
assert.deepEqual(a.pages[1],['link']);
assert(a.pages[0].includes('app4')&&a.pages[0].includes('app39'));
assert(a.library.includes('app40'));
const b=P.recommend(snap,{...pref,include:true,pin:['app5']});
assert(b.pages[0].includes('app40'));
assert(b.pages[1].includes('app5'));
assert.equal(P.all(b).length+b.library.length,Object.keys(items).length);
assert.throws(()=>P.move(a,items,'widget',{to:'library'}));
assert.throws(()=>P.move(a,items,'link',{to:'library'}));
assert.throws(()=>P.move(a,items,'app40',{to:0}));
const c=P.move(a,items,'app4',{id:'app40'});
assert(c.library.includes('app4'));
assert(P.same(a,P.move(c,items,'app40',{id:'app4'})));
assert.deepEqual(P.recommend(snap,{pin:[],omit:[]}).library,layout.library);
const pair={items:{...items,other:{...items.widget,name:'other',bundle:'y'}},
  layout:{dock:layout.dock,pages:[['other','widget',...ids.slice(4,12)],ids.slice(12,36),['link',...ids.slice(36,40)]],library:layout.library}};
const initial=P.clone(pair.layout);
const optimized=P.recommend(pair,{usage:pref.usage});
assert.deepEqual(pair.layout,initial);
assert.deepEqual(optimized.pages[0],['other','widget','app4',...ids.slice(34).reverse()]);
assert.deepEqual(optimized.dock,initial.dock);
assert(optimized.pages[2].includes('link'));
// A stale ordering preference must not reshuffle apps that stay on the same page.
const home=['widget','app7','app9','link','app5','app4'];
const familiar={items,layout:{dock:layout.dock,pages:[home],library:ids.slice(4).filter(id=>!home.includes(id))}};
for(const keep of [false,true,undefined]){
  const plan=P.recommend(familiar,{usage:pref.usage,include:false,keep});
  assert.deepEqual(plan.pages,[home]);
}
// A full page with one borderline slot. The other 23 apps always qualify.
const full=ids.slice(0,24),next=ids[24];
const dense={items:Object.fromEntries(ids.slice(0,25).map(id=>[id,items[id]])),
  layout:{dock:[],pages:[full,[next]],library:[]}};
const daily=(n,days=20,start=0)=>dates.map((_,i)=>[i>=start&&i<start+days?n:0]);
function compete(resident,challenger,manual){
  const stats=Object.fromEntries(full.map(id=>[id,daily(20,27)]));
  stats.app0=resident;stats[next]=challenger;
  const prefs={usage:{dates,stats},filter:false};
  const result=P.recommend(dense,prefs,manual);
  assert(P.same(result,P.recommend({...dense,layout:result},prefs,manual)));
  return result.pages;
}
const regular=daily(5),nearTie=daily(5);
nearTie[0]=[6];
assert.deepEqual(compete(regular,nearTie),dense.layout.pages);
assert.deepEqual(compete(regular,daily(101,1,26)),dense.layout.pages);
const swap=[[next,...full.slice(1)],['app0']];
assert.deepEqual(compete(daily(101,1),regular),swap);
assert.deepEqual(compete(daily(5,7),daily(5,7,20)),swap);
assert.deepEqual(compete(regular,daily(12)),swap);
assert.deepEqual(compete(regular,daily(12),new Set(['app0',next])),dense.layout.pages);

// Flattening the folder would otherwise leave no contiguous 4 × 4 space.
const mixed={items:{app0:items.app0,app1:items.app1,link:items.link,
  small:{kind:'widget',w:2,h:2},large:{kind:'widget',w:4,h:4}},
  layout:{dock:[],pages:[['link',{name:'folder',items:['app0','app1']},'small','large']],library:[]}};
const flat=P.recommend(mixed,{filter:false});
assert.deepEqual(flat.pages,[['small','large','link','app0','app1']]);
assert(P.same(flat,P.recommend({...mixed,layout:flat},{filter:false})));
console.log('Layout checks passed');

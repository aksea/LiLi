// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Only the standalone browser preview calls this. No files or device data.
function demoData(){
  const apps=[
    ['通话','20b887','M5 3h4l2 6-3 2q1 4 5 5l2-3 6 2v4q0 3-5 2Q5 19 3 8 2 3 5 3Z',25,4],
    ['对话','3679e6','M3 12a9 8 0 1 1 5 7l-5 2 1-5Z M8 12h.1m4 0h.1m4 0h.1',28,25],
    ['浏览','24a5d7','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M16 8l-2 6-6 2 2-6Z',27,9],
    ['镜头','50596d','M3 7h4l2-3h6l2 3h4v13H3Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',23,5],
    ['日程','f15f51','M4 6h16v15H4Z M8 3v5m8-5v5M8 13h3m2 0h3m-8 4h3',21,5],
    ['天气','4599ef','M7 19a4 4 0 1 1 0-8 5 5 0 0 1 10 0 4 4 0 0 1 0 8Z M5 3v2m-3 1 1 1m5-3L7 5',18,4],
    ['随手记','f4ac35','M5 3h14v18H5Z M9 8h6m-6 4h6m-6 4h3',26,7],
    ['时钟','383951','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 3',20,3],
    ['听歌','eb5277','M10 17a3 3 0 1 1-3-3h3V6l10-2v11a3 3 0 1 1-3-3h3',28,10],
    ['出行','04a59b','M4 11l16-7-6 16-3-7Z',25,6],
    ['心情','f18b49','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M8 14q4 6 8 0M9 9v1m6-1v1',5,1],
    ['相册','9571de','M3 4h18v16H3Z M3 16l5-5 4 4 3-3 6 6M15 8h.2',24,4],
    ['邮件','4677d7','M3 5h18v14H3Z M3 6l9 7 9-7',22,4],
    ['书架','b36c40','M4 5v14m5-14v14m4-14v14m3-14 4 14',22,3],
    ['手账','ad73c4','M5 3h14v18H5Z M10 3v18m4-13h2',3,1],
    ['钱包','388987','M20 7H4V5l13-2v4m3 0v13H4V7m16 5h-6v4h6',20,5],
    ['播客','8c62d4','M7 16a7 7 0 1 1 10 0M9 13a4 4 0 1 1 6 0m-3-2v10',14,2],
    ['运动','e67445','M2 12h5l3-8 4 16 3-8h5',22,4],
    ['画板','ec5c83','M4 20l1-5L16 4q4-2 4 3L9 18Z M14 6l4 4',5,2],
    ['读报','52637c','M4 4h16v16H4Z M8 9h8m-8 4h3m-3 3h3m4-3h1v3h-1Z',23,4],
    ['清单','33976b','M4 12l5 5L20 6',27,11],
    ['云盘','519ee3','M6 18a4 4 0 1 1 0-8 6 6 0 0 1 12 0 4 4 0 1 1 0 8 M12 21V10m-4 4 4-4 4 4',14,1],
    ['录音','e55845','M4 10v4m4-8v12m4-15v18m4-14v10m4-7v4',4,1],
    ['计算器','495469','M4 3h16v18H4Z M8 8h8M9 13h.2m5 0h.2m-5 4h.2m5 0h.2',12,2],
    ['影院','845fd1','M3 5h18v14H3Z M10 9l5 3-5 3Z',26,8],
    ['购物','f59b29','M3 4h3l3 12h10l2-8H7m3 12h.2m7 0h.2',17,3],
    ['旅行','4588c3','M3 7h18v12H3Z M9 7V4h6v3M8 7v12m8-12v12',2,1],
    ['收藏','da688e','M6 3h12v18l-6-4-6 4Z',6,1],
    ['计步','75a83c','M13 5a2 2 0 1 1 4 0 2 2 0 1 1-4 0M5 11l5-3 5 4h5m-8-3-3 6 5 2v5M3 20l4-2',11,1],
    ['词典','776855','M12 20Q7 17 3 18V5q5-1 9 2 4-3 9-2v13q-4-1-9 2V7',13,2],
    ['地铁','0f9b92','M5 4q7-3 14 0v13H5Z M5 11h14M9 17l-3 4m9-4 3 4M9 14h.2m6 0h.2',26,6],
    ['翻译','4c76cc','M2 6h11M8 3v3m3 0q-2 8-8 10m2-7 5 5m1 6 5-12 5 12m-8-4h6',4,1]
  ];
  const items={},icons={},stats={};
  const now=Date.now()+8*3600000;
  const dates=Array.from({length:28},(_,j)=>new Date(now-(28-j)*86400000).toISOString().slice(0,10));
  const ids=apps.map(([name,color,path,days,rate],i)=>{
    const bundle='demo.'+i, canvas=document.createElement('canvas');
    canvas.width=canvas.height=144;
    const ctx=canvas.getContext('2d');
    ctx.scale(6,6);
    const fill=ctx.createLinearGradient(0,0,0,24);
    fill.addColorStop(0,'#'+color+'cc');fill.addColorStop(1,'#'+color);
    ctx.fillStyle=fill;ctx.fillRect(0,0,24,24);
    ctx.translate(1.8,1.8);ctx.scale(.85,.85);
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.lineCap=ctx.lineJoin='round';ctx.stroke(new Path2D(path));
    icons[bundle]=canvas.toDataURL().split(',')[1];
    items[bundle]={kind:'app',bundle,name,w:1,h:1};
    stats[bundle]=dates.map((_,j)=>[(j*11+i)%28<days?rate+(i+3*j)%4:0,0,0,0]);
    return bundle;
  });
  for(const [id,k] of [['w1',4],['w2',5]])items[id]={...items[ids[k]],kind:'widget',w:2,h:2};
  const layout={dock:ids.slice(0,4),pages:[['w1','w2',...ids.slice(4,20)],ids.slice(20,30)],library:ids.slice(30)};
  const usage={dates,stats,last:new Date(now).toISOString().slice(0,16).replace('T',' ')};
  return {snapshot:{items,layout,icons,device:'demo',base:'sample'},prefs:{byDevice:{demo:{usage}}}};
}

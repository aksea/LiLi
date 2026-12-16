// SPDX-License-Identifier: GPL-3.0-or-later
/* App.InFocus / SEGB v2. Decode only focus, date, bundle id and transition.
   The numeric filename and 2001 epoch follow homescreen-mcp's usage.py.
   Files and individual event times stay outside every exported report. */
const Focus = (() => {
  const epoch = 978307200, decoder = new TextDecoder(), dayMs = 86400000;
  function decode(bytes, begin, end) {
    let i=begin, fields={};
    function v() {
      let x=0;
      for(let j=0; j<10 && i<end; j++){
        const c=bytes[i++];
        x += (c&127)*2**(7*j);
        if(c<128) return x;
      }
      throw Error('记录中的整数不完整');
    }
    while(i<end) {
      const tag=v(), key=tag>>>3, wire=tag&7;
      if(!key) throw Error('记录格式不符');
      if(wire===0) fields[key]=v();
      else if(wire===1) {
        if (key===4) fields[4]=new DataView(bytes.buffer,bytes.byteOffset+i,8).getFloat64(0,true);
        i+=8;
      } else if(wire===2) {
        const n=v();
        if(key===1||key===6) fields[key]=decoder.decode(bytes.subarray(i,i+n));
        i+=n;
      } else if(wire===5) i+=4;
      else throw Error('不支持的记录字段');
    }
    if(i!==end) throw Error('记录被截断');
    return fields;
  }
  function parse(bytes, known, out, now) {
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(bytes.length<48||view.getUint32(0,false)!==0x53454742||view.getUint32(16,true)!==10)
      throw Error('不是支持的 App.InFocus 文件');
    const size=view.getUint32(4,true), limit=bytes.length-16*size;
    let begin=40;
    for(let j=1;j<=size;j++){
      const ptr=bytes.length-16*j, end=32+view.getUint32(ptr,true),
        status=view.getUint32(ptr+4,true), stamp=view.getFloat64(ptr+8,true);
      if(status===4 && end===32) continue;
      if(end<begin||end>limit) throw Error('文件索引不完整');
      if(status===1) {
        const f=decode(bytes,begin,end);
        if(!Number.isFinite(stamp)||!(Math.abs(f[4]-stamp)<0.001)||![1,0].includes(f[3])||!f[6])
          throw Error('记录时间或前台标记无法核对');
        const b=f[6], ms=(stamp+epoch)*1000;
        if(f[3]===1&&f[2]===1&&known.has(b)&&ms<=now&&ms>now-65*dayMs) {
          const label=(f[1]||'').match(/transitionReason\.([a-zA-Z]+)/)?.[1]||'';
          const src=label==='homescreen'?1:label.startsWith('appLibrary')?2:label==='spotlight'?3:0;
          out.set(b+'@'+stamp,[b,ms,src]);
        }
      } else if(status!==3) throw Error('文件含未知状态的记录');
      begin=Math.ceil(end/4)*4+8;
    }
  }
  function summarize(records, now=Date.now()){
    const day=t=>Math.floor((t+8*3600000)/dayMs), fmt=d=>new Date(d*dayMs).toISOString().slice(0,10);
    const events=[...records.values()].sort((a,b)=>a[1]-b[1]);
    if(events.length<2) throw Error('没有可匹配的 iPhone 前台记录');
    const first=events[0][1], last=events.at(-1)[1];
    const hi=day(last), lo=Math.max(day(first)+1,hi-30);
    if(hi-lo<7) throw Error('首尾两天之外可用数据不足 7 天，已保留原统计');
    const dates=Array.from({length:hi-lo},(_,i)=>fmt(lo+i)), stats={}, signals=new Set();
    const perDay=Array(dates.length).fill(0);
    for(const [b,t,src] of events) {
      const i=day(t)-lo;
      if(i===dates.length){ signals.add(b); continue; }
      if(i<0||i>=dates.length) continue;
      const s=stats[b]??=Array.from(dates,()=>[0,0,0,0]);
      s[i][0]++; if(src) s[i][src]++; perDay[i]++;
    }
    if(perDay.some(n=>!n)) throw Error('统计窗口内有整天缺失的记录，请检查同步情况');
    return {dates,stats,signals:[...signals],last:new Date(last+28800000).toISOString().slice(0,16).replace('T',' '),stale:now-last>3*dayMs};
  }
  return {parse,summarize};
})();
if(typeof module!=='undefined') module.exports=Focus;

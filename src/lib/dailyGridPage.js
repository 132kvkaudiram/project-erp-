import {prepareCloudBox} from './cloudGridOcr.js';

// A row always retains both physical columns, including a read-only companion
// during a targeted retry. Do not stretch or resize the prepared digit tiles.
export function renderPairedDailyPage(jobs,options={}){
 const columns=[...new Set(jobs.map(j=>j.col))].sort((a,b)=>a-b);
 const rows=[...new Set(jobs.map(j=>j.hour))].sort((a,b)=>a-b);
 const lane=Math.max(...jobs.map(j=>j.box.width))+12,header=30;
 const heights=rows.map(row=>Math.max(...jobs.filter(j=>j.hour===row).map(j=>j.box.height))+32);
 const tops=heights.map((_,i)=>header+heights.slice(0,i).reduce((a,b)=>a+b,0));
 const canvas=document.createElement('canvas');canvas.width=lane*columns.length;canvas.height=header+heights.reduce((a,b)=>a+b,0);
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle='#111';ctx.font='bold 18px monospace';
 columns.forEach((col,i)=>{const field=jobs.find(j=>j.col===col).field;ctx.fillText(field==='prev'?'PREVIOUS':field==='curr'?'PRESENT':'DIFFERENCE',i*lane+8,22)});
 for(const job of jobs){const x=columns.indexOf(job.col)*lane,index=rows.indexOf(job.hour),y=tops[index];
  ctx.strokeStyle='#aaa';ctx.strokeRect(x+.5,y+.5,lane-1,heights[index]-1);
  ctx.fillStyle='#111';ctx.fillText(`${job.id}${job.contextOnly?' CONTEXT':''}`,x+8,y+23);
  const tile=prepareCloudBox(job.box,options);ctx.drawImage(tile,x+Math.round((lane-tile.width)/2),y+29);
 }
 return canvas;
}

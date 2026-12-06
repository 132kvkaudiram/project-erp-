import {prepareCloudBox} from './cloudGridOcr.js';

// Daily readings are long numbers in short boxes. A dedicated paired layout
// spends pixels on the two readings, instead of ERP-sized empty tile margins.
export function dailyMeterPageLayout(jobs){
 if(!jobs.length)throw Error('Daily OCR page needs at least one meter box.');
 const columns=[...new Set(jobs.map(j=>j.col))].sort((a,b)=>a-b),rows=[...new Set(jobs.map(j=>j.hour))].sort((a,b)=>a-b);
 const laneWidth=Math.max(...jobs.map(j=>j.box.width))+12,header=34;
 let y=header;
 const rowTops=new Map(),rowHeights=new Map();
 for(const row of rows){const height=Math.max(...jobs.filter(j=>j.hour===row).map(j=>j.box.height))+29;rowTops.set(row,y);rowHeights.set(row,height);y+=height;}
 return {width:laneWidth*columns.length,height:y,laneWidth,header,columns,rows,positions:jobs.map(j=>({id:j.id,x:columns.indexOf(j.col)*laneWidth,y:rowTops.get(j.hour),height:rowHeights.get(j.hour)}))};
}
export function renderDailyMeterPage(jobs,options={}){
 const layout=dailyMeterPageLayout(jobs),canvas=document.createElement('canvas');canvas.width=layout.width;canvas.height=layout.height;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 for(const [i,col] of layout.columns.entries()){
  const field=jobs.find(j=>j.col===col).field;ctx.fillStyle='#111';ctx.font='bold 17px monospace';ctx.fillText(field==='prev'?'PREVIOUS':field==='curr'?'PRESENT':String(field).toUpperCase(),i*layout.laneWidth+8,23);
 }
 jobs.forEach((j,i)=>{
  const {x,y,height}=layout.positions[i];ctx.strokeStyle='#aaa';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,layout.laneWidth-1,height-1);
  ctx.fillStyle='#111';ctx.font='bold 17px monospace';ctx.fillText(`${j.id}${j.contextOnly?' CONTEXT':''}`,x+7,y+21);
  const tile=prepareCloudBox(j.box,options);ctx.drawImage(tile,x+Math.round((layout.laneWidth-tile.width)/2),y+26);
 });
 return canvas;
}

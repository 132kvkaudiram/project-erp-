import {dailyRowWeights} from './offlineGrid.js';
import {shortDailySpareRows} from './gridCellGeometry.js';

// Detect every PRINTED row, including spares, before regrouping by meter ID.
// A spare row must never renumber the readings below it.
export function dailyAlignmentLayout(rows,previousKeys=[]){
 if(!Array.isArray(rows)||!rows.length)throw Error('Daily Energy की मीटर सूची चाहिए।');
 const weights=dailyRowWeights(rows),boundaries=[0];
 for(const weight of weights)boundaries.push(boundaries.at(-1)+weight);
 return {columnWeights:[1,1],weights,boundaries,physicalRows:boundaries.at(-1),labels:rows.map(r=>r.label)};
}
export function groupDailyAlignedRows(cal,rows,previousKeys=[],{enforceAuditRules=false}={}){
 const layout=dailyAlignmentLayout(rows,previousKeys);
 if(cal.xs.length!==layout.columnWeights.length+1||cal.ys.length!==layout.physicalRows+1)throw Error('ऊर्जा ग्रिड की printed rows और मीटर सूची मेल नहीं खातीं।');
 const physicalHeights=cal.ys.slice(1).map((y,i)=>y-cal.ys[i]).filter(Number.isFinite).filter(n=>n>0);
 physicalHeights.sort((a,b)=>a-b);
 const middle=Math.floor(physicalHeights.length/2);
 const medianPhysicalHeight=physicalHeights.length?(physicalHeights[middle]+physicalHeights[Math.floor((physicalHeights.length-1)/2)])/2:0;
 const ys=layout.boundaries.map(i=>cal.ys[i]);
 const dailyAlignment={physicalRowCount:layout.physicalRows,rowBoundaries:layout.boundaries,meterKeys:rows.map(r=>r.key),medianPhysicalHeight};
 if(enforceAuditRules){
  const short=shortDailySpareRows(ys,dailyAlignment);
  if(short.length){
   const error=Error(`${rows[short[0]].label||rows[short[0]].key} की खाली पंक्ति सहित दोनों खानों की ऊँचाई जाँचें।`);
   error.code='DAILY_SPARE_ROW_MISMATCH';
   error.meterKeys=short.map(i=>rows[i].key);
   throw error;
  }
 }
 return {...cal,ys,dailyPreviousKeys:[...previousKeys],dailyReadBoth:true,preserveCellEdges:true,dailyAlignment};
}

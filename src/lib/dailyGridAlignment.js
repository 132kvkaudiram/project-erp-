import {dailyRowWeights} from './offlineGrid.js';

// Detect every PRINTED row, including spares, before regrouping by meter ID.
// A spare row must never renumber the readings below it.
export function dailyAlignmentLayout(rows,previousKeys=[]){
 if(!Array.isArray(rows)||!rows.length)throw Error('Daily Energy की मीटर सूची चाहिए।');
 const weights=dailyRowWeights(rows),boundaries=[0];
 for(const weight of weights)boundaries.push(boundaries.at(-1)+weight);
 return {columnWeights:[1,1],weights,boundaries,physicalRows:boundaries.at(-1),labels:rows.map(r=>r.label)};
}
export function groupDailyAlignedRows(cal,rows,previousKeys=[]){
 const layout=dailyAlignmentLayout(rows,previousKeys);
 if(cal.xs.length!==layout.columnWeights.length+1||cal.ys.length!==layout.physicalRows+1)throw Error('ऊर्जा ग्रिड की printed rows और मीटर सूची मेल नहीं खातीं।');
 return {...cal,ys:layout.boundaries.map(i=>cal.ys[i]),dailyPreviousKeys:[...previousKeys],dailyReadBoth:true,preserveCellEdges:true,
  dailyAlignment:{physicalRowCount:layout.physicalRows,rowBoundaries:layout.boundaries,meterKeys:rows.map(r=>r.key)}};
}

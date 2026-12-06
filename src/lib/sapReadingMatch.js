// The upload wire uses MM-DD-YYYY; the SAP display normally uses DD.MM.YYYY.
export function normalizeSapDate(value,wire=false){
 const s=String(value||'').trim(),m=s.match(/^(\d{1,4})[.\/-](\d{1,2})[.\/-](\d{1,4})$/);
 if(!m)return null;
 const [year,month,day]=m[1].length===4?[+m[1],+m[2],+m[3]]:wire||s.includes('/')?[+m[3],+m[1],+m[2]]:[+m[3],+m[2],+m[1]];
 if(year<2000||month<1||month>12||day<1||day>31)return null;
 return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
export function normalizeSapTime(value){
 const m=String(value||'').trim().match(/^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(AM|PM)?$/i);
 if(!m)return null;let hour=+m[1];
 if(m[4]){if(hour<1||hour>12)return null;hour=hour%12+(/pm/i.test(m[4])?12:0)}
 if(hour>23||+m[2]>59||+(m[3]||0)>59)return null;
 return `${String(hour).padStart(2,'0')}:${m[2]}:${m[3]||'00'}`;
}
export function expectedLastSapReadings(text){
 const byPoint=new Map();
 for(const line of String(text||'').split(/\r?\n/)){
  const c=line.split('\t');if(![11,12].includes(c.length)||!/^\d+$/.test(c[3]))continue;
  const date=normalizeSapDate(c[5],true),time=normalizeSapTime(c[6]),value=Number(c[7]),point=String(Number(c[3]));
  if(!date||!time||!c[7].trim()||!Number.isFinite(value))continue;
  const next={point,date,time,value},old=byPoint.get(point);
  if(!old||date+' '+time>=old.date+' '+old.time)byPoint.set(point,next);
 }
 return [...byPoint.values()];
}
// Receives visible ALV cells only. Virtual/paginated rows outside the viewport
// cannot be declared verified; a heading alone never confirms a reading.
export function matchSapVisibleRows(expected,rows,normalizeDate,normalizeTime){
 const header=rows.find(row=>row.some(c=>/date of measurement/i.test(c))&&row.some(c=>/measurement reading/i.test(c)));
 if(!header)return {matched:0,expected:expected.length,confirmed:false};
 const col=regex=>header.findIndex(c=>regex.test(String(c).trim())),point=col(/^(?:measuring point|meas\.?\s*point|measurement point)$/i),date=col(/date of measurement/i),time=col(/time of measurement/i),value=col(/^measurement reading$/i);
 const found=new Set();
 if([point,date,time,value].every(i=>i>=0))for(const row of rows){
  const p=String(Number(row[point])),d=normalizeDate(row[date]),t=normalizeTime(row[time]),raw=String(row[value]??'').trim().replace(/\s/g,'');
  const n=/^-?\d+(?:\.\d+)?$/.test(raw)?Number(raw):/^-?\d+,\d{1,3}$/.test(raw)?Number(raw.replace(',','.')):NaN;
  if(expected.some(e=>e.point===p&&e.date===d&&e.time===t&&e.value===n))found.add(p);
 }
 return {matched:found.size,expected:expected.length,confirmed:expected.length>0&&found.size===expected.length};
}

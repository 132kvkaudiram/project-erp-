// Human source-photo review of existing PHONE OCR, not a new PC OCR request.
// Owner confirmed 07:00 TF2 MW = 9.3 and the two queried oil cells = 50 on 14 Oct 2026.
import {readFile,writeFile} from 'node:fs/promises';
import {OFFLINE_FIELDS} from '../src/lib/offlineGrid.js';
const source=JSON.parse(await readFile('verification/mobile-keys-1.3.57/remaining-day-source-review.json','utf8'));
const hours=[1,2,3,4,5,6,7,8,9,10,11,12,17,18,19,20,21,22,23,24];
const columns={
 CUR_GOLA:[90,86,82,104,116,120,120,100,90,83,75,86,78,49,128,122,124,109,111,108],
 V132:[137,138,139,138,137,135,134,135,135,136,138,137,134,134,133,137,136,136,136,138],
 WIND_TF1:[44,43,42,42,42,42,47,44,44,48,48,48,49,50,50,49,50,50,49,49],
 V33_TF1:[34,34,34,34,34,33,33,33,33,33,33,34,35,33,33,34,33,34,33,34],
 CUR_TF1:[60,58,56,69,76,80,79,66,60,55,50,57,52,32,85,81,82,73,74,72],
 OIL_TF1:[47,47,46,46,46,46,48,48,48,50,48,50,52,52,51,50,52,51,51,51],
 LOAD_TF1:['13.4','13.0','12.4','14.8','17.2','18.2','18.6','11.6','10.6','11.4','10.4','12.2','11.0','5.2','19.4','18.0','17.6','16.2','16.0','15.6'],
 WIND_TF2:[46,44,44,44,44,46,46,46,46,46,46,46,48,50,49,49,50,49,49,49],
 V33_TF2:[34,34,34,34,34,33,33,33,33,33,33,34,34,34,34,34,33,34,34,34],
 CUR_TF2:[30,28,26,35,40,40,41,34,30,28,25,29,26,16,43,41,42,36,37,36],
 OIL_TF2:[49,49,48,48,48,50,50,50,50,50,50,50,53,53,52,52,52,52,52,52],
 LOAD_TF2:['6.8','6.5','6.2','7.4','8.6','9.1','9.3','5.8','5.3','5.7','5.2','6.1','5.5','2.5','9.7','9.1','8.8','8.1','8.0','7.8'],
 CUR_GOEL:[6,6,6,6,7,7,8,7,7,8,8,8,6,8,7,8,8,8,8,8],
 CUR_TEHSIL:[30,28,26,30,33,34,34,32,31,34,29,28,0,0,56,45,40,36,33,32],
 CUR_BASGAON:[94,90,86,97,121,120,116,68,93,86,78,82,64,0,61,96,128,93,110,106],
 CUR_UNVAL:[80,78,76,104,102,106,101,84,77,69,62,64,55,0,130,105,92,87,83,82],
 CUR_GAJPUR:[46,44,42,48,50,39,53,48,42,39,25,36,41,0,73,60,54,51,49,47],
 CUR_TFI:[70,66,60,70,76,86,86,70,40,57,57,57,63,95,102,88,83,79,76,75],
 CUR_TFII:[72,70,66,70,80,90,90,76,69,38,42,65,74,99,98,91,82,83,81,77],
 CUR_CAP:[0,0,0,0,0,0,0,0,0,0,0,0,0,186,105,186,0,0,0,0],
};
const readings=hours.flatMap((hour,i)=>OFFLINE_FIELDS.map(f=>{
 if(columns[f.key]?.length!==hours.length)throw Error('Review vector length: '+f.key);
 const old=source.readings.find(c=>c.hour===hour&&c.key===f.key),col=f.key==='V132'?9:f.cols[0],value=String(columns[f.key][i]);
 return {...old,value,originalOcrValue:old.value,anchorCol:col,phaseValues:f.cols.length===3&&value!==''?{[col]:value}:undefined,estimatedCols:[],status:((hour===7&&f.key==='LOAD_TF2')||([10,12].includes(hour)&&f.key==='OIL_TF1'))?'owner-confirmed':value===''?'owner-confirmation-needed':'photo-reviewed',reason:value===''?'कटे/ओवरराइट अंक; स्टेशन अधिकारी से पुष्टि बाकी।':'',phaseMode:'reference',manualReview:'Literal anchor reviewed against phone-exported original source strips; companion phases will be explicitly estimated on APK.'};
}));
const record={date:'2026-10-12',mode:'erp',provider:'openrouter',phaseMode:'reference',readingDate:'2026-10-12',hours,readings,models:source.sources.flatMap(s=>s.models).filter((v,i,a)=>a.indexOf(v)===i),partial:false,reviewed:false,at:Date.now()};
await writeFile('verification/mobile-keys-1.3.58/remaining-day-reviewed-anchor-input.json',JSON.stringify(record,null,2));
console.log({hours,reviewed:readings.filter(c=>c.value!=='').length,total:readings.length,pending:readings.filter(c=>c.value==='').map(c=>({hour:c.hour,key:c.key})),noUpload:true});

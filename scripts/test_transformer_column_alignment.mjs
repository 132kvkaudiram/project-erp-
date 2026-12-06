import assert from 'node:assert/strict';
import {assembleCloudReadings} from '../src/lib/cloudGridOcr.js';
import {canonicalFromGridReadings} from '../src/lib/offlineGrid.js';
import {approveErpReadings, refreshedApprovalCoverage} from '../src/lib/erpReadingApproval.js';
import {applyStationTemperatureEstimates} from '../src/config/erpStationRules.js';

const jobs=[], samples={};
function add(hour, tf, vals) {
 for (const [i,prefix] of ['OIL','LOAD','MVA'].entries()) {
  const key=prefix+'_TF'+tf, id=hour+'-'+key;
  jobs.push({id, key, hour, col:(tf===1?16:25)+i, evidencePhoto:'original-box'});
  samples[id]={raw:vals[i], confidence:.99};
 }
}
add(9,1,['11.8','12.6','5']);
add(9,2,['5.9','6.3','']);
add(10,1,['47','11.8','12.6']);
add(10,2,['44','5.9','6.3']);
const rows=assembleCloudReadings(jobs,samples);
const withWind=rows.map(r=>r.key==='WIND_TF1'?{...r,value:'48',status:'single'}:r);
const approved=approveErpReadings(applyStationTemperatureEstimates(withWind));
const checked=refreshedApprovalCoverage({mode:'erp',coverage:{}},approved).readings;
for (const r of checked.filter(r=>r.hour===9 && /^(OIL|LOAD|MVA)_/.test(r.key))) {
 assert.equal(r.status,'transformer-power-column-review',r.key);
 assert.equal(r.value,''); assert.equal(r.suggested,'');
 assert.equal(r.evidence[0].photo,'original-box');
}
const canonical=canonicalFromGridReadings(checked);
assert.equal(canonical[9]?.LOAD_TF1,undefined);
assert.equal(canonical[9]?.OIL_TF2,undefined);
assert.equal(canonical[10].LOAD_TF1.v,'11.8');
assert.equal(canonical[10].LOAD_TF2.v,'5.9');
const corrected=checked.map(r=>r.hour===9 && r.key==='LOAD_TF1'?{...r,status:'edited',value:'11.8'}:r);
assert.equal(canonicalFromGridReadings(approveErpReadings(corrected))[9].LOAD_TF1.v,'11.8');
console.log('Shifted oil/MW/MVA triads held across estimation, approval and ERP mapping. Adjacent hours and manual corrections preserved.');

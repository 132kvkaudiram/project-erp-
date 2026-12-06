import assert from 'node:assert/strict';
import {SHEET_ROWS} from '../src/lib/offlineGrid.js';
import {erpGridManifest,paginateCloudGridJobs} from '../src/lib/cloudGridOcr.js';
import {FULL_DAY_HOURS,hourLabel,formatErpTime} from '../src/lib/erpTemplate.js';

// Owner18-Oct: keep half-hour physical rows, read/upload whole hours only.
const peakHours=[17,18,19,20,21,22,23,24];
const expectedRows={17:16,18:17,19:19,20:21,21:23,22:25,23:26,24:27};
const skipped=[18.5,19.5,20.5,21.5].map(h=>SHEET_ROWS.indexOf(h));
assert.equal(SHEET_ROWS.length,28);assert.equal(new Set(skipped).size,4);
assert(FULL_DAY_HOURS.every(Number.isInteger));assert.equal(FULL_DAY_HOURS.length,24);
const jobs=erpGridManifest(peakHours,{phaseMode:'reference',preferredPhase:'Y',temperatureAnchor:'oil'});
for(const job of jobs){assert.equal(job.row,expectedRows[job.hour]);assert.equal(SHEET_ROWS[job.row],job.hour);assert(!skipped.includes(job.row));assert(!job.id.includes('p5'));}
for(const focused of [false,true]){
 const pages=paginateCloudGridJobs(jobs,{focused});assert.deepEqual(pages.flat().map(j=>j.id).sort(),jobs.map(j=>j.id).sort());
 for(const j of pages.flat())assert.equal(j.row,expectedRows[j.hour]);
}
for(const hour of peakHours){assert(hourLabel(hour).endsWith(':00'));assert(!formatErpTime(hour).includes(':30'));}
console.log('PASS peak-hour physical rows:18:30/19:30/20:30/21:30 skipped,18/19/20/21/22 remain distinct; midnight24 preserved and no half-hour upload slots selected.');

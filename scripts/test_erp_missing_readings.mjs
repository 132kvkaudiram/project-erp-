import assert from 'node:assert/strict';
import {collectErpMissingReadings, erpReadingValue} from '../src/lib/erpMissingReadings.js';
import {ERP_HOURLY_POINTS, ERP_CONSTANT_DEFAULTS, buildErpText, withErpConstants} from '../src/lib/erpTemplate.js';

const fullRow = () => Object.fromEntries(ERP_HOURLY_POINTS.map(point => [point.key, {v:'1', s:'single'}]));
const row7 = fullRow();
row7.P24 = {v:'', s:'single', reason:'Oil बॉक्स की फोटो धुंधली है।'};
row7.P01 = {v:'0', s:'manual'};
row7.P02 = {v:0, s:'manual'};
row7.P25 = {v:'48', s:'warn', operatorApproval:{value:'48'}};
row7.P26 = {v:'52', s:'estimated', estimated:true, operatorApproval:{value:'52'}};
row7.P03 = {v:'125', s:'conflict'};
row7.P32 = {v:'S/D', s:'single'};
row7.P57 = {v:'999', s:'manual'}; // removed/legacy point
row7.UNKNOWN = {v:'123'};
const row24 = fullRow(); row24.P28 = {v:'  ', s:'manual'};
const grid = {7:row7, 9:fullRow(), 24:row24, 18.5:{}};
const before = JSON.stringify(grid);
const summary = collectErpMissingReadings(grid, [24, 7, 8, 7, '24', 18.5, 0, 25, NaN]);
assert.equal(summary.expected, ERP_HOURLY_POINTS.length * 3);
assert.equal(summary.total, ERP_HOURLY_POINTS.length + 2);
assert.equal(summary.filled + summary.total, summary.expected);
assert.deepEqual(summary.groups.map(group => group.hour), [7,8,24]);
assert.equal(summary.groups[2].label, '24:00');
assert.deepEqual(summary.groups[0].readings.map(item => item.key), ['P24']);
assert.equal(summary.groups[0].readings[0].equipment, '132/33kV 63MVA T/F 1');
assert.equal(summary.groups[0].readings[0].reading, 'T/F Oil temp.');
assert.equal(summary.groups[0].readings[0].mp, '51517107');
assert.match(summary.groups[0].readings[0].reason, /धुंधली/);
assert.equal(summary.groups[1].readings.length, ERP_HOURLY_POINTS.length, 'fully missing selected hour lists every actual point');
assert.match(summary.groups[1].readings[0].reason, /इस घंटे/);
assert.match(summary.groups[2].readings[0].reason, /मैनुअल/);
assert(summary.groups.flatMap(group => group.readings).every(item => !['P07','P10','P11','P57','P58','P59','P60','UNKNOWN'].includes(item.key)));
assert.equal(JSON.stringify(grid), before, 'assessment must never fill, mutate or approve readings');

row7.P24 = {v:'50', s:'manual'};
const fixed = collectErpMissingReadings(grid, [7,8,24]);
assert.equal(fixed.total, summary.total - 1);
assert(!fixed.groups.some(group => group.hour === 7));
assert.equal(collectErpMissingReadings(grid,[9]).total,0,'unselected missing cells cannot leak into report');
assert.deepEqual(collectErpMissingReadings(grid,[]), {groups:[],total:0,expected:0,filled:0,autoConstants:0});

const partial = {7:{P24:{v:'50',s:'manual'}}};
const effective = collectErpMissingReadings(partial,[7]);
assert.equal(effective.autoConstants,Object.keys(ERP_CONSTANT_DEFAULTS).length);
assert.equal(effective.filled,1+effective.autoConstants);
assert(!effective.groups[0].readings.some(item => Object.hasOwn(ERP_CONSTANT_DEFAULTS,item.key)), 'existing generated export constants are not missing OCR');
const built = buildErpText('2026-10-22', withErpConstants({7:{P24:'50'}}), {hours:[7]});
assert.equal(effective.filled,built.rowCount,'coverage matches existing export constants');
const blank = collectErpMissingReadings({7:{UNKNOWN:{v:'1'},P57:{v:'1'}}},[7]);
assert.equal(blank.filled,0,'stray/removed fields cannot make an empty selected hour appear filled');
assert.equal(blank.total,ERP_HOURLY_POINTS.length);
for (const value of [undefined,null,'',' ',{v:null},{v:undefined},{v:'  '}]) assert.equal(erpReadingValue(value),'');
for (const value of [0,'0',{v:0},{v:'0'}]) assert.equal(erpReadingValue(value),'0');
assert.equal(erpReadingValue({v:'S/D'}),'S/D','existing explicit zero marker remains filled for export normalization');
const typed = collectErpMissingReadings({7:{P01:0,P24:'50'}},[7]);
assert(!typed.groups[0].readings.some(item => ['P01','P24'].includes(item.key)));

console.log('PASS selected-hour equipment/point/reason detail; whole missing hour + 24:00; zero/accepted suspected/estimated readings; inactive legacy exclusions; no mutation; exact export-constant coverage and gap disappears after correction.');

import assert from 'node:assert/strict';
import {tripsFromRemarksTimeline} from '../src/lib/remarksTimeGuard.js';
import {supplyReviewWarnings} from '../src/lib/supplyReviewWarnings.js';
const scan=tripsFromRemarksTimeline([
 ['17:40','trip',.98,['unwal'],'ufr','Unwal UFR trip'],
 ['?','restore',.97,['unwal'],'ufr','Unwal restored ?'],
 ['19:10','cap_on',.99,['cap_bank'],'cap','Cap/Bank ON'],
 ['19:12','other',.99,['gajpur'],'sd','S/D taken'],
 ['19:20','restore',.98,[],'oc','Unread equipment held']
]);
const warnings=supplyReviewWarnings({__warnings:scan.warnings});
assert(warnings.some(w=>w.includes('Unwal')&&w.includes('समय अपठनीय')));
assert(warnings.some(w=>w.includes('Capacitor Bank')&&w.includes('19:10')&&w.includes('OFF')));
assert(warnings.some(w=>w.includes('उपकरण का नाम स्पष्ट नहीं')&&w.includes('Unread equipment held')));
assert(!warnings.some(w=>w.includes('Gajpur')),'Do not invent a missing reading for unchanged S/D rules');
assert.equal(scan.events.length,0);
assert.deepEqual(supplyReviewWarnings({__warnings:['unwal: missing','unwal: missing']}),['Unwal: missing']);
console.log('PASS: equipment, time, literal remark, unknown name and unpaired capacitor visible; no fabricated equipment/event.');

import assert from 'node:assert/strict';
import {verifySapResultCount} from '../src/lib/sapWebguiAuto.js';
const row=Array.from({length:11},(_,i)=>i===0?'11138124':'x').join('\t'),text='header\n'+row+'\n'+row+'\n';
assert(!verifySapResultCount(text,{count:'2'},false).verified);
assert(!verifySapResultCount(text,{count:'56'},true).verified);
assert(!verifySapResultCount(text,{},true).verified);
assert(verifySapResultCount(text,{count:'2'},true).verified);
console.log('SAP completion requires this run to have executed and result count to match submitted rows; old success screens cannot mark fresh hours uploaded.');

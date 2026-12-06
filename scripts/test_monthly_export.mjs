import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { offlineCellElements } from '../src/lib/offlineGrid.js';
const bundle = await build({ entryPoints: ['src/lib/pdf.js'], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'browser-renderer-test-stub', setup(b) {
 b.onResolve({ filter: /pdfToJpg\.js$/ }, () => ({ path: 'renderer', namespace: 'test' }));
 b.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export function exportDocAsJpg(){throw Error("No renderer in this unit test")}' }));
} }] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { buildTrippingDoc, generateMonthlySummaryText } = module.exports;
const record = { key: '10-2026', tripping: { gajpur: { oc: 1, ef: 0, ocef: 0, ufr: 9 } }, maxLoad:{gajpur:{load:'172',date:'12-10-2026',time:'18:00'}}, voltage:{kv132_max:{value:'141',date:'13-10-2026',time:'19:00'}}, erpCoverage:{savedHours:8,expectedHours:744,complete:false}, supplyCoverage: { savedDays: 1, totalDays: 31, closed: true, complete: false, missingDates: ['02-10-2026'] } };
const args = { record, feeders: [{ id: 'gajpur', name: 'Gajpur' }], station: {}, monthLabelStr: 'October 2026' };
const raw = buildTrippingDoc(args).output();
assert(raw.includes('(UFR)')); assert(raw.includes('(9)')); assert(raw.includes('(10)')); assert(raw.includes('PARTIAL source records'));
assert(raw.includes('8/744'));assert(raw.includes('(172)'));assert(raw.includes('(12-10-2026)'));assert(raw.includes('(18:00)'));assert(raw.includes('(141)'));assert(raw.includes('(13-10-2026)'));assert(raw.includes('(19:00)'));
const text = generateMonthlySummaryText(args); assert(text.includes('UFR:9')); assert(text.includes('Total: 10')); assert(text.includes('Missing days: 02-10-2026'));
assert.deepEqual(offlineCellElements([{x:310,y:30,w:30,h:30,text:'cross-cell'},{x:330,y:30,w:40,h:30,text:'48'}],1).map(e=>e.text),['48']);
console.log('PASS actual PDF/summary includes UFR in counts/totals and missing-day evidence; offline cross-cell fragments are excluded.');

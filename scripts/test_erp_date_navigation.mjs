// Run the production ERP date buttons in a browser with explicit timezones.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const { chromium } = require('playwright');
const source = await readFile('src/components/ErpUpload.jsx', 'utf8');
const declarations = ['prevIsoDate', 'nextIsoDate'].map(name => {
  const line = source.split(/\r?\n/).find(line => line.startsWith(`const ${name} =`));
  assert(line, `Production ${name} helper must be present`);
  return line;
}).join('\n');
const buttons = source.split(/\r?\n/).filter(line => /<button.*title="(?:Previous|Next) day"/.test(line)).join('\n');
assert.equal((buttons.match(/<button/g) || []).length, 2);
const bundle = await build({
  stdin: { loader: 'jsx', resolveDir: process.cwd(), contents: `
    import React, {useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {addIsoDays,prevDay,nextDay} from './src/lib/dateUtils.js';
    ${declarations}
    window.dateHelpers={addIsoDays,prevDay,nextDay};
    function DateControls(){const[dateIso,setDateIso]=useState('2026-11-14');const gridOcrBusy=false;
      window.setTestDate=setDateIso;return <div><output>{dateIso}</output>${buttons}</div>}
    createRoot(document.getElementById('root')).render(<DateControls/>);` },
  bundle: true, write: false, format: 'iife', platform: 'browser',
});
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const cases = [
  ['2026-11-14','2026-11-13','2026-11-15'],
  ['2026-01-01','2025-12-31','2026-01-02'],
  ['2026-03-01','2026-02-28','2026-03-02'],
  ['2028-03-01','2028-02-29','2028-03-02'],
  ['2026-12-31','2026-12-30','2027-01-01'],
  // US DST transitions must still move one calendar day.
  ['2026-03-08','2026-03-07','2026-03-09'],
  ['2026-11-01','2026-10-31','2026-11-02'],
];
try {
  for (const timezoneId of ['Asia/Kolkata','UTC','America/Los_Angeles']) {
    const page = await browser.newPage({timezoneId});
    await page.setContent('<div id="root"></div>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const output=page.locator('output'), previous=page.getByTitle('Previous day'), next=page.getByTitle('Next day');
    await previous.waitFor();
    const setDate = async date => { await page.evaluate(d=>window.setTestDate(d), date); await page.waitForFunction(d=>document.querySelector('output')?.textContent===d,date); };
    for(const [initial,prior,following] of cases){
      await setDate(initial); await previous.click(); assert.equal(await output.textContent(),prior,`${timezoneId} previous ${initial}`);
      await next.click(); assert.equal(await output.textContent(),initial,`${timezoneId} inverse`);
      await setDate(initial); await next.click(); assert.equal(await output.textContent(),following,`${timezoneId} next ${initial}`);
    }
    await setDate('2026-11-14');
    for(let n=0;n<3;n++)await previous.click();
    assert.equal(await output.textContent(),'2026-11-11',`${timezoneId} three deliberate taps`);
    const shared=await page.evaluate(()=>({dailyPrevious:dateHelpers.prevDay('14-11-2026'),supplyNext:dateHelpers.nextDay('14-11-2026'),invalid:dateHelpers.addIsoDays('2026-02-31',-1)}));
    assert.deepEqual(shared,{dailyPrevious:'13-11-2026',supplyNext:'15-11-2026',invalid:'2026-02-31'});
    await page.close();
  }
  console.log('PASS production ERP date buttons: one day per tap, inverse/rapid taps, leap/month/year boundaries and DST in India/UTC/US; Daily/Supply shared helpers unchanged.');
} finally { await browser.close(); }

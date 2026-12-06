import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {tensor} from './prepare_digit_model.mjs';
import {digitScores} from '../src/lib/digitCnn.js';
const model=JSON.parse(await readFile('public/offline-digit/model.json','utf8'));
let fixtures;
try{fixtures=JSON.parse(await readFile('scripts/fixtures/mnist-official.json','utf8'))}catch{
 const res=await fetch('https://media.githubusercontent.com/media/onnx/models/main/validated/vision/classification/mnist/model/mnist-8.tar.gz');if(!res.ok)throw Error('Official samples HTTP '+res.status);
 const tar=gunzipSync(Buffer.from(await res.arrayBuffer()));const entries=[];
 for(let p=0;p+512<tar.length;){const name=tar.subarray(p,p+100).toString().split('\0')[0],size=parseInt(tar.subarray(p+124,p+136).toString().replace(/\0/g,'').trim(),8)||0;const bytes=tar.subarray(p+512,p+512+size);if(/(?:input|output)_\d+\.pb$/.test(name))entries.push({...tensor(bytes),name});p+=512+Math.ceil(size/512)*512;if(!name)break}
 fixtures=[];for(const input of entries.filter(e=>e.name.includes('input_'))){const output=entries.find(e=>e.name.startsWith(input.name.split('input_')[0])&&e.name.includes('output_'));fixtures.push({input:input.data,expected:output.data})}
 if(!fixtures.length)throw Error('No official model samples');await writeFile('scripts/fixtures/mnist-official.json',JSON.stringify(fixtures));
}
for(const f of fixtures){const scores=digitScores(model,new Float32Array(f.input));const actual=scores.indexOf(Math.max(...scores)),expected=f.expected.indexOf(Math.max(...f.expected));assert.equal(actual,expected);console.log({officialSampleDigit:expected,actual,confidence:Math.max(...scores)})}
console.log('Local CNN matches official ONNX sample classes. This is not a logsheet handwriting accuracy claim.');

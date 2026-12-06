import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
// Minimal read-only protobuf decoder for the official ONNX tensor/graph file.
export function fields(bytes){const out=[];let p=0;const v=()=>{let n=0,s=0,b;do{b=bytes[p++];n+=(b&127)*2**s;s+=7}while(b&128);return n};while(p<bytes.length){const tag=v(),field=Math.floor(tag/8),wire=tag%8;let value;if(wire===0)value=v();else if(wire===2){const n=v();value=bytes.subarray(p,p+n);p+=n}else if(wire===5){value=bytes.subarray(p,p+4);p+=4}else if(wire===1){value=bytes.subarray(p,p+8);p+=8}else throw Error('Unsupported protobuf wire '+wire);out.push({field,wire,value})}return out}
const str=b=>Buffer.from(b).toString('utf8'),get=(f,n)=>f.find(x=>x.field===n)?.value;
function ints(b){if(typeof b==='number')return [b];const out=[];let p=0;while(p<b.length){let n=0,s=0,v;do{v=b[p++];n+=(v&127)*2**s;s+=7}while(v&128);out.push(n)}return out}
export function tensor(b){const f=fields(b),shape=f.filter(x=>x.field===1).flatMap(x=>ints(x.value)),type=get(f,2),raw=get(f,9);let data=[];if(raw){const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);for(let p=0;p<raw.length;p+=type===7?8:4)data.push(type===7?Number(view.getBigInt64(p,true)):view.getFloat32(p,true))}else for(const x of f.filter(x=>x.field===4)){const view=new DataView(x.value.buffer,x.value.byteOffset,x.value.byteLength);for(let p=0;p<x.value.length;p+=4)data.push(view.getFloat32(p,true))}return {name:str(get(f,8)||[]),shape,data}}
if(process.argv[1]?.endsWith('prepare_digit_model.mjs')){
const base='https://media.githubusercontent.com/media/onnx/models/main/validated/vision/classification/mnist/model/';
const res=await fetch(base+'mnist-8.onnx');if(!res.ok)throw Error('Model HTTP '+res.status);const bytes=Buffer.from(await res.arrayBuffer());if(bytes.length<20000)throw Error('Model is not binary weights');
const graph=fields(get(fields(bytes),7));const weights=Object.fromEntries(graph.filter(x=>x.field===5).map(x=>{const t=tensor(x.value);return [t.name,t]}));
const nodes=graph.filter(x=>x.field===1).map(x=>{const f=fields(x.value);const attrs={};for(const a of f.filter(x=>x.field===5)){const af=fields(a.value),name=str(get(af,1));if(get(af,3)!==undefined)attrs[name]=get(af,3);else if(get(af,4))attrs[name]=str(get(af,4));else if(af.some(x=>x.field===8))attrs[name]=af.filter(x=>x.field===8).flatMap(x=>ints(x.value));}
return {op:str(get(f,4)),inputs:f.filter(x=>x.field===1).map(x=>str(x.value)),outputs:f.filter(x=>x.field===2).map(x=>str(x.value)),attrs}});
await mkdir('public/offline-digit',{recursive:true});await writeFile('public/offline-digit/model.json',JSON.stringify({source:base+'mnist-8.onnx',sha256:createHash('sha256').update(bytes).digest('hex'),license:'MIT',weights,nodes}));
const license=await(await fetch('https://raw.githubusercontent.com/onnx/models/main/LICENSE')).text();await writeFile('public/offline-digit/LICENSE.txt',license);
console.log({bytes:bytes.length,weights:Object.values(weights).map(w=>({name:w.name,shape:w.shape})),nodes});
}

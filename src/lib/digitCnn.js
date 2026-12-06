// MIT ONNX MNIST model, executed locally with the fixed audited architecture.
// Only 26 KB of weights; no runtime download, cloud call, WASM, or API key.
import {toGray} from './erpStripScan.js';
let modelPromise;
export async function loadDigitModel(){
 return modelPromise||=(async()=>{const r=await fetch('./offline-digit/model.json');if(!r.ok)throw Error('Bundled digit model unavailable');return r.json()})();
}
function conv(a,C,H,W,b,O,K){const out=new Float32Array(O*H*W),pad=Math.floor(K/2);for(let o=0;o<O;o++)for(let y=0;y<H;y++)for(let x=0;x<W;x++){let v=0;for(let c=0;c<C;c++)for(let ky=0;ky<K;ky++){const iy=y+ky-pad;if(iy<0||iy>=H)continue;for(let kx=0;kx<K;kx++){const ix=x+kx-pad;if(ix>=0&&ix<W)v+=a[(c*H+iy)*W+ix]*b[((o*C+c)*K+ky)*K+kx]}}out[(o*H+y)*W+x]=v}return out}
function biasRelu(a,C,H,W,b){for(let c=0;c<C;c++)for(let i=0;i<H*W;i++){const k=c*H*W+i;a[k]=Math.max(0,a[k]+b[c])}return a}
function pool(a,C,H,W,K){const h=Math.floor(H/K),w=Math.floor(W/K),out=new Float32Array(C*h*w);for(let c=0;c<C;c++)for(let y=0;y<h;y++)for(let x=0;x<w;x++){let max=-Infinity;for(let ky=0;ky<K;ky++)for(let kx=0;kx<K;kx++)max=Math.max(max,a[(c*H+y*K+ky)*W+x*K+kx]);out[(c*h+y)*w+x]=max}return out}
export function digitScores(model,input){
 const w=model.weights;let a=conv(input,1,28,28,w.Parameter5.data,8,5);biasRelu(a,8,28,28,w.Parameter6.data);a=pool(a,8,28,28,2);
 a=conv(a,8,14,14,w.Parameter87.data,16,5);biasRelu(a,16,14,14,w.Parameter88.data);a=pool(a,16,14,14,3);
 const scores=[...w.Parameter194.data];for(let i=0;i<256;i++)for(let j=0;j<10;j++)scores[j]+=a[i]*w.Parameter193.data[i*10+j];
 const max=Math.max(...scores),exp=scores.map(s=>Math.exp(s-max)),sum=exp.reduce((a,b)=>a+b,0);return exp.map(v=>v/sum);
}
export function inkComponents(bin,w,h){
 const seen=new Uint8Array(w*h),comps=[];
 for(let at=0;at<bin.length;at++){if(!bin[at]||seen[at])continue;const stack=[at];seen[at]=1;let x0=w,y0=h,x1=0,y1=0,n=0;const pixels=[];
  while(stack.length){const p=stack.pop(),x=p%w,y=Math.floor(p/w);pixels.push(p);n++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy,k=yy*w+xx;if(xx>=0&&xx<w&&yy>=0&&yy<h&&bin[k]&&!seen[k]){seen[k]=1;stack.push(k)}}
  }if(n>=5)comps.push({x0,x1,y0,y1,n,pixels});
 }
 return comps;
}
export function digitInk(gray){
 // Ignore the white mosaic margin when estimating ink/paper contrast.
 // Local thresholding across that margin incorrectly made the beige
 // photo boundary into extra handwritten digits.
 const histogram=new Uint32Array(256);let total=0,sum=0;
 for(const v of gray)if(v<245){histogram[v]++;total++;sum+=v}
 let n=0,s=0,best=-1,threshold=135;
 for(let t=0;t<230;t++){n+=histogram[t];s+=histogram[t]*t;if(!n||n===total)continue;const score=n*(total-n)*(s/n-(sum-s)/(total-n))**2;if(score>best){best=score;threshold=t}}
 threshold=Math.max(60,Math.min(160,threshold));return Uint8Array.from(gray,v=>v<=threshold?1:0);
}
function splitWide(c,bin,w){
 const height=c.y1-c.y0+1,width=c.x1-c.x0+1;if(width<height*1.1)return [c];
 const counts=[];for(let x=c.x0;x<=c.x1;x++){let n=0;for(let y=c.y0;y<=c.y1;y++)n+=bin[y*w+x];counts.push(n)}
 let split=-1,best=Infinity;for(let i=Math.floor(width*.3);i<width*.7;i++)if(counts[i]<best){best=counts[i];split=c.x0+i}
 if(best>height*.28)return [c];
 const parts=[{...c,x1:split},{...c,x0:split+1}];return parts.map(p=>({...p,pixels:c.pixels.filter(k=>k%w>=p.x0&&k%w<=p.x1)}));
}
function normalizedDigit(c,bin,w){
 const out=new Float32Array(784),cw=c.x1-c.x0+1,ch=c.y1-c.y0+1,scale=20/Math.max(cw,ch),dw=Math.max(1,Math.round(cw*scale)),dh=Math.max(1,Math.round(ch*scale)),ox=Math.floor((28-dw)/2),oy=Math.floor((28-dh)/2);
 for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){const sx=Math.min(c.x1,Math.floor(c.x0+(x+.5)/scale)),sy=Math.min(c.y1,Math.floor(c.y0+(y+.5)/scale));out[(oy+y)*28+ox+x]=bin[sy*w+sx];}return out;
}
export async function recognizeBoxDigits(canvas,{maxDigits=12}={}){
 const model=await loadDigitModel(),w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d'),gray=toGray(ctx.getImageData(0,0,w,h).data,w,h),bin=digitInk(gray);
 let components=inkComponents(bin,w,h).filter(c=>!(c.x1-c.x0<5&&c.y1-c.y0>h*.6));
 if(!components.length)return {text:'',confidence:0,method:'digit-cnn'};
 const maxH=Math.max(...components.map(c=>c.y1-c.y0+1));
 // A thin horizontal written dash is a marker, not a digit 1 or 7.
 // The caller permits its zero meaning only for station current fields.
 if(maxH<h*.2&&components.every(c=>(c.x1-c.x0+1)>(c.y1-c.y0+1)*3))return {text:'-',confidence:.95,method:'ink-marker',uncertain:false};
 const digits=components.filter(c=>c.y1-c.y0+1>=maxH*.45).flatMap(c=>splitWide(c,bin,w)).sort((a,b)=>a.x0-b.x0);
 const dots=components.filter(c=>c.y1-c.y0+1<maxH*.3&&c.y1>h*.55&&c.x1-c.x0<maxH*.3);
 if(!digits.length||digits.length>maxDigits)return {text:'',confidence:0,method:'digit-cnn'};
 const items=[];for(const c of digits){const scores=digitScores(model,normalizedDigit(c,bin,w)),confidence=Math.max(...scores);items.push({x:c.x0,text:String(scores.indexOf(confidence)),confidence});}
 for(const dot of dots)if(dot.x0>digits[0].x0&&dot.x0<digits.at(-1).x1)items.push({x:dot.x0,text:'.',confidence:1});
 items.sort((a,b)=>a.x-b.x);const confidence=Math.min(...items.map(i=>i.confidence));
 return {text:items.map(i=>i.text).join(''),confidence,method:'digit-cnn',uncertain:confidence<.8};
}

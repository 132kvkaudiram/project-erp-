// Supplemental photographic view for ruled handwritten cells. A persistent
// vertical printed-rule profile is estimated from adjacent physical rows and
// subtracted ONLY as a small luminance lift on the target row. No threshold,
// stroke reconstruction, blank inference, or source-image modification.
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const quantile=(a,q)=>a.length?[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*q)]:0;
export function lightenVerticalRulePreview(pixels,width,height,{lineXs=[],referenceBands=[],targetTop=0,targetBottom=height,radius=8}={}){
 const out=new Uint8ClampedArray(pixels);
 if(pixels.length!==width*height*4||width<14||height<14||referenceBands.length<1)return {pixels:out,lines:[]};
 radius=clamp(Math.round(radius),2,22);
 const gray=new Float32Array(width*height);
 for(let i=0;i<gray.length;i++)gray[i]=.299*pixels[i*4]+.587*pixels[i*4+1]+.114*pixels[i*4+2];
 // Measure paper on both sides beyond the band. The upper quartile is
 // robust when pen ink crosses one flank or arrives from the adjacent box.
 const paper=(x,y)=>{const values=[];for(let dx=-radius*3;dx<=radius*3;dx++)if(Math.abs(dx)>=radius*2&&x+dx>=0&&x+dx<width)values.push(gray[y*width+x+dx]);return quantile(values,.75);};
 const refs=[];
 for(const band of referenceBands){const lo=clamp(Math.ceil(band.top),0,height),hi=clamp(Math.floor(band.bottom),lo,height);for(let y=lo;y<hi;y+=2)if(y<targetTop||y>=targetBottom)refs.push(y);}
 if(refs.length<16)return {pixels:out,lines:[]};
 const lines=[];
 for(const cx of lineXs){
  const center=Math.round(cx),lo=center-radius,hi=center+radius;
  if(lo<radius*3||hi>=width-radius*3)continue;
  const backgrounds=refs.map(y=>paper(center,y));
  const profile=[];
  for(let x=lo;x<=hi;x++){
   const values=refs.map((y,k)=>Math.max(0,backgrounds[k]-gray[y*width+x]));
   profile.push({x,level:quantile(values,.35),support:values.filter(v=>v>=14).length/values.length});
  }
  const peak=[...profile].sort((a,b)=>b.level-a.level)[0];
  if(!peak||peak.level<18||peak.support<.78||Math.abs(peak.x-center)>radius*.8)continue;
  // Retain only a compact connected stripe around the strongest persistent
  // rule. Broad shading or a dark block is not a printed line.
  const minLevel=Math.max(8,peak.level*.25),valid=p=>p&&p.level>=minLevel&&p.support>=.7;
  let first=peak.x,last=peak.x;
  while(first>lo&&valid(profile[first-lo-1]))first--;
  while(last<hi&&valid(profile[last-lo+1]))last++;
  if(first===lo||last===hi||last-first+1>radius*1.35)continue;
  lines.push({x:peak.x,left:first,right:last,contrast:peak.level,support:peak.support});
  for(let y=clamp(Math.ceil(targetTop),0,height);y<clamp(Math.floor(targetBottom),0,height);y++){
   const bg=paper(center,y);
   for(let x=first;x<=last;x++){
    const p=y*width+x,i=p*4,darkness=Math.max(0,bg-gray[p]);
    // The reference profile bounds the lift; darker crossing pen ink
    // remains visible instead of being erased along the whole rule.
    const lift=Math.max(0,Math.min(profile[x-lo].level*.82,darkness*.85,95));
    for(let c=0;c<3;c++)out[i+c]=clamp(pixels[i+c]+lift,0,255);
   }
  }
 }
 return {pixels:out,lines};
}

// Upload-time perspective alignment. Pure geometry is shared by the SVG
// overlay and the pixel warp, so the grid shown is the grid actually sampled.
export function gridFractions(weights) {
  const total=weights.reduce((a,b)=>a+b,0),out=[0];let sum=0;
  for(const value of weights){sum+=value;out.push(sum/total)}
  return out;
}
export function validGridQuad(q,w,h) {
  if(!Array.isArray(q)||q.length!==4||q.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>w||p.y>h))return false;
  let area=0;
  for(let i=0;i<4;i++){
    const a=q[i],b=q[(i+1)%4],c=q[(i+2)%4];
    if((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)<=0||Math.hypot(b.x-a.x,b.y-a.y)<12)return false;
    area+=a.x*b.y-b.x*a.y;
  }
  return area/2>Math.max(144,w*h*.002);
}
export function quadProjection(q) {
  // Solve unit square -> source quadrilateral, TL/TR/BR/BL.
  const uv=[[0,0],[1,0],[1,1],[0,1]],a=[];
  for(let i=0;i<4;i++){const [u,v]=uv[i],{x,y}=q[i];a.push([u,v,1,0,0,0,-u*x,-v*x,x],[0,0,0,u,v,1,-u*y,-v*y,y])}
  for(let i=0;i<8;i++){
    let pivot=i;for(let j=i+1;j<8;j++)if(Math.abs(a[j][i])>Math.abs(a[pivot][i]))pivot=j;
    if(Math.abs(a[pivot][i])<1e-10)throw Error('टेबल के चारों कोने अलग और सही क्रम में रखें।');
    [a[i],a[pivot]]=[a[pivot],a[i]];const scale=a[i][i];for(let k=i;k<9;k++)a[i][k]/=scale;
    for(let j=0;j<8;j++)if(j!==i){const factor=a[j][i];for(let k=i;k<9;k++)a[j][k]-=factor*a[i][k]}
  }
  return [...a.map(row=>row[8]),1];
}
export function projectGridPoint(m,u,v){const d=m[6]*u+m[7]*v+1;return {x:(m[0]*u+m[1]*v+m[2])/d,y:(m[3]*u+m[4]*v+m[5])/d}}
export function moveGridBoundary(lines,index,value,minGap=2){
  if(index<=0||index>=lines.length-1)return lines;
  const next=[...lines];next[index]=Math.max(lines[index-1]+minGap,Math.min(lines[index+1]-minGap,value));return next;
}
export function validGridBoundaries(lines,count,length){
  return Number.isFinite(length)&&length>0&&Array.isArray(lines)&&lines.length===count+1&&count>0&&
    Math.abs(lines[0])<=.5&&Math.abs(lines.at(-1)-length)<=.5&&
    lines.every((v,i)=>Number.isFinite(v)&&(i===0||v>lines[i-1]));
}
export function defaultGridQuad(w,h,full=w/h>2.6){
  const [l,t,r,b]=full?[0,0,1,1]:[.055,.198,.98,.665];
  return [{x:l*w,y:t*h},{x:r*w,y:t*h},{x:r*w,y:b*h},{x:l*w,y:b*h}];
}
export function sourceGridQuad(q,pose){return q.map(p=>({x:(p.x-pose.x)/pose.scale,y:(p.y-pose.y)/pose.scale}))}
export function scaleGridPhotoPose(pose,q,factor){const scale=Math.max(.4,Math.min(4,pose.scale*factor)),ratio=scale/pose.scale,cx=q.reduce((n,p)=>n+p.x,0)/4,cy=q.reduce((n,p)=>n+p.y,0)/4;return {scale,x:cx-(cx-pose.x)*ratio,y:cy-(cy-pose.y)*ratio}}
export function gridWarpSize(q,maxPx=3600){
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const w=(distance(q[0],q[1])+distance(q[3],q[2]))/2,h=(distance(q[0],q[3])+distance(q[1],q[2]))/2,k=Math.min(1,maxPx/Math.max(w,h));
  return {w:Math.max(64,Math.round(w*k)),h:Math.max(28,Math.round(h*k))};
}
export async function rectifyGridCanvas(source,q,{signal}={}) {
  if(!validGridQuad(q,source.width,source.height))throw Error('टेबल के चारों कोने सही क्रम में मिलाएँ।');
  const m=quadProjection(q),{w,h}=gridWarpSize(q),sw=source.width,sh=source.height;
  const pixels=source.getContext('2d',{willReadFrequently:true}).getImageData(0,0,sw,sh).data;
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d'),out=ctx.createImageData(w,h),dst=out.data;
  for(let y=0;y<h;y++){
    if(y%48===0){if(signal?.aborted)throw new DOMException('Cancelled','AbortError');await new Promise(r=>setTimeout(r,0))}
    const v=(y+.5)/h;
    for(let x=0;x<w;x++){
      const p=projectGridPoint(m,(x+.5)/w,v),sx=Math.max(0,Math.min(sw-1,p.x-.5)),sy=Math.max(0,Math.min(sh-1,p.y-.5));
      const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(sw-1,x0+1),y1=Math.min(sh-1,y0+1),fx=sx-x0,fy=sy-y0,at=(y*w+x)*4;
      for(let c=0;c<3;c++)dst[at+c]=(pixels[(y0*sw+x0)*4+c]*(1-fx)+pixels[(y0*sw+x1)*4+c]*fx)*(1-fy)+(pixels[(y1*sw+x0)*4+c]*(1-fx)+pixels[(y1*sw+x1)*4+c]*fx)*fy;
      dst[at+3]=255;
    }
  }
  ctx.putImageData(out,0,0);return canvas;
}

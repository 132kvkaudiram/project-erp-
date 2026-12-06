// Only the decorative background is shaded; text and logo pixels stay sharp.
export function glassPath(ctx,x,y,w,h,r){
  r=Math.max(0,Math.min(r,w/2,h/2));ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();
}
export function drawGlassPanel(ctx,x,y,w,h,colors,{radius=Math.min(h*.14,20),shadow=true,border=true}={}){
  ctx.save();
  const bg=ctx.createLinearGradient(x,y,x+w,y+h*.72);colors.forEach((c,i)=>bg.addColorStop(i/(colors.length-1||1),c));
  glassPath(ctx,x,y,w,h,radius);ctx.fillStyle=bg;
  if(shadow){ctx.shadowColor='rgba(12,24,40,.28)';ctx.shadowBlur=Math.min(h*.16,22);ctx.shadowOffsetY=Math.min(h*.06,8)}ctx.fill();
  ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;
  ctx.clip();
  // Top crystal specular highlight + diagonal glass sheen
  const sheen=ctx.createLinearGradient(x,y,x+w*.12,y+h);
  sheen.addColorStop(0,'rgba(255,255,255,.36)');
  sheen.addColorStop(.32,'rgba(255,255,255,.11)');
  sheen.addColorStop(.52,'rgba(255,255,255,0)');
  sheen.addColorStop(1,'rgba(0,0,0,.14)');
  ctx.fillStyle=sheen;ctx.fillRect(x,y,w,h);
  // Subtle top-left radial glow for 3D glass depth
  const glow=ctx.createRadialGradient(x+w*.18,y+h*.12,0,x+w*.18,y+h*.12,Math.max(w,h)*.65);
  glow.addColorStop(0,'rgba(255,255,255,.18)');
  glow.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=glow;ctx.fillRect(x,y,w,h);
  if(border){
    glassPath(ctx,x+.5,y+.5,w-1,h-1,Math.max(0,radius-.5));
    const rim=ctx.createLinearGradient(x,y,x,y+h);
    rim.addColorStop(0,'rgba(255,255,255,.72)');
    rim.addColorStop(.5,'rgba(255,255,255,.28)');
    rim.addColorStop(1,'rgba(255,255,255,.45)');
    ctx.strokeStyle=rim;ctx.lineWidth=Math.max(1,Math.min(w,h)*.012);ctx.stroke();
  }
  ctx.restore();
}
const backgrounds=new Map();
// Vector text is drawn separately by jsPDF. A cached high-DPI PNG supplies glass
// gradients consistently on Android and browser PDF renderers.
export function drawPdfGlass(doc,x,y,w,h,colors,{radius=1,shadow=false}={}){
  if(typeof document==='undefined'){
    const c=colors[0].slice(1).match(/../g).map(v=>parseInt(v,16));doc.setFillColor(...c);doc.roundedRect(x,y,w,h,radius,radius,'F');return;
  }
  const key=JSON.stringify([w,h,colors,radius,shadow]);let png=backgrounds.get(key);
  if(!png){const canvas=document.createElement('canvas'),scale=8;canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);const c=canvas.getContext('2d');drawGlassPanel(c,0,0,canvas.width,canvas.height,colors,{radius:radius*scale,shadow:false});png=canvas.toDataURL('image/png');if(backgrounds.size>=96)backgrounds.delete(backgrounds.keys().next().value);backgrounds.set(key,png)}
  // Restrained vector shadow extends below the panel without blurring text.
  if(shadow){doc.setFillColor(210,218,226);doc.roundedRect(x+.2,y+.5,w,h,radius,radius,'F')}
  doc.addImage(png,'PNG',x,y,w,h,undefined,'FAST');
}

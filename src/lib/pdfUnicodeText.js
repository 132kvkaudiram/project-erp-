// Browser text shaping keeps Hindi conjuncts/matras intact. Only Unicode text
// runs are rasterised at 360 DPI; Latin tables remain compact vector text.
const nonLatin = value => /[\u0900-\u097f]/.test(String(value));
const pxPerMm = 360 / 25.4;
function context(doc) {
  if (typeof document === 'undefined') throw new Error('Hindi PDF text needs the browser text renderer.');
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PDF text renderer unavailable.');
  const font = doc.getFont(), fontPx = doc.getFontSize() / doc.internal.scaleFactor * pxPerMm;
  const css = `${/italic/.test(font.fontStyle)?'italic ':''}${/bold/.test(font.fontStyle)?'700':'400'} ${fontPx}px "Noto Sans Devanagari", "Nirmala UI", Arial, sans-serif`;
  ctx.font = css;
  return {canvas,ctx,css,fontPx};
}
export function pdfTextWidth(doc,value) {
  if (!nonLatin(value)) return doc.getTextWidth(String(value));
  const {ctx} = context(doc);
  return ctx.measureText(String(value)).width / pxPerMm;
}
export function splitPdfText(doc,value,maxWidth) {
  if (!nonLatin(value)) return doc.splitTextToSize(value,maxWidth);
  const {ctx} = context(doc), result = [];
  for (const paragraph of String(value).split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxWidth * pxPerMm) { result.push(line);line=word; }
      else line=next;
    }
    result.push(line);
  }
  return result;
}
export function drawPdfText(doc,value,x,y,options={}) {
  if (!nonLatin(Array.isArray(value)?value.join(' '):value)) return doc.text(value,x,y,options);
  const lines = Array.isArray(value) ? value : String(value).split(/\r?\n/);
  const lineHeight = doc.getFontSize() / doc.internal.scaleFactor * (options.lineHeightFactor || doc.getLineHeightFactor());
  lines.forEach((line,i)=>{
    if (!line) return;
    if (!nonLatin(line)) { doc.text(line,x,y+i*lineHeight,options);return; }
    const {canvas,ctx,css,fontPx} = context(doc), metrics = ctx.measureText(line);
    const ascent = Math.max(metrics.actualBoundingBoxAscent||0,fontPx), descent=Math.max(metrics.actualBoundingBoxDescent||0,fontPx*.35), pad=3;
    canvas.width=Math.ceil(metrics.width+pad*2);canvas.height=Math.ceil(ascent+descent+pad*2);
    ctx.font=css;ctx.fillStyle=doc.getTextColor();ctx.textBaseline='alphabetic';ctx.fillText(line,pad,pad+ascent);
    const naturalWidth=metrics.width/pxPerMm, scale=Math.min(1,(options.maxWidth||Infinity)/Math.max(.01,naturalWidth));
    const left=options.align==='center'?x-naturalWidth*scale/2:options.align==='right'?x-naturalWidth*scale:x;
    doc.addImage(canvas.toDataURL('image/png'),'PNG',left-pad/pxPerMm*scale,y+i*lineHeight-(pad+ascent)/pxPerMm*scale,canvas.width/pxPerMm*scale,canvas.height/pxPerMm*scale,undefined,'FAST');
    canvas.width=canvas.height=1;
  });
  return doc;
}

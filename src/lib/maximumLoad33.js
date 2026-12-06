import {REPORT_CANVAS_SCALE,REPORT_JPEG_QUALITY} from './reportImageQuality.js';
import {drawGlassPanel,glassPath} from './reportGlass.js';
import {getReportTheme} from '../config/themePalette.js';
import {prevDay,fromDDMMYYYY} from './dateUtils.js';
import {drawStationReportLogo, drawStationReportWatermark} from './reportLogo.js';

export const maximumLoad33ReportDate = date => fromDDMMYYYY(date) ? prevDay(date) : '';

export function maximumLoad33Total(reading) {
  const values = [reading?.tf63Mva, reading?.tf40Mva];
  if (values.some(v => !/^\d{1,3}(?:\.\d{1,3})?$/.test(String(v ?? '').trim()))) return null;
  // Thousandths avoid binary floating point artefacts in the shared image.
  return values.reduce((sum,v) => sum + Math.round(Number(v)*1000),0)/1000;
}
export const formatMva = value => Number(value).toFixed(3).replace(/\.?0+$/, '');

export function updateMaximumLoad33(reading, key, value) {
  const next = {...reading,[key]:value};
  const wasManual = reading.tf63Manual ?? String(reading.tf63Mva ?? '').trim() !== '';
  if (key === 'tf63Mva') next.tf63Manual = String(value).trim() !== '';
  if ((key === 'tf40Mva' && !wasManual) || (key === 'tf63Mva' && !next.tf63Manual)) {
    const total = maximumLoad33Total({tf63Mva:'0',tf40Mva:next.tf40Mva});
    next.tf63Mva = total === null ? '' : formatMva(total * 2);
    next.tf63Manual = false;
  }
  return next;
}

export async function generateMaximumLoad33Image(record, station) {
  const t=getReportTheme();
  const reading = record.maximumLoad33, total = maximumLoad33Total(reading);
  if (total === null) throw Error('दोनों ट्रांसफॉर्मर के MVA भरें।');
  const reportDate=maximumLoad33ReportDate(record.date);
  if(!reportDate)throw Error('डेली एनर्जी की तारीख सही चुनें।');
  const canvas=document.createElement('canvas');canvas.width=1080*REPORT_CANVAS_SCALE;canvas.height=820*REPORT_CANVAS_SCALE;
  const c=canvas.getContext('2d');c.scale(REPORT_CANVAS_SCALE,REPORT_CANVAS_SCALE);
  // Pale page background (RGB > 240 everywhere on body)
  c.fillStyle=t.design.paper;c.fillRect(0,0,1080,820);
  // Decorative outer border frame
  c.save();
  glassPath(c,12,12,1056,796,24);
  c.strokeStyle=t.brand[300];c.lineWidth=2.5;c.stroke();
  c.restore();
  // Glass header panel
  drawGlassPanel(c,20,18,1040,272,t.design.header,{radius:22});
  await drawStationReportWatermark(c,44,302,992,490,{opacity:0.08});
  c.fillStyle=t.accent;c.fillRect(0,0,1080,8);c.fillRect(0,812,1080,8);c.textAlign='center';
  const text=(value,y,size,color='#fff',bold=false,maxWidth=988,centerX=540)=>{let font=size;c.font=`${bold?'bold ':''}${font}px Arial`;while(c.measureText(value).width>maxWidth&&font>16){font--;c.font=`${bold?'bold ':''}${font}px Arial`}c.fillStyle=color;c.fillText(value,centerX,y)};
  text(reportDate,98,64,'#fff',true);
  const logo=await drawStationReportLogo(c,64,148,114);
  const headerX=logo?206:64,headerWidth=1016-headerX;
  c.textAlign='left';
  text('U.P. POWER TRANSMISSION CORPORATION LIMITED',166,24,'#fff',true,headerWidth,headerX);
  text(station?.nameEn||'132/33 KV SUBSTATION KAURIRAM',217,40,t.design.title,true,headerWidth,headerX);
  text(station?.divisionEn||'Transmission Division-II, Gorakhpur',258,25,t.soft,false,headerWidth,headerX);
  c.textAlign='center';
  text('Maximum Load of 33KV side',362,48,t.design.table[0],true);
  // Decorative tapered accent line under the heading
  const lineGrad=c.createLinearGradient(260,0,820,0);
  lineGrad.addColorStop(0,'rgba(0,0,0,0)');
  lineGrad.addColorStop(0.2,t.accent);
  lineGrad.addColorStop(0.5,t.section);
  lineGrad.addColorStop(0.8,t.accent);
  lineGrad.addColorStop(1,'rgba(0,0,0,0)');
  c.strokeStyle=lineGrad;c.lineWidth=5;c.lineCap='round';
  c.beginPath();c.moveTo(260,382);c.lineTo(820,382);c.stroke();
  // The owner prefers the load on the pale page itself in both themes.
  text(`${formatMva(total)} MVA`,546,84,t.section,true,840);
  // Subtle decorative divider above footer
  c.strokeStyle=t.brand[200];c.lineWidth=1.5;
  c.beginPath();c.moveTo(320,732);c.lineTo(760,732);c.stroke();
  text('Developed by Sandeep Kumar (ERP: 17400793)',770,23,t.muted,true);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('फोटो नहीं बनी।')),'image/jpeg',REPORT_JPEG_QUALITY));
}

export async function exportMaximumLoad33(record,station,{whatsapp=false}={}){
  const blob=await generateMaximumLoad33Image(record,station);
  const {deliverStationReport}=await import('./supplyExport.js');
  return deliverStationReport(blob,`Maximum-Load-33KV-${maximumLoad33ReportDate(record.date)}.jpg`,'jpg',{whatsapp});
}

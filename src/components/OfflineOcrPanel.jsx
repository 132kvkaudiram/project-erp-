import InfoDisclosure from './InfoDisclosure.jsx';
import OcrProviderRoute from './OcrProviderRoute.jsx';
import {OCR_SCAN_PROVIDERS} from '../lib/ocrProviderSelection.js';
import {saveOcrScan,loadOcrScan} from '../lib/ocrScanStore.js';
import {ocrResumeStore} from '../lib/ocrResumeStore.js';
import {reviewErpTemporalReadings} from '../lib/erpAccuracyReview.js';
import { takeSheetPhoto } from '../lib/sheetCamera.js';
import PhotoSourceSheet from './PhotoSourceSheet.jsx';
import ZoomableImage from './ZoomableImage.jsx';
import OcrEvidencePreview from './OcrEvidencePreview.jsx';
import React,{useState,useRef,useEffect} from 'react';
import ImageCropModal from './ImageCropModal.jsx';
import ErpGridAlignModal from './ErpGridAlignModal.jsx';
import {assessErpShift} from '../lib/erpShiftGate.js';
import {assessGridReview} from '../lib/erpGridReview.js';
import {resizeImageToBase64,getOcrProvider,setOcrProvider} from '../lib/ocr.js';
import {dailyMissingPreviousKeys,withDailyOcrSelection} from '../lib/meterReadingRules.js';
import {OCR_LABELS} from '../lib/ocrProviderPolicy.js';
import {loadDailyMeterContext,withDailyFormContext,METER_DP_SETTINGS} from '../lib/dailyOcrContext.js';
import {recordOcrIssue} from '../lib/ocrIssues.js';
import {offlineRecognize} from '../lib/alternativeOcr.js';
import {dailyOfflineRows,OFFLINE_FIELDS,referenceColumn,phaseNameForColumn,canonicalFromGridReadings,applyReferencePhaseEstimates} from '../lib/offlineGrid.js';
import {ERP_CANONICAL_BY_KEY} from '../lib/erpTemplate.js';
import {OFFLINE_HANDWRITING_RETIRED} from '../lib/ocrProviderSelection.js';
import {applyStationTemperatureEstimates,ERP_STATION_RULES as station} from '../config/erpStationRules.js';
import {readCloudErpGrid,renderCloudGridPage,makeCloudGridJobs,paginateCloudGridJobs} from '../lib/cloudGridOcr.js';
import {suggestStationMva,transformerPowerChecks} from '../lib/transformerPower.js';
import {readCloudDailyGrid,makeDailyGridJobs,dailyGridPages,renderDailyGridPage} from '../lib/dailyGridOcr.js';
import {approveErpReadings,needsErpApproval,erpApprovalCandidate,refreshedApprovalCoverage} from '../lib/erpReadingApproval.js';
import {readDailyCorrections} from '../lib/dailyCorrectionOcr.js';
import {approveDailyReadings,needsDailyApproval,dailyApprovalCandidate} from '../lib/dailyReadingApproval.js';
const isCloudProvider=value=>OCR_SCAN_PROVIDERS.includes(value);
const isCloudScan=scan=>scan?.offline!==true&&isCloudProvider(scan?.provider);
export default function OfflineOcrPanel({mode,feeders=[],selectedHours,selectedDate,existingReadings={},onRestoreSelection,onBusyChange}){
 const input=useRef(null),svg=useRef(null),drag=useRef(null),scanController=useRef(null),resultCalibration=useRef(null);
 const resumeSession=useRef(null),saveQueue=useRef(Promise.resolve());
 const [provider,setProvider]=useState(getOcrProvider);
 const [meterContext,setMeterContext]=useState({});
 const dailyRows=dailyOfflineRows(feeders);
 const missingPrevious=mode==='daily'?dailyMissingPreviousKeys(dailyRows,existingReadings):[];
 const [dailyReadPrevious,setDailyReadPrevious]=useState(false);
 const [photo,setPhoto]=useState(null),[busy,setBusy]=useState(false),[text,setText]=useState(''),[error,setError]=useState(''),[cal,setCal]=useState(null),[confirmed,setConfirmed]=useState(false),[reviewed,setReviewed]=useState(false),[result,setResult]=useState(null),[progress,setProgress]=useState(''),[localHours,setLocalHours]=useState([]);
 const [contrast,setContrast]=useState(20),[original,setOriginal]=useState(false),[preview,setPreview]=useState('');
 const [sourceSheet,setSourceSheet]=useState(false);
 const lastLoggedError=useRef('');
 useEffect(()=>{if(error&&error!==lastLoggedError.current)recordOcrIssue({level:'error',flow:mode==='daily'?'readings':'erp',stage:'grid-review',message:String(error).split('\n')[0],detail:String(error)});lastLoggedError.current=error},[error,mode]);
 useEffect(()=>()=>{if(typeof photo==='string'&&photo.startsWith('blob:'))URL.revokeObjectURL(photo)},[photo]);
 const [powerSide,setPowerSide]=useState('33'),[powerFactor,setPowerFactor]=useState('');
 const [temperatureAnchor,setTemperatureAnchor]=useState('oil');
 const [phaseMode,setPhaseMode]=useState('reference');
 const preferredPhase='Y';

 const [alignAgain,setAlignAgain]=useState(false);
 const scanStep=useRef(null),focusAfterAlignment=useRef(false);
 useEffect(()=>{
  if(!focusAfterAlignment.current||!cal||photo||alignAgain)return;
  const frame=requestAnimationFrame(()=>{
   focusAfterAlignment.current=false;
   scanStep.current?.focus({preventScroll:true});
   scanStep.current?.scrollIntoView({block:'center',behavior:'instant'});
  });
  return ()=>cancelAnimationFrame(frame);
 },[cal,photo,alignAgain]);
 const acceptAlignment=aligned=>{
  const next=mode==='daily'?withDailyOcrSelection(aligned,dailyReadPrevious,missingPrevious):aligned;
  const sameBounds=(before,after)=>before.length===after.length&&before.every((v,i)=>v===after[i]);
  const keepResult=alignAgain&&result&&resultCalibration.current===cal&&next.canvas.el===cal.canvas.el&&
   sameBounds(cal.xs,next.xs)&&sameBounds(cal.ys,next.ys);
  focusAfterAlignment.current=true;
  resultCalibration.current=keepResult?next:null;
  setCal(next);setPhoto(null);setAlignAgain(false);setConfirmed(true);setError('');
  if(keepResult){setProgress('ग्रिड की पुष्टि हो गई। पिछली पढ़ाई उपलब्ध है।');return;}
  setResult(null);setPreview('');setReviewed(false);
  setProgress(mode==='daily'?'ग्रिड तैयार है।':'ग्रिड तैयार है। चुने घंटे पढ़ें।');
 };
 const chooseDailyPrevious=checked=>{setDailyReadPrevious(checked);setCal(c=>c?withDailyOcrSelection(c,checked,missingPrevious):c);resultCalibration.current=null;setResult(null);setReviewed(false);setPreview('');setProgress(checked?'पिछली + वर्तमान readings पढ़ी जाएँगी।':'केवल वर्तमान readings पढ़ी जाएँगी।')};
 const selectPhoto=uri=>{if(mode==='daily')chooseDailyPrevious(false);setPhoto(uri)};
 const powerChecks=mode==='erp'&&result?transformerPowerChecks(result.readings,{side:powerSide,pf:powerFactor}):[];
 const showPower=n=>n===null||n===undefined?'—':n.toFixed(2);
 const [localReadingDate,setReadingDate]=useState(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`});
 const readingDate=selectedDate??localReadingDate;
 const previousDate=useRef(readingDate);
 useEffect(()=>{
  if(mode!=='daily'||previousDate.current===readingDate)return;
  previousDate.current=readingDate;scanController.current?.abort();setDailyReadPrevious(false);setPhoto(null);setAlignAgain(false);setCal(null);setConfirmed(false);setReviewed(false);setPreview('');
  setResult(r=>r?.readingDate===readingDate?r:null);setProgress('तारीख बदली है; इसी तारीख की फोटो चुनें।');
 },[mode,readingDate]);
 const hours=selectedHours??localHours;
 const selected=()=>[...new Set(hours.map(Number))].filter(h=>Number.isInteger(h)&&h>=1&&h<=24).sort((a,b)=>a-b);
 const hoursLabel=selected().map(h=>`${String(h).padStart(2,'0')}:00`).join(', ');
 const dailyNeedsRecrop=mode==='daily'&&cal&&(!cal.dailyReadBoth||cal.xs.length!==3);
 const selectionValid=mode==='erp'?(selected().length>0&&selected().length<=8):!dailyNeedsRecrop;
 const busyRef=useRef(false);busyRef.current=busy;
 const providerRef=useRef(provider),resultRef=useRef(result);providerRef.current=provider;resultRef.current=result;
 useEffect(()=>{onBusyChange?.(busy);return()=>onBusyChange?.(false)},[busy,onBusyChange]);
 useEffect(()=>{const changed=()=>{
  const next=getOcrProvider(),keep=isCloudProvider(providerRef.current)&&isCloudProvider(next)&&isCloudScan(resultRef.current);
  scanController.current?.abort();providerRef.current=next;setProvider(next);
  if(!keep){resultRef.current=null;setResult(null)}
  setReviewed(false);setError('');setProgress(keep?`${OCR_LABELS[next]} चुना है। अगली दोबारा जाँच सिर्फ खाली/संदिग्ध बॉक्स पढ़ेगी; बाकी भरी readings सुरक्षित रहेंगी।`:'');
 };window.addEventListener('kauriram-ocr-provider-changed',changed);return()=>{scanController.current?.abort();window.removeEventListener('kauriram-ocr-provider-changed',changed)}},[]);
 useEffect(()=>{
  const open=async e=>{
   if(busyRef.current||mode==='supply')return;
   if(e.detail?.hours?.length)setLocalHours(e.detail.hours);
   if(e.detail?.dateIso)setReadingDate(e.detail.dateIso);
   document.querySelector(`[data-offline-ocr="${mode}"]`)?.scrollIntoView({block:'start'});
   setError('');
   if(!window.Capacitor?.isNativePlatform?.()){input.current?.click();return;}
   try{
    setSourceSheet(true);
   }catch(err){if(!/cancel|dismiss/i.test(String(err?.message||err)))setError('फोटो नहीं खुली: '+String(err?.message||err))}
  };
  const context=e=>{if(e.detail?.dateIso)setReadingDate(e.detail.dateIso)};
  const event=mode==='erp'?'kauriram-erp-grid-open':'kauriram-daily-grid-open';
  window.addEventListener(event,open);window.addEventListener('kauriram-offline-open',open);
  if(mode==='daily')window.addEventListener('kauriram-daily-grid-context',context);
  return()=>{window.removeEventListener(event,open);window.removeEventListener('kauriram-offline-open',open);window.removeEventListener('kauriram-daily-grid-context',context)};
 },[mode]);
 const choosePhotoSource=async source=>{setSourceSheet(false);setBusy(true);setError('');setProgress('फोटो खोल रहे हैं…');try{
  const chosen=await takeSheetPhoto(source,{resultType:'uri',quality:98,mode,title:mode==='erp'?'लॉगशीट की फोटो':'Daily register की फोटो'});
  if(chosen.via==='hd'&&!chosen.dataUrl)return;
  if(!chosen.webPath)throw Error('फोटो का पता नहीं मिला। फिर चुनें।');selectPhoto(chosen.webPath);
 }catch(err){if(!/cancel|dismiss/i.test(String(err?.message||err)))setError('फोटो नहीं खुली: '+String(err?.message||err))}finally{setBusy(false);setProgress('')}};
 const cloud=['erp','daily'].includes(mode)&&provider!=='offline';
 const scanKey=`kauriram_${mode}_${cloud?'cloud':'offline'}_grid_last`;
 const persist=record=>{
  const session=resumeSession.current;
  const next=saveQueue.current.catch(()=>{}).then(async()=>{
   await saveOcrScan(scanKey,{at:Date.now(),mode,...record});
   if(session)await ocrResumeStore.checkpoint(mode,session,record);
  });saveQueue.current=next;return next;
 };
 useEffect(()=>{
  if(!result||busy||!cal||resultCalibration.current!==cal)return;
  persist(result).catch(e=>setError(e.message));
 },[result,busy,cal]);
 const restoreScan=async(legacy=false)=>{try{
  await saveQueue.current.catch(()=>{});
  const saved=await loadOcrScan(`kauriram_${mode}_${legacy?'offline':'cloud'}_grid_last`)||await loadOcrScan(legacy?'kauriram_offline_grid_last':'kauriram_cloud_grid_last');
  const resume=legacy?null:await ocrResumeStore.load(mode).catch(()=>null);
  // A newer unrelated photo must never be paired with older readings.
  const usable=resume&&(!saved||resume.at>=saved.at)&&(resume.result.readingDate===readingDate||mode==='erp'&&onRestoreSelection);
  let r=usable?{...resume.result,mode}:saved;
  if(!r||r.mode!==mode||!Array.isArray(r.readings))throw Error('इस सेक्शन की पिछली scan नहीं मिली।');
  if(mode==='daily'&&r.readingDate&&r.readingDate!==readingDate)throw Error('यह scan '+r.readingDate+' की है। पहले वही तारीख चुनें।');
  if(legacy?r.offline!==true:!isCloudScan(r))throw Error('सेव scan और चुना OCR प्रकार अलग हैं। उसी cloud/offline प्रकार को चुनकर scan खोलें।');
  if(mode==='erp'&&!legacy)r=refreshedApprovalCoverage(r,suggestStationMva(applyStationTemperatureEstimates(reviewErpTemporalReadings(r.readings))));
  scanController.current?.abort();resultCalibration.current=null;setCal(null);setConfirmed(false);setPhoto(null);setAlignAgain(false);setPreview('');if(legacy)setProvider('offline');else if(!isCloudProvider(provider))setProvider(getOcrProvider());setResult(r);setReviewed(false);if(r.hours)setLocalHours(r.hours);if(mode==='erp')setTemperatureAnchor(r.temperatureAnchor||'both');if(r.readingDate)setReadingDate(r.readingDate);onRestoreSelection?.({hours:r.hours,dateIso:r.readingDate});
  resumeSession.current=null;
  if(usable){resumeSession.current=resume.id;resultCalibration.current=resume.cal;setCal(resume.cal);setConfirmed(true);if(mode==='daily')setDailyReadPrevious(resume.cal.dailyReadPrevious!==false);else{setPhaseMode(r.phaseMode||'reference');}}
  setProgress(usable?'पिछली scan और मूल ग्रिड खुल गए। बाकी/संदिग्ध बॉक्स आगे पढ़ें; भरे अंक सुरक्षित रहेंगे।':'पिछली scan सुरक्षित रिकॉर्ड से खुली। दोबारा OCR के लिए उसी तारीख की फोटो चुनें।');setError('');
 }catch(e){setError(e.message)}};
 const crop=async uri=>{setPhoto(null);setBusy(true);setError('');setResult(null);setPreview('');setProgress('');setReviewed(false);try{
  const b64=await resizeImageToBase64(uri,2400,{enhance:false});const r=await offlineRecognize(b64);setText(r.text||'');localStorage.setItem('kauriram_offline_ocr_last',JSON.stringify({at:new Date().toISOString(),...r}));if(!r.text?.trim())setError('फोटो में text नहीं मिला — crop करीब करके दोबारा जाँचें।');
 }catch(e){setError(e.message)}finally{setBusy(false)}};
 const read=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;setError('');selectPhoto(URL.createObjectURL(f))};
 const scan=async(retry=false)=>{
  if(!cal||retry&&resultCalibration.current!==cal){setError('इस scan की मूल फोटो का ग्रिड उपलब्ध नहीं है। फोटो फिर चुनें।');return}
  if(provider==='offline'){setError(OFFLINE_HANDWRITING_RETIRED);return;}
  if(!assessGridReview(cal).canConfirm){setError('ग्रिड का खाना बहुत सँकरा है। सीमा ठीक करें।');setConfirmed(false);setAlignAgain(true);return}
  if(retry&&result?.readingDate&&result.readingDate!==readingDate){setError('पहले इस scan की तारीख '+result.readingDate+' चुनें।');return}
  const scanDate=readingDate,hs=retry&&result?.hours?result.hours:selected();
  if(mode==='erp'&&(!hs.length||hs.length>8)){setError('एक बार में 1–8 घंटे चुनें।');return}
  setBusy(true);setError('');setReviewed(false);const ctrl=new AbortController();scanController.current=ctrl;
  try{
   await saveQueue.current.catch(()=>{});
   if(!retry||!resumeSession.current){resumeSession.current=null;setProgress('मूल फोटो और ग्रिड सुरक्षित कर रहे हैं…');try{resumeSession.current=await ocrResumeStore.begin(mode,cal)}catch(e){setError('Scan जारी है, लेकिन दोबारा खोलने का ग्रिड नहीं सहेजा: '+e.message)}}
   const progress=(n,total,part)=>setProgress(`${part?part+' · ':''}${n}/${total} फोटो बॉक्स पढ़े`);
   const checkpoint=async r=>{const record={...r,readingDate:scanDate};resultCalibration.current=cal;setResult(record);try{await persist(record)}catch(e){setError(e.message);throw e}};
   const options={provider,signal:ctrl.signal,onProgress:progress,onCheckpoint:checkpoint,contrast,original:retry?!original:original};
   let context={};if(mode==='daily'){context=withDailyFormContext(await loadDailyMeterContext(dailyRows,scanDate),dailyRows,existingReadings);setMeterContext(context)}
   const r=mode==='daily'?await readCloudDailyGrid(cal,dailyRows,{...options,previous:retry?result:null,meterContext:context}):await readCloudErpGrid(cal,hs,{...options,previous:retry?result:null,phaseMode,preferredPhase,temperatureAnchor});
   await checkpoint({...r,checkpoint:false});if(r.errors?.length)setError(r.errors.join('\n'));
   setProgress(`${r.readings.filter(c=>c.value!=='').length}/${r.readings.length} readings मिलीं; फोटो से जाँचें।`);
  }catch(e){setError(e.message)}finally{scanController.current=null;setBusy(false)}
 };
 const showPreview=()=>{try{const pages=mode==='daily'?dailyGridPages(makeDailyGridJobs(cal,dailyRows)):paginateCloudGridJobs(makeCloudGridJobs(cal,selected(),{phaseMode,preferredPhase,temperatureAnchor}));const page=(mode==='daily'?renderDailyGridPage:renderCloudGridPage)(pages[0],{contrast,original,calibration:cal});setPreview(page.toDataURL('image/jpeg',.95));setError('')}catch(e){setError(e.message)}};
 const edit=(i,v)=>{setReviewed(false);setResult(r=>{const readings=r.readings.map((cell,n)=>{if(n!==i)return cell;const col=cell.anchorCol??referenceColumn(cell.key,r.preferredPhase);return {...cell,value:v,status:'edited',reason:'',suggested:'',operatorApproval:undefined,zeroMarker:undefined,temperatureEstimate:undefined,mvaEstimate:undefined,powerEstimate:undefined,photoCandidate:undefined,...(cell.phaseValues?{anchorCol:col,phaseValues:{...cell.phaseValues,[col]:v}}:{})}});return refreshedApprovalCoverage(r,mode==='erp'?suggestStationMva(applyStationTemperatureEstimates(r.phaseMode==='reference'?applyReferencePhaseEstimates(readings):readings)):readings)})};
 const editPhase=(i,col,v)=>{setReviewed(false);setResult(r=>{const readings=r.readings.map((cell,n)=>n!==i?cell:{...cell,estimatedCols:(cell.estimatedCols||[]).filter(c=>c!==col),phaseValues:{...cell.phaseValues,[col]:v},anchorCol:col,value:v,status:'edited',reason:'',suggested:'',operatorApproval:undefined,zeroMarker:undefined});return refreshedApprovalCoverage(r,suggestStationMva(r.phaseMode==='reference'?applyReferencePhaseEstimates(readings):readings))})};
 const approveReadings=(indices)=>{const next=refreshedApprovalCoverage(result,approveErpReadings(result.readings,{indices}));setResult(next);setError('');saveOcrScan(scanKey,{at:Date.now(),mode,...next}).catch(e=>setError(e.message))};
 const markReviewed=checked=>{if(checked){if(mode==='erp')approveReadings();else if(mode==='daily')approveDaily()}setReviewed(checked)};
 const scanCorrections=async targetIds=>{
  if(busy||mode!=='daily'||!result)return;
  if(!cal||resultCalibration.current!==cal){setError('सुधार और तीर पढ़ने के लिए इसी रजिस्टर की फोटो फिर चुनकर ग्रिड मिलाएँ।');return}
  if(result.readingDate&&result.readingDate!==readingDate){setError('पहले इस scan की reading तारीख चुनें।');return}
  setBusy(true);setReviewed(false);setError('');setProgress('कटे अंक, पास के खाली खाने और तीर की दिशा जाँच रहे हैं…');
  const ctrl=new AbortController();scanController.current=ctrl;
  try{
   const next=await readDailyCorrections(cal,dailyRows,{previous:result,provider,signal:ctrl.signal,targetIds,meterContext:result.meterContext||meterContext,onProgress:(n,total,part)=>setProgress(`${part||'सुधार जाँच'} · ${n}/${total}`)});
   const saved={...next,readingDate};setResult(saved);await saveOcrScan(scanKey,{at:Date.now(),mode,...saved});
   setProgress('सुधार के सुझाव फोटो और तीर से मिलाएँ, फिर उसी reading का स्वीकारें बटन दबाएँ।');if(next.errors?.length)setError(next.errors.join('\n'));
  }catch(e){setError(e.message)}finally{scanController.current=null;setBusy(false)}
 };
 const approveDaily=indices=>{
  const next=refreshedApprovalCoverage(result,approveDailyReadings(result.readings,{indices}));setReviewed(false);setResult(next);
  saveOcrScan(scanKey,{at:Date.now(),mode,...next}).catch(e=>setError(e.message));
 };
 const move=e=>{if(busy||!drag.current||!cal)return;const pt=svg.current.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const p=pt.matrixTransform(svg.current.getScreenCTM().inverse());const {axis,i}=drag.current;
  setConfirmed(false);setResult(null);setPreview('');setCal(c=>{const arr=[...c[axis]],v=axis==='xs'?p.x:p.y;arr[i]=Math.max(arr[i-1]+3,Math.min(arr[i+1]-3,v));return {...c,[axis]:arr}})};
 const transfer=()=>{
  const resultDate=result?.readingDate||readingDate;
  if(resultDate!==readingDate){setError('इस scan की तारीख '+resultDate+' है। पहले वही तारीख चुनें।');return}

  if(mode==='daily'){const readings={__warnings:['Grid: सभी भरे अंक operator ने फोटो से जाँचे हैं।'],__source:cloud?`${result.provider||provider}-grid`:'offline'};for(const c of result.readings){if(c.field==='diff'||!/^\d+(\.\d+)?$/.test(c.value))continue;(readings[c.key]||={prev:null,curr:null})[c.field]=Number(c.value)}const ok=window.dispatchEvent(new CustomEvent('kauriram-offline-daily-reviewed',{cancelable:true,detail:{readings,imageUrl:cal?.uri,dateIso:readingDate}}));if(ok)setProgress('जाँची readings का Daily Energy preview खुल गया है।');else setError('Daily Energy और फोटो की reading तारीख समान करें।');return;}
  const shiftGate=assessErpShift(result.readings);
  if(result.readings.some(c=>c.value!==''&&!(/^(MVA|LOAD)_TF[12]$/.test(c.key)?/^\d+(?:\.\d+)?$/:/^\d+$/).test(c.value))){
   setError('MW और MVA दशमलव में भर सकते हैं। Amp, kV और तापमान पूरे अंकों में रखें।');return;
  }
  if(result.readings.some(c=>c.key.startsWith('LOAD_TF')&&c.status==='station-load-ratio'&&!c.operatorApproval)){
   setError('63 और 40 MVA ट्रांसफॉर्मरों के जिन MW का अनुपात असामान्य है, उनके बॉक्स में अंक सही करें या हर बॉक्स का स्वीकारें बटन दबाएँ।');return;
  }
  const grid=canonicalFromGridReadings(result.readings);
  const stats={...(cloud?{models:result.models,completedPages:result.completedPages,totalMs:result.totalMs,partial:result.partial}:{networkRequests:0}),phaseMode:result.phaseMode,operatorApprovedCount:result.readings.filter(c=>c.operatorApproval).length,estimatedPhaseCount:result.readings.reduce((n,c)=>n+(c.estimatedCols?.length||0),0),transformerChecks:powerChecks,shiftGate};
  const accepted=window.dispatchEvent(new CustomEvent('kauriram-grid-erp-reviewed',{cancelable:true,detail:{canonical:grid,observedPhases:true,hours:result.hours,dateIso:readingDate,source:cloud?`${result.provider}-grid-reviewed`:'offline-reviewed',stats}}));if(accepted)setProgress('जाँची हुई readings ERP टेबल में जुड़ गई हैं।');else setError('पहले ERP की तारीख और grid की reading तारीख समान करें, फिर जोड़ें।');
 };
 return <section data-offline-ocr={mode} className="no-print rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 my-3">
  <PhotoSourceSheet open={sourceSheet} onSelect={choosePhotoSource} onPhoto={selectPhoto} onClose={()=>setSourceSheet(false)} hint={mode==='daily'?'फोटो के बाद ग्रिड मिलाएँ। पिछली reading भी पढ़नी हो तो उसका बॉक्स टिक करें।':'लॉगशीट की साफ फोटो चुनें; अगली स्क्रीन पर ग्रिड मिलाएँ।'}/>
  {mode==='daily'&&<style>{`@media(max-width:640px){[data-offline-ocr="daily"] [data-daily-inline-grid] svg{min-width:0!important;width:100%!important;height:min(44vh,360px);max-height:360px}[data-offline-ocr="daily"] [data-cloud-grid-preview]{max-height:min(44vh,360px);overflow:auto}[data-offline-ocr="daily"] img[alt="Cloud को भेजे जाने वाले labelled grayscale बॉक्स"]{display:block;height:auto;width:100%;max-width:100%;margin:0 auto}[data-offline-ocr="daily"] table img{width:82px;height:auto;max-height:52px;object-fit:contain}[data-offline-ocr="daily"] table .input{max-width:100px}}`}</style>}
  <h3 className="font-semibold text-sm mb-2">2 · ग्रिड मिलाएँ</h3>
  <details data-ocr-advanced className="text-xs"><summary className="cursor-pointer font-medium">और विकल्प · OCR और मीटर</summary>
  <details className="text-xs"><summary className="cursor-pointer font-medium">OCR विकल्प · {OCR_LABELS[provider]}</summary>
  <div className="flex items-center gap-3"><b className="text-sm">OCR चुनें</b><select aria-label="OCR विकल्प" value={provider} disabled={busy} className="input" onChange={e=>setOcrProvider(e.target.value)}>{OCR_SCAN_PROVIDERS.map(p=><option key={p} value={p}>{OCR_LABELS[p]}</option>)}{provider==='offline'&&<option value="offline" disabled>पुरानी Offline scan · केवल समीक्षा</option>}</select></div>
  <OcrProviderRoute selected={provider}/>
  <></>
  </details>
  {mode==='daily'&&<details className="text-xs mt-2"><summary onClick={()=>loadDailyMeterContext(dailyRows,readingDate).then(setMeterContext).catch(e=>setError(e.message))}>मीटर की दशमलव जगह और पिछली reading</summary><></><div className="overflow-auto max-h-72"><table><thead><tr><th>मीटर</th><th>दशमलव के बाद अंक</th><th>पिछले दिन की वर्तमान</th></tr></thead><tbody>{dailyRows.map(row=><tr key={row.key}><td>{row.label}</td><td><select aria-label={row.label+' decimal places'} value={meterContext[row.key]?.source==='operator'?meterContext[row.key].dp:''} disabled={busy} onChange={async e=>{let settings={};try{settings=JSON.parse(localStorage.getItem(METER_DP_SETTINGS)||'{}')}catch{}if(e.target.value==='')delete settings[row.key];else settings[row.key]=Number(e.target.value);localStorage.setItem(METER_DP_SETTINGS,JSON.stringify(settings));setMeterContext(await loadDailyMeterContext(dailyRows,readingDate))}}><option value="">सेव रिकॉर्ड ({meterContext[row.key]?.dp??'अज्ञात'})</option>{[0,1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}</select></td><td>{meterContext[row.key]?.previous??'—'}</td></tr>)}</tbody></table></div></details>}
<details className="text-xs mt-2"><summary>पुराना Offline रिकॉर्ड</summary><p>{OFFLINE_HANDWRITING_RETIRED}</p><button type="button" className="btn-ghost text-xs" disabled={busy} onClick={()=>restoreScan(true)}>पुरानी Offline scan जाँचें</button></details>
  </details>
  {['erp','daily'].includes(mode)&&<>
  <button className="btn-ghost text-xs mt-2" disabled={busy} onClick={()=>restoreScan(false)}>पिछली scan खोलें — बिना नए API कॉल</button>
  <></>
  {(cal||photo||result)&&<div className="mt-2"><b className="text-sm">{cloud?`▦ Grid OCR — ${OCR_LABELS[provider]}`:'📴 Offline OCR — बिना API quota'}</b></div>}
  <></>
  {(cal||result)&&<p className="text-xs mt-2">फोटो की reading तारीख: <b>{readingDate||'पहले तारीख चुनें'}</b>{mode==='erp'&&<> · चुने घंटे: <b data-grid-selected-hours>{hoursLabel||'ऊपर समय चुनें'}</b></>}</p>}
  {mode==='daily'&&cal&&!photo&&!alignAgain&&<label data-daily-previous-choice className="flex items-center gap-3 text-sm mt-3 min-h-[44px]"><input type="checkbox" checked={dailyReadPrevious} disabled={busy} onChange={e=>chooseDailyPrevious(e.target.checked)}/>प्रीवियस reading भी पढ़ें</label>}
  {mode==='daily'&&cal&&<p data-daily-paired-columns className="text-xs mt-1">{dailyReadPrevious?'पिछली + वर्तमान साथ पढ़ें':'केवल वर्तमान पढ़ें'}; गणना ऐप करेगा।</p>}
  {mode==='erp'&&<details className="text-xs mt-2"><summary className="cursor-pointer">फेज़, तापमान और reading नियम</summary><div className="flex flex-wrap gap-2 mt-2"><label>फेज़ पढ़ना <select aria-label="Grid phase mode" className="input" value={phaseMode} disabled={busy} onChange={e=>{setPhaseMode(e.target.value);setResult(null);setPreview('')}}><option value="reference">पहले Y फेज़ पढ़ें</option><option value="all">तीनों वास्तविक R/Y/B पढ़ें</option></select></label>{cloud&&<label>तापमान पढ़ना <select aria-label="Grid temperature source" className="input" value={temperatureAnchor} disabled={busy} onChange={e=>{setTemperatureAnchor(e.target.value);setResult(null);setPreview('')}}><option value="oil">Oil पढ़ें; Winding नियम से</option><option value="winding">Winding पढ़ें; Oil नियम से</option><option value="both">दोनों वास्तविक पढ़ें</option></select></label>}<p>एक फेज़ में {cloud&&temperatureAnchor!=='both'?20:22} बॉक्स/घंटा (तीनों में {cloud&&temperatureAnchor!=='both'?44:46})। संदेह हो तो उसी घंटे और उपकरण के तीनों फेज़ दोबारा पढ़े जाएँगे। 33 kV वोल्टेज जैसा लिखा है वैसा रहेगा।</p></div>
  <></><></><></></details>}
  <input ref={input} type="file" accept="image/*" className="hidden" onChange={read}/>
  {error&&<p role="alert" className="text-xs text-rose-700 break-words">{String(error).split('\n')[0].slice(0,180)} · पूरा विवरण: सेटिंग्स → OCR स्थिति</p>}
  {cal&&mode!=='supply'&&<>
   <div data-grid-scan-step ref={scanStep} tabIndex={-1} className="mt-2">
    {!confirmed&&<label className="flex gap-2 text-xs mt-2"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>कॉलम और सभी row guides सही हैं; ऊपर से नीचे readings का क्रम template से मिलता है।</label>}
    {!readingDate&&<p className="text-xs text-amber-800">पढ़ने से पहले फोटो की तारीख चुनें।</p>}
   {mode==='erp'&&!selectionValid&&<p className="text-xs text-amber-800 mt-2">ऊपर समय-स्लॉट में 1–8 घंटे चुनें। 24 घंटे पढ़ने के लिए 01–08, 09–16 और 17–24 समूह इस्तेमाल करें।</p>}
   {dailyNeedsRecrop&&<p className="text-xs text-amber-800 mt-2">फोटो फिर चुनकर पिछली + वर्तमान के दोनों कॉलम साथ मिलाएँ। अन्तर का कॉलम न लें।</p>}
   <div className="flex gap-2 mt-2"><button className="btn-primary text-sm" disabled={!confirmed||busy||!selectionValid||!readingDate} onClick={()=>scan(false)}>{busy?'बॉक्स पढ़ रहा है…':mode==='erp'?`3 · चुने ${selected().length} घंटे पढ़ें`:dailyReadPrevious?'3 · पिछली + वर्तमान पढ़ें':'3 · वर्तमान पढ़ें'}</button>{busy&&cloud&&<button className="btn-ghost text-xs" onClick={()=>scanController.current?.abort()}>रोकें</button>}</div>
   </div>
   <button className="btn-ghost text-sm mt-2" disabled={busy} onClick={()=>setAlignAgain(true)}>⛶ ग्रिड / कॉर्नर मिलाएँ</button>
   <></>
   {mode==='daily'&&<details className="text-xs"><summary>ऊपर से नीचे feeder / आयात-निर्यात क्रम जाँचें</summary>{dailyRows.map((r,i)=><div key={r.key}>{i+1}. {r.label}</div>)}</details>}
   <details className="text-xs mt-2" open={mode==='daily'?true:undefined}><summary>फोटो व ग्रिड देखें</summary><div data-daily-inline-grid={mode==='daily'||undefined} className="overflow-auto border mt-2"><svg ref={svg} viewBox={`0 0 ${cal.w} ${cal.h}`} style={{width:'100%',minWidth:950,touchAction:'pan-x pan-y'}} onPointerMove={move} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null}>
    <image href={cal.uri} width={cal.w} height={cal.h}/>
    {mode==='erp'&&[[11,'WIND °C'],[16,'OIL °C'],[17,'MW'],[18,'MVA'],[20,'WIND °C'],[25,'OIL °C'],[26,'MW'],[27,'MVA']].map(([col,label])=><g key={col} style={{pointerEvents:'none'}}><rect x={cal.xs[col]} y="0" width={cal.xs[col+1]-cal.xs[col]} height={cal.h} fill={label.includes('°C')?'#2563eb':label==='MW'?'#f59e0b':'#6b7280'} fillOpacity=".08"/><text x={(cal.xs[col]+cal.xs[col+1])/2} y="12" fontSize="9" textAnchor="middle" fill="#111">{label}</text></g>)}
    {['xs','ys'].flatMap(axis=>cal[axis].slice(1,-1).map((v,j)=><line key={axis+j} x1={axis==='xs'?v:0} x2={axis==='xs'?v:cal.w} y1={axis==='ys'?v:0} y2={axis==='ys'?v:cal.h} stroke={axis==='xs'?'#16a34a':'#2563eb'} strokeOpacity=".7" strokeWidth={2} style={{touchAction:busy?'auto':'none',cursor:axis==='xs'?'col-resize':'row-resize'}} onPointerDown={e=>{if(busy)return;drag.current={axis,i:j+1};e.currentTarget.setPointerCapture(e.pointerId)}}/>))}
   </svg></div></details>
   {cloud&&<details className="text-xs mt-2"><summary className="cursor-pointer">रंग, contrast और भेजे जाने वाले बॉक्स</summary><div className="mt-2 space-y-2"><label className="flex gap-2"><input type="checkbox" checked={!original} disabled={busy} onChange={e=>{setOriginal(!e.target.checked);setPreview('')}}/>Black &amp; white / grayscale — हल्के अंक और दशमलव बचाकर</label><label className="flex items-center gap-2">Contrast +{contrast}%<input aria-label="Grid contrast" type="range" min="0" max="40" step="5" value={contrast} disabled={busy||original} onChange={e=>{setContrast(Number(e.target.value));setPreview('')}}/></label><button className="btn-ghost text-xs" disabled={busy||!confirmed} onClick={showPreview}>भेजे जाने वाले बॉक्स का preview</button>{preview&&<div data-cloud-grid-preview className="mt-2"><ZoomableImage src={preview} className="max-h-80" alt="Cloud को भेजे जाने वाले labelled grayscale बॉक्स"/></div>}<></></div></details>}
  </>}
  {progress&&<p className="text-xs mt-2" role="status">{progress}</p>}
  {result&&<>
   <h3 data-workflow-step="ocr-result" className="font-semibold text-sm mt-3">OCR परिणाम · जाँचकर टेबल में भरें</h3>
   <p className="text-xs mt-2 font-medium">Scan: {result.readingDate||readingDate}{mode==='erp'&&<> · {(result.hours||[]).map(h=>`${String(h).padStart(2,'0')}:00`).join(', ')}</>}</p>
   {result.models?.length>0&&<InfoDisclosure label="इस scan का AI विवरण">पढ़ने वाला: {result.models.join(' · ')}{result.totalMs>0&&(' · OCR '+Math.round(result.totalMs/1000)+' सेकंड')}{result.providerMs>0&&(' · AI जवाब '+Math.round(result.providerMs/1000)+' सेकंड')}</InfoDisclosure>}
   {mode==='erp'&&result.shiftGate&&(result.shiftGate.errors.length+result.shiftGate.warnings.length>0)&&<details className="text-xs mt-2"><summary>OCR के समय कॉलम जाँच की सूचनाएँ</summary><ul>{[...result.shiftGate.errors,...result.shiftGate.warnings].map(issue=><li key={issue.id}>{issue.reason}</li>)}</ul></details>}
   {result.coverage&&<div data-ocr-coverage className="text-xs mt-2 rounded border p-2 bg-slate-50">
    <p>फोटो बॉक्स: {result.coverage.respondedBoxes}/{result.coverage.requestedBoxes} के जवाब मिले। {result.coverage.unattemptedBoxes>0&&`${result.coverage.unattemptedBoxes} की पढ़ाई बाकी। `}{result.coverage.missingResponseBoxes>0&&`${result.coverage.missingResponseBoxes} के जवाब छूटे। `}{result.coverage.unreadBoxes>0&&`${result.coverage.unreadBoxes} में अंक स्पष्ट नहीं मिले। `}{result.coverage.formatIssueBoxes>0&&`${result.coverage.formatIssueBoxes} के जवाब का स्वरूप गलत है।`}</p>
    <p>अभी {result.readings.filter(r=>r.value==='').length} readings जाँचनी हैं।{result.coverage.recoveryPages>0&&` छूटे बॉक्स अपने-आप ${result.coverage.recoveryPages} छोटे भाग में दोबारा पढ़े; ${result.coverage.recoveredBoxes} जवाब मिले।`}</p>
    {result.coverage.estimatedReadings>0&&<p>{result.coverage.estimatedReadings} तापमान/reading नियम से अनुमानित हैं।</p>}
   </div>}
   {mode==='erp'&&<details className="text-xs mt-2"><summary>ट्रांसफॉर्मर MW / MVA की गणना से जाँच</summary><p>MVA ≈ √3 × उसी तरफ का kV × औसत R/Y/B Amp ÷ 1000। MW = MVA × PF। Reference mode में एक साफ phase से संतुलित load का अनुमान है; PF खाली हो तो MW की गणना नहीं होगी।</p><div className="flex gap-2 items-center my-2"><label>Amp की तरफ <select aria-label="MVA current side" className="input" value={powerSide} onChange={e=>setPowerSide(e.target.value)}><option value="33">33 kV</option><option value="132">132 kV</option></select></label><label>मापा गया PF <input aria-label="Measured transformer power factor" className="input w-24" inputMode="decimal" placeholder="वैकल्पिक" value={powerFactor} onChange={e=>setPowerFactor(e.target.value)}/></label></div><p>फोटो में MVA अस्पष्ट हो तो उसी घंटे और T/F के लोड Amp ÷ 4.89 का सुझाव जाँचें। MVA स्थानीय स्कैन में रहता है। SAP के लिए फोटो का MW जाता है।</p><div className="overflow-auto max-h-60"><table className="w-full"><thead><tr><th>घंटा / T/F</th><th>लोड Amp</th><th>फोटो MW</th><th>फ़ॉर्मूला MVA</th><th>PF से MW</th><th>लॉगशीट MVA</th></tr></thead><tbody>{powerChecks.map(p=><tr key={p.hour+':'+p.tf}><td>{p.hour} / {p.tf===1?'63':'40'} MVA</td><td>{showPower(p.amps)}</td><td>{showPower(p.mw)}</td><td>{showPower(p.power?.mva)}</td><td>{showPower(p.power?.mw)}</td><td>{p.sheetMva||'—'}{p.estimatedMva?' (स्वीकृत अनुमान)':''}{p.warning&&<p className="text-amber-800">{p.warning}</p>}{p.decimalCandidates.length>0&&<p className="text-amber-800">दशमलव की संभावित जगह: {p.decimalCandidates.map(c=>c.value).join(', ')} — फोटो से मिलाकर MW बॉक्स में भरें।</p>}</td></tr>)}</tbody></table></div></details>}
   {mode==='erp'&&result.readings.some(c=>c.temperatureEstimate)&&<p className="text-xs mt-2 text-amber-800">🌡 एक साफ तापमान से दूसरा नियम से अनुमानित है:63 MVA अंतर3°C,40 MVA अंतर4°C। फोटो से पढ़ा अंक और अनुमान अलग हैं; यह जानकारी केवल स्थानीय समीक्षा में रहेगी, SAP Remarks में नहीं भेजी जाएगी।</p>}
   {cloud&&result.readings.some(c=>c.value==='')&&<button className="btn-ghost text-xs mt-2" disabled={busy||!confirmed} onClick={()=>scan(true)}>केवल संदिग्ध बॉक्स छोटे समूह में {original?'grayscale':'मूल रंगीन फोटो'} से दोबारा जाँचें</button>}
   {mode==='daily'&&<div className="text-xs mt-2 rounded border border-indigo-200 p-2"><p>काटा अंक या तीर दिखे तो आसपास की फोटो जाँचें।</p><button type="button" data-daily-corrections className="btn-ghost text-xs mt-1" disabled={busy} onClick={()=>scanCorrections()}>काटा अंक / तीर जाँचें</button><p>फोटो बॉक्स पर टैप करके बड़ा देखें।</p></div>}
   {mode==='erp'?<p className="text-xs mt-2">③ फोटो और अंक मिलाकर स्वीकार करें। अनुमान चिह्नित रहेंगे।</p>:<p className="text-xs mt-2">③ दोनों readings और दशमलव फोटो से मिलाएँ।</p>}
   <div className="max-h-96 overflow-auto mt-2"><table className="w-full text-xs"><thead><tr><th>{mode==='daily'?'पंक्ति':'घंटा'}</th><th>Reading</th><th>फोटो / पढ़ा अंक</th><th>सही value</th></tr></thead><tbody>{result.readings.map((c,i)=><tr key={c.hour+c.key+(c.field||'')} className={c.value===''?'bg-amber-100':'bg-white'}><td>{c.hour}{mode==='erp'?':00':''}</td><td title={ERP_CANONICAL_BY_KEY[c.key]?.hint}>{c.label||(/^MVA_TF[12]$/.test(c.key)?(c.key==='MVA_TF1'?'63':'40')+' MVA T/F · लोड MVA':c.key)}{c.reason&&<p className="text-amber-800 max-w-40">{c.reason}</p>}<br/>{mode==='daily'&&(c.correction?.patternReview||c.patternReview)&&<details className="max-w-48" data-daily-pattern><summary>मीटर की पिछली बढ़त से मिलान</summary><p>{(c.correction?.patternReview||c.patternReview).message}</p></details>}{c.field==='prev'?'पिछली':c.field==='curr'?'वर्तमान':c.field==='diff'?'लिखा अन्तर':''} {c.status}{mode==='daily'&&c.field==='curr'&&<p>भरी पिछली reading: {existingReadings[c.key]?.prev??result.meterContext?.[c.key]?.formPrevious??result.meterContext?.[c.key]?.previous??'—'}</p>}</td><td><div className="flex">{c.evidence.map((e,j)=>{
    const conflict=e.problem==='recheck-conflict'||e.previousRaw!==undefined||e.latestRaw!==undefined;
    return <div key={j}><OcrEvidencePreview cal={resultCalibration.current===cal?cal:null} reading={c} evidence={e} mode={mode} index={j}/><span>{phaseNameForColumn(c.key,e.col)} {conflict?'दो पढ़ाइयों में अंतर':e.text||'—'}</span>
     {conflict&&<div className="text-amber-800 max-w-48" data-ocr-conflict>
      <p>पहले: {e.previousRaw??'—'}{(e.previousModel||e.previousProvider)&&` · ${e.previousModel||OCR_LABELS[e.previousProvider]||e.previousProvider}`}</p>
      <p>अब: {e.latestRaw??'—'}{(e.latestModel||e.model||e.latestProvider||e.provider)&&` · ${e.latestModel||e.model||OCR_LABELS[e.latestProvider||e.provider]||e.latestProvider||e.provider}`}</p>
      <p>फोटो से सही अंक चुनें।</p>
     </div>}
     {(e.retryRaw!==undefined||e.retryModel||e.retryProblem)&&<div className="text-amber-800 max-w-48" data-ocr-later-attempt>
      <p>बाद की जाँच: {e.retryRaw??'स्पष्ट अंक नहीं मिले'}{e.retryModel&&` · ${e.retryModel}`}</p>
      {e.retryProblem&&<p>यह जाँच पूरी पुष्टि नहीं है; फोटो से सही अंक तय करें।</p>}
     </div>}
     {e.correctionContext&&<p className="text-xs text-indigo-800 max-w-48">सुधार/तीर का आसपास वाला हिस्सा · {e.correction?.note||c.correction?.note||'फोटो में सही खाने तक तीर मिलाएँ'}</p>}{c.phaseValues&&<input className="input w-20" inputMode="decimal" aria-label={`Phase ${c.hour} ${c.key} ${e.col}`} value={c.phaseValues[e.col]??''} placeholder="—" disabled={busy} onChange={event=>editPhase(i,e.col,event.target.value)}/>}</div>;
   })}</div></td><td><input className="input w-20" inputMode="decimal" aria-label={`${c.hour} ${c.key} ${c.field||''}`} value={c.value} placeholder={c.suggested!==''&&c.suggested!==null&&c.suggested!==undefined ? '? '+c.suggested : '—'} disabled={busy} onChange={e=>edit(i,e.target.value)}/>{mode==='erp'&&needsErpApproval(c)&&<button type="button" data-approve-erp-reading className="btn-ghost text-xs mt-1" disabled={busy} onClick={()=>{setReviewed(false);approveReadings([i])}}>✓ {erpApprovalCandidate(c)} स्वीकारें</button>}{mode==='daily'&&<button type="button" data-daily-correction-check className="btn-ghost text-xs mt-1" disabled={busy} onClick={()=>scanCorrections([`r${c.hour}_${c.field}`])}>तीर/सुधार जाँचें</button>}{mode==='daily'&&needsDailyApproval(c)&&<button type="button" data-daily-correction-accept className="btn-ghost text-xs mt-1" disabled={busy} onClick={()=>approveDaily([i])}>✓ {dailyApprovalCandidate(c)} स्वीकारें</button>}{c.correctionApproval&&<p className="text-xs text-emerald-800">✓ सुधार आपने स्वीकार किया</p>}{c.operatorApproval&&<p className="text-xs text-emerald-800">✓ आपने स्वीकार किया{c.temperatureEstimate||c.mvaEstimate?' · अनुमान':''}</p>}</td></tr>)}</tbody></table></div>
   {mode==='erp'&&<></>}
   <label className="flex gap-2 text-xs mt-2"><input type="checkbox" checked={reviewed} disabled={busy} onChange={e=>markReviewed(e.target.checked)}/>{mode==='erp'?'मैंने तारीख, भरे अंक, दिखे ? सुझाव और अनुमान जाँचकर स्वीकार किये हैं।':'मैंने तारीख, भरे अंक और दिखे ? सुझाव जाँचकर स्वीकार किये हैं। बिना बदले सुझाव भी रजिस्टर में भरें।'}</label>
   <button className="btn-ghost text-xs mt-2" disabled={busy||!reviewed||(mode==='erp'&&!readingDate)||!result.readings.some(c=>c.value!=='')} onClick={transfer}>④ जाँची readings {mode==='daily'?'Daily Energy':'ERP'} में जोड़ें</button>
  </>}
  {!!text&&mode!=='erp'&&<><textarea className="input w-full font-mono text-xs mt-2" rows={8} value={text} onChange={e=>setText(e.target.value)}/><button className="btn-ghost text-xs" onClick={()=>navigator.clipboard.writeText(text)}>📋 Text copy</button></>}
  {photo&&(['erp','daily'].includes(mode)?<ErpGridAlignModal imageSrc={photo} selectedHours={mode==='erp'?selected():[]} dailyRows={mode==='daily'?dailyRows:null} dailyPreviousKeys={missingPrevious} dailyReadPrevious={dailyReadPrevious} onDailyReadPreviousChange={chooseDailyPrevious} onAligned={acceptAlignment} onCancel={()=>setPhoto(null)}/>:<ImageCropModal imageSrc={photo} onCrop={crop} onCancel={()=>setPhoto(null)}/>)}
  {alignAgain&&cal&&<ErpGridAlignModal imageSrc={cal.uri} selectedHours={mode==='erp'?selected():[]} initialCalibration={cal} dailyRows={mode==='daily'?dailyRows:null} dailyPreviousKeys={cal.dailyPreviousKeys||[]} dailyReadPrevious={dailyReadPrevious} onDailyReadPreviousChange={chooseDailyPrevious} onAligned={acceptAlignment} onCancel={()=>setAlignAgain(false)}/>}
  </>}
 </section>;
}
